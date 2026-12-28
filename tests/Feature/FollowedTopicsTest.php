<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\Post;
use App\Models\User;
use App\Models\UserBlock;
use App\Services\Auth\ApiTokens;
use App\Services\Feed\DiscoverRank;
use App\Services\Feed\Topics;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Стежити за хештегом: записи в «Цікавому» з підписом, не більше чверті стрічки, без заблокованих. */
class FollowedTopicsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // Уночі стрічка показує лише близьких, тем там немає: тест не має залежати від години запуску.
        $this->travelTo(now('Europe/Kyiv')->setTime(12, 0));
    }

    private function write(User $author, string $body, array $more = []): Post
    {
        return Post::factory()->create(['author_id' => $author->id, 'wall_type' => $author->getMorphClass(), 'wall_id' => $author->id, 'body' => $body, ...$more]);
    }

    public function test_tags_are_exact_and_know_cyrillic_and_case(): void
    {
        $this->assertSame(['ігри', 'rp', 'a_b-c'], Topics::extract('Люблю #ІГРИ, #RP і #a_b-c. Ще раз #rp, #x, #'.str_repeat('д', 41)));
        $author = User::factory()->create();
        $right = $this->write($author, 'Набір у #РП сьогодні');
        $this->write($author, 'Про #рпг нічого');
        $edited = $this->write($author, 'Було #рп');
        $edited->update(['body' => 'Стало без тегу']);
        $me = User::factory()->create();

        $this->actingAs($me)->postJson('/t/'.urlencode('#Рп').'/follow')->assertOk()->assertJsonPath('topics', ['рп']);
        $page = $this->get('/t/'.urlencode('рп'))->viewData('page')['props'];
        $this->assertSame([$right->id], array_column($page['posts']['data'], 'id'));
        $this->postJson('/t/'.urlencode('шлюхи').'/follow')->assertUnprocessable();
    }

    public function test_discover_marks_followed_posts_and_hides_blocked_and_less(): void
    {
        [$me, $author, $blocked] = User::factory()->count(3)->create()->all();
        foreach (range(1, 6) as $i) {
            $this->write(User::factory()->create(), "Запис {$i}");
        }
        $old = $this->write($author, 'Старий про #rp');
        DB::table('posts')->where('id', $old->id)->update(['created_at' => now()->subDays(20)]);
        $this->write($blocked, 'Чужий #rp');
        $own = $this->write($me, 'Мій #rp');
        UserBlock::query()->create(['user_id' => $me->id, 'blocked_id' => $blocked->id]);
        $me->mergePref(['topics' => ['rp']]);

        $feed = fn () => collect($this->actingAs($me)->get('/feed?tab=discover')->viewData('page')['props']['posts']['data'])->keyBy('id');
        $items = $feed();
        $this->assertSame('rp', $items[$old->id]['followed_topic']);
        $this->assertArrayNotHasKey('followed_topic', $items[$own->id] ?? []);
        $this->assertSame([], $items->filter(fn ($p) => $p['author']['id'] === $blocked->id)->all());

        $this->app['auth']->forgetGuards();
        $api = $this->withToken(app(ApiTokens::class)->issue($me, 'x'))->getJson('/api/v1/feed?tab=discover')->assertOk()->json('posts.data');
        $this->assertContains('rp', array_column($api, 'followed_topic'));

        // «Показувати менше» сильніше за підписку.
        $me->mergePref(['feed_less' => ['topics' => ['rp']]]);
        cache()->flush();
        $this->app['auth']->forgetGuards();
        $this->assertArrayNotHasKey($old->id, $feed()->all());
    }

    public function test_friends_feed_mixes_topics_in_time_order_without_repeats(): void
    {
        [$me, $friend, $author] = User::factory()->count(3)->create()->all();
        Friendship::query()->create(['requester_id' => $me->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED]);
        $me->mergePref(['topics' => ['rp']]);
        foreach (range(1, 24) as $i) {
            $this->write($friend, "Друг {$i} #rp");
            if ($i % 3 === 0) {
                $this->write($author, "Тема {$i} #RP");
            }
        }
        $check = function (callable $page): void {
            $seen = [];
            foreach ([1, 2] as $n) {
                $posts = $page($n);
                $topic = array_filter($posts, fn ($p) => isset($p['followed_topic']));
                $this->assertCount(13, $posts);
                $this->assertCount(3, $topic);
                foreach ($topic as $p) {
                    $this->assertStringStartsWith('Тема', $p['body']);
                }
                $seen = [...$seen, ...array_column($posts, 'id')];
            }
            $sorted = $seen;
            rsort($sorted);
            $this->assertSame($sorted, $seen);
            $this->assertCount(26, array_unique($seen));
        };
        $next = '/feed?tab=friends';
        $check(function () use ($me, &$next) {
            $props = $this->actingAs($me)->get($next)->viewData('page')['props'];
            $next = '/feed?tab=friends&cursor='.$props['posts']['next_cursor'];

            return $props['posts']['data'];
        });
        $this->app['auth']->forgetGuards();
        $token = app(ApiTokens::class)->issue($me, 'x');
        $check(fn (int $n) => $this->withToken($token)->getJson('/api/v1/feed?tab=friends&page='.$n)->assertOk()->json('posts.data'));
    }

    public function test_followed_posts_take_at_most_a_quarter(): void
    {
        $followed = array_fill_keys(range(1, 10), 'rp');
        $order = DiscoverRank::spread(range(1, 40), $followed);
        $this->assertCount(40, array_unique($order));
        foreach (range(0, 36) as $i) {
            $this->assertLessThanOrEqual(1, count(array_filter(array_slice($order, $i, 4), fn ($id) => $id <= 10)));
        }
        $this->assertSame(range(1, 8), DiscoverRank::spread(range(1, 8), []));
    }

    public function test_limit_and_settings_list(): void
    {
        $me = User::factory()->create();
        $me->mergePref(['topics' => array_map(fn ($i) => "tag{$i}", range(1, Topics::MAX))]);
        $this->assertSame(50, Topics::MAX);
        $this->actingAs($me)->postJson('/t/more/follow')->assertUnprocessable();
        $this->assertCount(50, $this->get('/settings/feed')->viewData('page')['props']['topics']);
        $this->postJson('/t/tag1/follow')->assertJsonPath('following', false);
    }
}
