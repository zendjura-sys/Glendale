<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Feed\DiscoverRank;
use App\Services\Feed\FeedTaste;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** «Цікаве»: свіже й близьке вище, «показувати менше такого» справді прибирає. */
class FeedTasteTest extends TestCase
{
    use RefreshDatabase;

    private function write(User $author, string $body, int $likes = 0, int $hours = 1): Post
    {
        $post = Post::query()->create(['author_id' => $author->id, 'wall_type' => 'user', 'wall_id' => $author->id, 'body' => $body, 'visibility' => 'public']);
        $post->forceFill(['likes_count' => $likes, 'created_at' => now()->subHours($hours)])->save();

        return $post;
    }

    /** @return list<string> */
    private function discover(User $viewer, int $page = 1): array
    {
        $bodies = [];
        $this->withoutVite()->actingAs($viewer->fresh())->get('/feed?tab=discover&page='.$page)->assertOk()
            ->assertInertia(function (Assert $props) use (&$bodies) {
                $bodies = array_column($props->toArray()['props']['posts']['data'], 'body');
            });

        return $bodies;
    }

    public function test_fresh_post_beats_an_old_hit_and_authors_alternate(): void
    {
        [$viewer, $busy, $other] = User::factory()->count(3)->create();
        $this->write($busy, 'старий хіт', 40, 24 * 25);
        $this->write($busy, 'свіжий один', 6, 2);
        $this->write($busy, 'свіжий два', 5, 2);
        $this->write($other, 'свіжий іншого', 4, 2);

        $this->assertSame(['свіжий один', 'свіжий іншого', 'свіжий два', 'старий хіт'], $this->discover($viewer));
    }

    public function test_pages_do_not_repeat_even_when_likes_change(): void
    {
        $viewer = User::factory()->create();
        foreach (range(1, 14) as $i) {
            $this->write(User::factory()->create(), 'запис '.$i, $i);
        }
        $first = $this->discover($viewer);
        Post::query()->whereNotIn('body', $first)->update(['likes_count' => 500]);
        $second = $this->discover($viewer, 2);

        $this->assertCount(10, $first);
        $this->assertCount(4, $second);
        $this->assertSame([], array_intersect($first, $second));
    }

    public function test_less_of_author_topic_and_game_and_back(): void
    {
        [$viewer, $a, $b, $c] = User::factory()->count(4)->create();
        $game = Game::query()->create(['name' => 'Dota 2', 'slug' => 'dota-2', 'letter' => 'D', 'category' => 'game', 'is_published' => true]);
        $one = $this->write($a, 'перший');
        $this->write($a, 'другий того ж автора');
        $topic = $this->write($b, 'про погоду #погода');
        $match = $this->write($c, 'катка');
        DB::table('post_game')->insertOrIgnore(['post_id' => $match->id, 'game_id' => $game->id]);
        $token = app(ApiTokens::class)->issue($viewer, 'android');
        $call = fn (string $method, string $path, array $data = []) => $this->withToken($token)->json($method, '/api/v1/site'.$path, $data)->assertOk();

        $call('POST', "/posts/{$one->id}/hide", ['scope' => 'post']);
        $this->assertNotContains('перший', $this->discover($viewer));
        $this->assertContains('другий того ж автора', $this->discover($viewer));
        $call('DELETE', "/posts/{$one->id}/hide");
        $this->assertContains('перший', $this->discover($viewer));

        $call('POST', "/posts/{$one->id}/hide", ['scope' => 'author']);
        $call('POST', "/posts/{$topic->id}/hide", ['scope' => 'topic', 'value' => 'погода']);
        $call('POST', "/posts/{$match->id}/hide", ['scope' => 'game', 'value' => 'dota-2']);
        $call('DELETE', "/posts/{$topic->id}/hide");
        $call('DELETE', "/posts/{$match->id}/hide");
        $this->assertSame([], $this->discover($viewer));

        $less = $call('GET', '/feed/less')->json('less');
        $this->assertSame(['author', 'topic', 'game'], array_column($less, 'kind'));
        foreach ($less as $item) {
            $call('DELETE', '/feed/less', ['kind' => $item['kind'], 'value' => $item['value']]);
        }
        $this->assertSame([], app(FeedTaste::class)->all($viewer->fresh()));
        $this->assertCount(3, $this->discover($viewer->fresh()), 'сам прибраний запис лишається прибраним');
    }

    public function test_order_uses_few_queries(): void
    {
        $viewer = User::factory()->create();
        foreach (range(1, 8) as $i) {
            $this->write(User::factory()->create(), 'q'.$i);
        }
        DB::enableQueryLog();
        app(DiscoverRank::class)->page(Post::query()->where(fn (Builder $q) => $q->where('visibility', 'public')), $viewer, 1, 5);
        $this->assertLessThanOrEqual(6, count(DB::getQueryLog()));
    }
}
