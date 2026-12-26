<?php

namespace Tests\Feature;

use App\Http\Controllers\FeedController;
use App\Models\Friendship;
use App\Models\Post;
use App\Models\PostCoauthorInvite;
use App\Models\User;
use App\Models\UserBlock;
use App\Notifications\PostInteraction;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use App\Services\PostPresenter;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Спільний пост: згода, обидві сторінки, видимість «лише друзям», блокування, вихід. */
class PostCoauthorsTest extends TestCase
{
    use RefreshDatabase;

    private User $author;

    private User $friend;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->author = User::factory()->create();
        $this->friend = User::factory()->create();
        $this->befriend($this->author, $this->friend);
    }

    private function befriend(User $a, User $b): void
    {
        Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
    }

    /** @param array<string, mixed> $extra */
    private function makePost(array $extra = []): Post
    {
        return Post::factory()->create(['author_id' => $this->author->id, 'wall_type' => $this->author->getMorphClass(), 'wall_id' => $this->author->id, 'visibility' => 'public', ...$extra]);
    }

    private function joined(string $visibility = 'public'): Post
    {
        $post = $this->makePost(['visibility' => $visibility]);
        $this->actingAs($this->author)->postJson("/posts/{$post->id}/coauthor", ['user_id' => $this->friend->id])->assertOk();
        $this->actingAs($this->friend)->postJson("/posts/{$post->id}/coauthor/accept")->assertOk();

        return $post->refresh();
    }

    private function sees(?User $viewer, Post $post): bool
    {
        return Post::query()->whereKey($post->id)->visibleTo($viewer, $viewer ? app(FriendshipService::class)->friendIds($viewer) : [])->exists();
    }

    public function test_second_author_appears_only_after_consent(): void
    {
        $post = $this->makePost();
        $this->actingAs($this->author)->postJson("/posts/{$post->id}/coauthor", ['user_id' => $this->friend->id])
            ->assertOk()->assertJsonPath('post.coauthor_invite.mine', false)->assertJsonMissingPath('post.coauthor');
        Notification::assertSentTo($this->friend, PostInteraction::class, fn (PostInteraction $n) => $n->kind === PostInteraction::COAUTHOR);

        $stranger = app(PostPresenter::class)->one($post->refresh(), User::factory()->create());
        $this->assertArrayNotHasKey('coauthor', $stranger);
        $this->assertArrayNotHasKey('coauthor_invite', $stranger);

        $this->actingAs($this->friend)->postJson("/posts/{$post->id}/coauthor/accept")->assertOk()->assertJsonPath('post.coauthor.id', $this->friend->id);
        Notification::assertSentTo($this->author, PostInteraction::class, fn (PostInteraction $n) => $n->kind === PostInteraction::COAUTHOR_YES);
        $this->get('/'.$this->friend->username)->assertInertia(fn ($page) => $page->where('posts.data.0.id', $post->id));
    }

    public function test_only_friend_and_only_author_can_invite(): void
    {
        $post = $this->makePost();
        $this->actingAs($this->author)->postJson("/posts/{$post->id}/coauthor", ['user_id' => User::factory()->create()->id])->assertStatus(422);
        $this->actingAs($this->friend)->postJson("/posts/{$post->id}/coauthor", ['user_id' => $this->author->id])->assertForbidden();
        $this->postJson("/posts/{$post->id}/coauthor/accept")->assertNotFound();
        $private = $this->makePost(['visibility' => 'private']);
        $this->actingAs($this->author)->postJson("/posts/{$private->id}/coauthor", ['user_id' => $this->friend->id])->assertStatus(422);
    }

    public function test_friends_only_post_reaches_friends_of_both_and_nobody_else(): void
    {
        $theirs = User::factory()->create();
        $this->befriend($this->friend, $theirs);
        $post = $this->makePost(['visibility' => 'friends']);
        $this->actingAs($this->author)->postJson("/posts/{$post->id}/coauthor", ['user_id' => $this->friend->id])->assertOk();
        $this->assertFalse($this->sees($theirs, $post));

        $this->actingAs($this->friend)->postJson("/posts/{$post->id}/coauthor/accept")->assertOk();
        $this->assertTrue($this->sees($theirs, $post));
        $this->assertFalse($this->sees(User::factory()->create(), $post));
        $this->assertFalse($this->sees(null, $post));

        $this->actingAs($this->friend)->deleteJson("/posts/{$post->id}/coauthor")->assertOk();
        $this->assertFalse($this->sees($theirs, $post));
    }

    public function test_list_post_made_after_joining_is_not_opened_to_coauthors_friends(): void
    {
        $theirs = User::factory()->create();
        $this->befriend($this->friend, $theirs);
        $post = $this->joined('friends');
        $post->update(['visibility' => 'private']);
        $this->assertFalse($this->sees($theirs, $post));
    }

    public function test_feed_shows_shared_post_once(): void
    {
        $both = User::factory()->create();
        $this->befriend($both, $this->author);
        $this->befriend($both, $this->friend);
        $post = $this->joined();
        $ids = collect($this->withToken(app(ApiTokens::class)->issue($both, 'x'))->getJson('/api/v1/feed?tab=friends')->assertOk()->json('posts.data') ?? [])->pluck('id');
        $this->assertSame(1, $ids->filter(fn ($id) => $id === $post->id)->count());
    }

    public function test_blocking_either_author_hides_the_post_and_block_between_them_splits_it(): void
    {
        $viewer = User::factory()->create();
        $post = $this->joined();
        UserBlock::query()->create(['user_id' => $this->friend->id, 'blocked_id' => $viewer->id]);
        $this->assertFalse($this->sees($viewer, $post));

        UserBlock::query()->create(['user_id' => $this->friend->id, 'blocked_id' => $this->author->id]);
        $this->assertNull($post->refresh()->coauthor_id);
        $this->assertTrue($this->sees($viewer, $post));
    }

    public function test_block_cancels_a_pending_invite(): void
    {
        $post = $this->makePost();
        PostCoauthorInvite::query()->create(['post_id' => $post->id, 'user_id' => $this->friend->id]);
        UserBlock::query()->create(['user_id' => $this->author->id, 'blocked_id' => $this->friend->id]);
        $this->assertDatabaseCount('post_coauthor_invites', 0);
    }

    public function test_only_author_edits_and_deletes(): void
    {
        $post = $this->joined();
        $card = app(PostPresenter::class)->one($post, $this->friend);
        $this->assertFalse($card['can']['edit']);
        $this->assertFalse($card['can']['delete']);
        $this->actingAs($this->friend)->patchJson("/posts/{$post->id}", ['body' => 'чуже'])->assertForbidden();
        $this->deleteJson("/posts/{$post->id}")->assertForbidden();
        $this->actingAs(User::factory()->create())->deleteJson("/posts/{$post->id}/coauthor")->assertForbidden();
    }

    public function test_deleted_account_leaves_the_post_to_the_author(): void
    {
        $post = $this->joined();
        $this->friend->forceDelete();
        $this->assertNull($post->refresh()->coauthor_id);
        $this->assertTrue($this->sees(null, $post));
    }

    public function test_authors_pin_does_not_pin_on_coauthors_page(): void
    {
        $post = $this->joined();
        $post->update(['is_pinned' => true]);
        $own = Post::factory()->create(['author_id' => $this->friend->id, 'wall_type' => $this->friend->getMorphClass(), 'wall_id' => $this->friend->id, 'visibility' => 'public']);
        $this->actingAs($this->friend)->get('/'.$this->friend->username)->assertInertia(fn ($page) => $page
            ->where('posts.data.0.id', $own->id)->where('posts.data.1.id', $post->id)->where('posts.data.1.is_pinned', false));
        $this->get('/'.$this->author->username)->assertInertia(fn ($page) => $page->where('posts.data.0.is_pinned', true));
    }

    public function test_profile_pages_go_on_without_gaps(): void
    {
        $shared = $this->joined();
        $shared->update(['is_pinned' => true]);
        $ids = [];
        for ($i = 0; $i < FeedController::PER_PAGE + 3; $i++) {
            $ids[] = Post::factory()->create(['author_id' => $this->friend->id, 'wall_type' => $this->friend->getMorphClass(), 'wall_id' => $this->friend->id, 'visibility' => 'public', 'is_pinned' => $i === 2])->id;
        }
        $seen = [];
        $url = '/'.$this->friend->username;
        do {
            $page = $this->actingAs($this->friend)->get($url)->assertOk()->viewData('page');
            array_push($seen, ...array_column($page['props']['posts']['data'], 'id'));
            $next = $page['scrollProps']['posts']['nextPage'] ?? null;
            $url = '/'.$this->friend->username.'?cursor='.$next;
        } while ($next !== null);
        $this->assertSame($ids[2], $seen[0]);
        $this->assertSame($shared->id, end($seen));
        $this->assertEqualsCanonicalizing([...$ids, $shared->id], $seen);
    }

    public function test_like_tells_both_authors(): void
    {
        $post = $this->joined();
        $this->actingAs(User::factory()->create())->postJson("/posts/{$post->id}/like")->assertOk();
        Notification::assertSentTo([$this->author, $this->friend], PostInteraction::class, fn (PostInteraction $n) => $n->kind === PostInteraction::LIKE);
    }

    public function test_plugin_off(): void
    {
        app(Plugins::class)->set('post_coauthors', false);
        $post = $this->makePost();
        $this->actingAs($this->author)->postJson("/posts/{$post->id}/coauthor", ['user_id' => $this->friend->id])->assertNotFound();
    }
}
