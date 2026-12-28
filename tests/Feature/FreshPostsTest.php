<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\User;
use App\Models\UserMute;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FreshPostsTest extends TestCase
{
    use RefreshDatabase;

    private function write(User $author, string $body = 'Запис'): Post
    {
        return Post::factory()->create(['author_id' => $author->id, 'wall_type' => 'user', 'wall_id' => $author->id, 'visibility' => Post::VISIBILITY_PUBLIC, 'body' => $body]);
    }

    public function test_capsule_counts_exactly_what_the_feed_will_show(): void
    {
        [$me, $friend, $muted, $stranger] = User::factory()->count(4)->create()->all();
        $friends = app(FriendshipService::class);
        foreach ([$friend, $muted] as $person) {
            $friends->request($person, $me);
            $friends->accept($me, $person);
        }
        UserMute::query()->create(['user_id' => $me->id, 'muted_id' => $muted->id]);
        $seen = $this->write($friend, 'Вже показаний');

        $url = "/feed/fresh?tab=friends&hour=12&after={$seen->id}";
        $this->actingAs($me)->getJson($url)->assertOk()->assertExactJson(['count' => 0]);

        $this->write($friend, 'Новий');
        $this->write($muted, 'Заглушений');
        $this->write($stranger, 'Чужий');
        $this->write($me, 'Мій');
        $this->getJson($url)->assertExactJson(['count' => 1]);
        // Рекомендації складає алгоритм, а без межі рахувати нічого.
        $this->getJson("/feed/fresh?tab=discover&after={$seen->id}")->assertExactJson(['count' => 0]);
        $this->getJson('/feed/fresh?tab=friends')->assertExactJson(['count' => 0]);

        $this->app['auth']->forgetGuards();
        $app = $this->withToken(app(ApiTokens::class)->issue($me));
        $app->getJson("/api/v1/site{$url}")->assertExactJson(['count' => 1]);
        $shown = (array) $app->getJson('/api/v1/feed?tab=friends&hour=12')->assertOk()->json('posts.data');
        $this->assertCount(1, array_filter($shown, fn (array $p) => $p['id'] > $seen->id && $p['author']['id'] !== $me->id));
    }
}
