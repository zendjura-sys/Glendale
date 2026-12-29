<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\User;
use App\Services\PostPresenter;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PostHistoryTest extends TestCase
{
    use RefreshDatabase;

    private function write(User $author, array $more = []): Post
    {
        return Post::query()->create(['author_id' => $author->id, 'wall_type' => $author->getMorphClass(), 'wall_id' => $author->id, 'body' => 'Перша версія', 'visibility' => 'public', ...$more]);
    }

    public function test_author_sees_versions_and_others_only_the_mark(): void
    {
        [$author, $reader] = User::factory()->count(2)->create()->all();
        $post = $this->write($author);
        $url = "/posts/{$post->id}/history";
        $this->actingAs($author)->patch("/posts/{$post->id}", ['body' => 'Перша версія'])->assertRedirect();
        $this->assertNull($post->fresh()->edited_at, 'без змін запис не позначаємо');
        $this->travel(2)->minutes();
        $this->patch("/posts/{$post->id}", ['body' => 'Друга версія'])->assertRedirect();
        $this->travel(2)->minutes();
        $this->patch("/posts/{$post->id}", ['body' => 'Третя версія'])->assertRedirect();

        $versions = $this->getJson($url)->assertOk()->json('versions');
        $this->assertSame(['Третя версія', 'Друга версія', 'Перша версія'], array_column($versions, 'body'));
        $this->assertSame($post->created_at->toIso8601String(), $versions[2]['at']);
        $this->assertGreaterThan($versions[2]['at'], $versions[1]['at']);

        $card = fn (User $viewer) => app(PostPresenter::class)->one($post->fresh(), $viewer);
        $this->assertTrue($card($author)['can']['history']);
        $this->assertFalse($card($reader)['can']['history']);
        $this->assertNotNull($card($reader)['edited_at']);
        $this->actingAs($reader)->getJson($url)->assertForbidden()->assertDontSee('Перша версія');
        $this->actingAs(User::factory()->admin()->create())->getJson($url)->assertOk();

        $post->forceDelete();
        $this->assertDatabaseCount('post_edits', 0);
    }

    public function test_private_post_draft_and_switched_off_plugin(): void
    {
        $author = User::factory()->create();
        $draft = $this->write($author, ['is_draft' => true]);
        $this->actingAs($author)->patch("/posts/{$draft->id}", ['body' => 'Чернетка 2'])->assertRedirect();
        $this->assertNull($draft->fresh()->edited_at);
        $this->assertDatabaseCount('post_edits', 0);

        $private = $this->write($author, ['visibility' => 'private']);
        $this->patch("/posts/{$private->id}", ['body' => 'Інше'])->assertRedirect();
        $this->actingAs(User::factory()->create())->getJson("/posts/{$private->id}/history")->assertNotFound();
        $this->actingAs(User::factory()->admin()->create())->getJson("/posts/{$private->id}/history")->assertNotFound();

        app(Plugins::class)->set('post_history', false);
        $this->actingAs($author)->getJson("/posts/{$private->id}/history")->assertStatus(404);
    }
}
