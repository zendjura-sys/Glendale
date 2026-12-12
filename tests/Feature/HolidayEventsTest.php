<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\SiteEvent;
use App\Models\User;
use App\Models\UserCosmetic;
use App\Services\Auth\ApiTokens;
use App\Services\Events\HolidayCalendar;
use App\Services\Quests\SeasonPass;
use App\Support\Seasons;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/** Свята GameCon: події з календаря (лише додаються), тимчасові бейджі, річниця. */
class HolidayEventsTest extends TestCase
{
    use RefreshDatabase;

    public function test_calendar_creates_holiday_once_and_leaves_admin_events_alone(): void
    {
        $calendar = app(HolidayCalendar::class);
        $now = CarbonImmutable::parse('2026-12-15 12:00', 'Europe/Kyiv');

        $this->assertSame(['newyear-2026'], $calendar->sync($now));
        $event = SiteEvent::query()->where('slug', 'newyear-2026')->firstOrFail();
        $this->assertSame('newyear', $event->calendar_key);
        $this->assertSame('2026-12-20', $event->starts_at->timezone('Europe/Kyiv')->format('Y-m-d'));
        $this->assertSame('2027-01-10', $event->ends_at->timezone('Europe/Kyiv')->format('Y-m-d'));
        $this->assertSame(30, $event->badge_days);

        // Повторний запуск нічого не дублює.
        $this->assertSame([], $calendar->sync($now));

        // Свою подію адмін уже поставив на ці дні — календар не втручається.
        SiteEvent::query()->create(['slug' => 'admin-fest', 'title' => 'Фест', 'theme' => 'none', 'starts_at' => '2027-10-20', 'ends_at' => '2027-11-05', 'tasks' => [['metric' => 'posts', 'target' => 1]], 'reward' => [['type' => 'badge', 'value' => 'pass_star']]]);
        $this->assertSame([], $calendar->sync(CarbonImmutable::parse('2027-10-22 12:00', 'Europe/Kyiv')));
        $this->assertFalse(SiteEvent::query()->where('slug', 'halloween-2027')->exists());
    }

    public function test_holiday_badge_is_temporary_and_comes_off_after_it_ends(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-22 12:00', 'Europe/Kyiv'));
        app(HolidayCalendar::class)->sync();
        $user = User::factory()->create();
        foreach (range(1, 3) as $i) {
            Post::query()->create(['author_id' => $user->id, 'wall_type' => $user->getMorphClass(), 'wall_id' => $user->id, 'body' => "Свято {$i}", 'visibility' => 'public']);
        }
        $event = SiteEvent::query()->where('slug', 'newyear-2026')->firstOrFail();
        $event->forceFill(['tasks' => [['metric' => 'posts', 'target' => 3]]])->save();

        $token = app(ApiTokens::class)->issue($user, 'android');
        $this->withToken($token)->getJson('/api/v1/site/season-events/newyear-2026')->assertOk()
            ->assertJsonPath('event.complete', true)->assertJsonPath('event.badge_until', $event->ends_at->copy()->addDays(30)->toIso8601String());
        $this->withToken($token)->postJson('/api/v1/site/season-events/newyear-2026/claim')->assertSuccessful();

        $badge = UserCosmetic::query()->where('user_id', $user->id)->where('value', 'ev_snow')->firstOrFail();
        $this->assertNotNull($badge->expires_at);
        app(SeasonPass::class)->equip($user, 'badge', 'ev_snow');
        $this->assertSame('ev_snow', $user->refresh()->cosmetics['badge'] ?? null);

        // Минув термін: бейдж знято, але з інвентаря він не зник; вдягнути знову не можна.
        $this->travelTo($badge->expires_at->copy()->addDay());
        $this->assertSame(1, app(HolidayCalendar::class)->unequipExpired());
        $this->assertNull($user->refresh()->cosmetics['badge'] ?? null);
        $this->assertTrue(UserCosmetic::query()->whereKey($badge->id)->exists());
        $this->expectException(ValidationException::class);
        app(SeasonPass::class)->equip($user, 'badge', 'ev_snow');
    }

    public function test_anniversary_season_has_decorations_by_date(): void
    {
        $this->assertSame('anniversary', Seasons::byDate(CarbonImmutable::parse('2027-10-03', 'Europe/Kyiv')));
        $this->assertSame('halloween', Seasons::byDate(CarbonImmutable::parse('2027-10-30', 'Europe/Kyiv')));
        $this->assertNull(Seasons::byDate(CarbonImmutable::parse('2027-10-15', 'Europe/Kyiv')));
        [$start] = HolidayCalendar::window(config('site_events.calendar.anniversary'), CarbonImmutable::parse('2027-09-26', 'Europe/Kyiv'));
        $this->assertSame('2027-10-01', $start->format('Y-m-d'));
    }
}
