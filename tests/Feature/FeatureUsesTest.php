<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Analytics\FeatureUses;
use App\Services\Auth\ApiTokens;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Що люди відкривають (T5): рахунок за день без імен, фонове не рахується, нічого не вимикається. */
class FeatureUsesTest extends TestCase
{
    use RefreshDatabase;

    private function sum(string $key, string $platform = 'web'): int
    {
        return (int) DB::table('feature_uses')->where('key', $key)->sum($platform);
    }

    public function test_a_person_counts_once_a_day_and_only_for_what_they_opened(): void
    {
        [$a, $b] = User::factory()->count(2)->create();
        $this->actingAs($a)->get('/games')->assertOk();
        $this->actingAs($a)->get('/games')->assertOk();
        $this->assertSame(1, $this->sum('games'));
        $this->actingAs($b)->get('/games')->assertOk();
        $this->assertSame(2, $this->sum('games'));

        // Завантаження наперед і фоновий запит — не відкриття.
        $this->actingAs($a)->get('/music', ['Purpose' => 'prefetch']);
        $this->actingAs($a)->getJson('/music');
        $this->assertSame(0, $this->sum('music'));

        $this->travel(1)->days();
        $this->actingAs($a)->get('/games')->assertOk();
        $this->assertSame(3, $this->sum('games'));
        // Лише день, назва й числа: жодного стовпця про людину.
        $this->assertSame(['app', 'day', 'key', 'kind', 'web'], collect(Schema::getColumnListing('feature_uses'))->sort()->values()->all());
    }

    public function test_the_app_counts_the_section_on_screen_not_background_requests(): void
    {
        $user = User::factory()->create();
        $token = app(ApiTokens::class)->issue($user, 'android');
        $this->withToken($token)->getJson('/api/v1/games', [FeatureUses::SCREEN => 'feed']);
        $this->withToken($token)->getJson('/api/v1/games');
        $this->assertSame(0, $this->sum('games', 'app'));
        $this->withToken($token)->getJson('/api/v1/games', [FeatureUses::SCREEN => 'games'])->assertOk();
        $this->assertSame(1, $this->sum('games', 'app'));
        $this->assertSame(0, $this->sum('games'));
    }

    public function test_the_admin_table_marks_rare_functions_only_with_enough_data_and_turns_nothing_off(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN, 'two_factor_confirmed_at' => now(), 'two_factor_secret' => 'x']);
        $people = User::factory()->count(10)->create();
        $day = fn (int $ago) => now('Europe/Kyiv')->subDays($ago)->toDateString();
        DB::table('feature_uses')->insert([
            ['day' => $day(5), 'kind' => 'module', 'key' => 'games', 'web' => 60, 'app' => 20],
            ['day' => $day(5), 'kind' => 'plugin', 'key' => 'streaks', 'web' => 1, 'app' => 0],
        ]);
        foreach (range(0, 11) as $ago) {
            DB::table('user_active_days')->insert($people->map(fn (User $u) => ['user_id' => $u->id, 'day' => $day($ago), 'platform' => 'web'])->all());
        }
        $row = fn (string $key) => collect(app(FeatureUses::class)->report()['rows'])->firstWhere('key', $key);
        $this->assertFalse(app(FeatureUses::class)->report()['enough']);
        $this->assertFalse($row('streaks')['rare']);

        DB::table('feature_uses')->insert(['day' => $day(20), 'kind' => 'module', 'key' => 'games', 'web' => 1, 'app' => 0]);
        $this->assertTrue($row('streaks')['rare']);
        $this->assertFalse($row('games')['rare']);
        // Чого не бачили жодного разу, того не засуджуємо.
        $this->assertFalse($row('palettes')['rare']);
        $this->assertTrue(app(Plugins::class)->onForSite('streaks'));

        $this->actingAs($people[0])->get('/admin/usage')->assertForbidden();
        $this->actingAs($admin)->get('/admin/usage')->assertOk()->assertInertia(fn (Assert $page) => $page->component('admin/usage')->has('report.rows'));

        $this->travel(FeatureUses::KEEP_DAYS + 30)->days();
        app(FeatureUses::class)->prune();
        $this->assertSame(0, DB::table('feature_uses')->count());
    }

    public function test_a_broken_counter_does_not_break_the_page(): void
    {
        Schema::drop('feature_uses');
        Cache::flush();
        $this->actingAs(User::factory()->create())->get('/games')->assertOk();
    }
}
