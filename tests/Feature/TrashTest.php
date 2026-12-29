<?php

namespace Tests\Feature;

use App\Models\Comment;
use App\Models\Community;
use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\Post;
use App\Models\TrashItem;
use App\Models\User;
use App\Services\Account\Trash;
use App\Services\Auth\ApiTokens;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Кошик (T121): своє видалене 30 днів можна повернути, чуже рішення — ні, а після строку не лишається й файлів. */
class TrashTest extends TestCase
{
    use RefreshDatabase;

    private function photo(User $user, string $path = 'photos/a.jpg'): Photo
    {
        Storage::disk('public')->put($path, 'x');
        $album = PhotoAlbum::query()->forceCreate(['owner_type' => $user->getMorphClass(), 'owner_id' => $user->id, 'title' => 'Літо', 'privacy' => 'public']);

        return $album->photos()->create(['user_id' => $user->id, 'path' => $path, 'caption' => 'Море']);
    }

    public function test_a_deleted_post_waits_in_the_trash_and_returns_with_comments(): void
    {
        [$me, $other] = User::factory()->count(2)->create();
        $post = Post::factory()->create(['author_id' => $me->id, 'body' => 'Збираємось о дев’ятій']);
        Comment::query()->create(['post_id' => $post->id, 'user_id' => $other->id, 'body' => 'Буду']);
        $this->actingAs($me)->delete("/posts/{$post->id}")->assertRedirect();
        $this->travel(3)->days();

        // Поки в кошику — запису немає ніде, крім кошика автора.
        $this->actingAs($other)->get("/posts/{$post->id}")->assertNotFound();
        $this->actingAs($other)->postJson("/settings/trash/post/{$post->id}")->assertNotFound();
        $this->actingAs($me)->get('/settings/trash')->assertInertia(fn ($p) => $p->component('settings/trash')
            ->has('items', 1)->where('items.0.title', 'Збираємось о дев’ятій')->where('items.0.days_left', 27));

        $this->postJson("/settings/trash/post/{$post->id}")->assertOk();
        $this->assertNotSoftDeleted($post);
        $this->assertSame(1, $post->comments()->count());
        $this->postJson("/settings/trash/post/{$post->id}")->assertNotFound();
        $this->assertSame(0, TrashItem::query()->count());
    }

    public function test_a_moderator_removal_never_reaches_the_author_trash(): void
    {
        $me = User::factory()->create();
        $staff = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $post = Post::factory()->create(['author_id' => $me->id]);
        $this->actingAs($staff)->delete("/posts/{$post->id}");
        $this->assertSame([], app(Trash::class)->list($me));
        $this->assertSame([], app(Trash::class)->list($staff));
        $this->actingAs($me)->postJson("/settings/trash/post/{$post->id}")->assertNotFound();
    }

    public function test_a_post_cannot_return_to_a_community_the_author_left(): void
    {
        $me = User::factory()->create();
        $community = Community::query()->create(['slug' => 'night-club', 'name' => 'Night Club', 'type' => 'group', 'privacy' => 'open', 'owner_id' => User::factory()->create()->id]);
        $post = Post::factory()->create(['author_id' => $me->id, 'wall_type' => $community->getMorphClass(), 'wall_id' => $community->id]);
        $post->delete();
        app(Trash::class)->put($me, 'post', $post->id);
        $this->actingAs($me)->postJson("/settings/trash/post/{$post->id}")->assertStatus(422);
    }

    public function test_after_thirty_days_the_photo_and_its_file_are_gone_but_older_removals_stay(): void
    {
        Storage::fake('public');
        $me = User::factory()->create();
        $photo = $this->photo($me);
        $shared = $this->photo($me, 'photos/shared.jpg');
        $copy = $this->photo($me, 'photos/shared.jpg');
        $byModerator = $this->photo($me, 'photos/old.jpg');
        $byModerator->delete();
        foreach ([$photo, $shared] as $p) {
            $this->actingAs($me)->deleteJson("/photos/{$p->id}")->assertOk();
        }

        $this->travel(29)->days();
        $this->artisan('trash:expire')->assertSuccessful();
        $this->assertSoftDeleted($photo);

        $this->travel(2)->days();
        $this->artisan('trash:expire')->assertSuccessful();
        $this->assertModelMissing($photo);
        Storage::disk('public')->assertMissing('photos/a.jpg');
        // Файл, на який ще посилаються, і видалене не самою людиною лишаються.
        Storage::disk('public')->assertExists(['photos/shared.jpg', 'photos/old.jpg']);
        $this->assertModelExists($copy);
        $this->assertSoftDeleted($byModerator);
    }

    public function test_the_app_can_empty_the_trash(): void
    {
        Storage::fake('public');
        $me = User::factory()->create();
        $photo = $this->photo($me);
        $this->withToken(app(ApiTokens::class)->issue($me, 'android'));
        $this->deleteJson("/api/v1/site/photos/{$photo->id}")->assertOk();
        $this->getJson('/api/v1/site/settings/trash')->assertOk()->assertJsonPath('items.0.place', 'Літо');
        $this->deleteJson('/api/v1/site/settings/trash')->assertOk();
        $this->assertModelMissing($photo);
    }

    public function test_the_plugin_turns_it_off(): void
    {
        app(Plugins::class)->set('trash', false);
        $this->actingAs(User::factory()->create())->get('/settings/trash')->assertNotFound();
    }
}
