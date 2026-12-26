<?php

namespace Tests\Feature;

use App\Models\Comment;
use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\Playlist;
use App\Models\Post;
use App\Models\Track;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\MusicService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** «Повернути» (T22): видалене зникає одразу, повертає лише той, хто видалив, і лише протягом хвилини. */
class UndoTest extends TestCase
{
    use RefreshDatabase;

    private function publish(User $author): Post
    {
        $this->actingAs($author)->post('/posts', ['body' => 'Збираємось о дев’ятій', 'visibility' => 'public'])->assertSessionHasNoErrors();

        return Post::query()->latest('id')->firstOrFail();
    }

    public function test_a_deleted_post_is_gone_at_once_and_comes_back_once(): void
    {
        [$me, $other] = User::factory()->count(2)->create();
        $post = $this->publish($me);
        $this->actingAs($me)->delete("/posts/{$post->id}")->assertRedirect();
        $this->assertSoftDeleted($post);

        $body = ['kind' => 'post', 'id' => $post->id];
        $this->actingAs($other)->postJson('/undo', $body)->assertStatus(410);
        $this->actingAs($me)->postJson('/undo', $body)->assertOk();
        $this->assertNotSoftDeleted($post);
        $this->actingAs($me)->postJson('/undo', $body)->assertStatus(410);
    }

    public function test_it_is_too_late_after_a_minute(): void
    {
        $me = User::factory()->create();
        $post = $this->publish($me);
        $this->withToken(app(ApiTokens::class)->issue($me, 'android'));
        $this->deleteJson("/api/v1/posts/{$post->id}")->assertOk()->assertJsonPath('undo', ['kind' => 'post', 'id' => $post->id]);
        $this->travel(2)->minutes();
        $this->postJson('/api/v1/site/undo', ['kind' => 'post', 'id' => $post->id])->assertStatus(410);
        $this->assertSoftDeleted($post);
    }

    public function test_a_moderator_removal_is_not_undone_by_the_author(): void
    {
        $me = User::factory()->create();
        $staff = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $post = $this->publish($me);
        $this->actingAs($staff)->delete("/posts/{$post->id}");
        $this->actingAs($me)->postJson('/undo', ['kind' => 'post', 'id' => $post->id])->assertStatus(410);
        $this->assertSoftDeleted($post);
    }

    public function test_a_comment_returns_with_the_counter(): void
    {
        $me = User::factory()->create();
        $post = $this->publish($me);
        $this->actingAs($me)->postJson("/posts/{$post->id}/comments", ['body' => 'Буду'])->assertSuccessful();
        $comment = Comment::query()->firstOrFail();
        $this->actingAs($me)->deleteJson("/comments/{$comment->id}")->assertOk()->assertJsonPath('comments_count', 0);
        $this->actingAs($me)->postJson('/undo', ['kind' => 'comment', 'id' => $comment->id])->assertOk();
        $this->assertSame(1, $post->refresh()->comments_count);
        $this->assertNotSoftDeleted($comment);
    }

    public function test_a_photo_returns_to_its_album(): void
    {
        $me = User::factory()->create();
        $album = PhotoAlbum::query()->forceCreate(['owner_type' => $me->getMorphClass(), 'owner_id' => $me->id, 'title' => 'Літо', 'privacy' => 'public']);
        $photo = Photo::query()->forceCreate(['album_id' => $album->id, 'user_id' => $me->id, 'path' => 'photos/a.webp', 'width' => 10, 'height' => 10]);
        $album->recount();

        $this->actingAs($me)->deleteJson("/photos/{$photo->id}")->assertOk()->assertJsonPath('undo.kind', 'photo');
        $this->assertSame(0, $album->refresh()->photos_count);
        $this->actingAs($me)->postJson('/undo', ['kind' => 'photo', 'id' => $photo->id])->assertOk();
        $this->assertSame(1, $album->refresh()->photos_count);
    }

    public function test_a_playlist_track_returns_to_its_place(): void
    {
        $me = User::factory()->create();
        $playlist = Playlist::query()->forceCreate(['user_id' => $me->id, 'title' => 'У дорогу', 'is_public' => true]);
        $tracks = collect(['Перша', 'Друга', 'Третя'])->map(fn (string $title) => Track::query()->forceCreate(['user_id' => $me->id, 'title' => $title, 'artist' => 'Гурт', 'path' => "music/{$title}.mp3", 'duration' => 60]));
        $tracks->each(fn (Track $track) => app(MusicService::class)->attach($playlist, $track));

        $path = "/music/playlists/{$playlist->id}/tracks/{$tracks[1]->id}";
        $position = $this->actingAs($me)->deleteJson($path)->assertOk()->json('position');
        $this->actingAs($me)->postJson($path, ['position' => $position])->assertOk()->assertJsonPath('added', true);
        $this->assertSame(['Перша', 'Друга', 'Третя'], $playlist->tracks()->orderByPivot('position')->pluck('title')->all());
    }
}
