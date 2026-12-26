<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

/** «Момент досягнення» в застосунку: новий рівень і бейджі приходять рівно один раз. */
class FreshAchievementsTest extends TestCase
{
    use RefreshDatabase;

    public function test_fresh_badges_and_level_arrive_once(): void
    {
        $user = User::factory()->create();
        $this->withToken(app(ApiTokens::class)->issue($user, 'android'));
        $fresh = function () use ($user) {
            Cache::forget("achievements.{$user->id}");

            return $this->postJson('/api/v1/site/level/fresh')->assertOk()->json();
        };

        // Перший запит — точка відліку: давні бейджі не сиплються лавиною.
        $this->assertSame(['level' => null, 'badges' => []], $fresh());

        Post::factory()->count(60)->create(['author_id' => $user->id]);
        $data = $fresh();
        $this->assertGreaterThan(1, $data['level']['level']);
        $this->assertNotEmpty($data['badges']);
        $this->assertSame(['key', 'title', 'icon', 'rarity'], array_keys($data['badges'][0]));

        $this->assertSame(['level' => null, 'badges' => []], $fresh());
    }

    public function test_guest_is_refused(): void
    {
        $this->postJson('/api/v1/site/level/fresh')->assertUnauthorized();
    }
}
