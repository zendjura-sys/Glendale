<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Game;
use App\Models\GuildRaid;
use App\Models\MovieNight;
use App\Models\PartyPost;
use App\Models\PartyTraining;
use App\Models\User;
use App\Notifications\EventReminder;
use App\Notifications\GuildRaidNotice;
use App\Services\Auth\ApiTokens;
use App\Services\Clans\GuildRaids;
use App\Services\EventCalendar;
use App\Services\Party\Trainings;
use App\Support\UserTime;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Один календар з усіх розділів і час за годинником людини. */
class OneCalendarTest extends TestCase
{
    use RefreshDatabase;

    public function test_plans_from_every_section_are_in_one_calendar(): void
    {
        $this->travelTo('2026-12-23 10:00:00');
        $me = User::factory()->create();
        $host = User::factory()->create();
        $party = PartyPost::query()->create(['user_id' => $host->id, 'title' => 'Катка', 'slots' => 4, 'starts_at' => now()->addHours(5), 'expires_at' => now()->addDay()]);
        $party->members()->create(['user_id' => $me->id]);
        PartyPost::query()->create(['user_id' => $host->id, 'title' => 'Чуже паті', 'slots' => 4, 'starts_at' => now()->addHours(5), 'expires_at' => now()->addDay()]);
        MovieNight::query()->create(['host_id' => $host->id, 'title' => 'Дюна', 'starts_at' => now()->addHours(3), 'status' => MovieNight::VOTING])->guests()->attach([$me->id]);
        // Четвер 20:00 за Києвом — це 18:00 UTC.
        PartyTraining::query()->create(['user_id' => $host->id, 'title' => 'Аім', 'weekday' => 3, 'time' => '20:00'])->members()->attach([$me->id]);
        $clan = $this->guild($host);
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $me->id, 'role' => 'member', 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $raid = GuildRaid::query()->create(['clan_id' => $clan->id, 'title' => 'Ульдуар', 'starts_at' => now()->addDays(2), 'tanks' => 1, 'healers' => 1, 'dps' => 3, 'dkp' => 0, 'status' => GuildRaid::OPEN]);

        $events = $this->actingAs($me)->getJson('/events')->assertOk()->json('events');
        $this->assertSame(['Дюна', 'Катка', 'Аім', 'Ульдуар'], array_column($events, 'title'));
        $this->assertSame('2026-12-24T18:00:00+00:00', $events[2]['starts_at']);
        $this->assertNull($events[1]['rsvp_url']);
        // Записатися на рейд ще треба — статусу немає.
        $this->assertNull($events[3]['status']);
        $this->assertSame(['Катка', 'Аім'], array_column($this->getJson('/events?kind=party')->json('events'), 'title'));
        // Застосунок для Android кіно не показує.
        $app = $this->withToken(app(ApiTokens::class)->issue($me, 'android'))->getJson('/api/v1/site/events')->assertOk();
        $this->assertSame(['Катка', 'Аім', 'Ульдуар'], array_column($app->json('events'), 'title'));
        $this->flushHeaders();
        $this->actingAs($me)->get('/events/party/'.$party->id.'.ics')->assertOk()->assertSee('SUMMARY:Паті: Катка');
        $this->actingAs(User::factory()->create())->get('/events/raid/'.$raid->id.'.ics')->assertNotFound();
        $this->get('/events/nothing/1.ics')->assertNotFound();
    }

    public function test_party_and_training_get_one_reminder(): void
    {
        Notification::fake();
        $this->travelTo('2026-12-24 17:40:00');
        $me = User::factory()->create();
        PartyPost::query()->create(['user_id' => $me->id, 'title' => 'Катка', 'slots' => 4, 'starts_at' => now()->addMinutes(25), 'expires_at' => now()->addDay()]);
        PartyTraining::query()->create(['user_id' => $me->id, 'title' => 'Аім', 'weekday' => 3, 'time' => '20:00'])->members()->attach([$me->id]);
        app(EventCalendar::class)->remind();
        app(EventCalendar::class)->remind();
        Notification::assertSentToTimes($me, EventReminder::class, 2);
        Notification::assertSentTo($me, EventReminder::class, fn (EventReminder $n) => $n->text === '⏰ За 20 хв: тренування «Аім»');
    }

    public function test_device_zone_is_remembered_and_used_in_texts(): void
    {
        Notification::fake();
        $this->travelTo('2026-07-01 10:00:00');
        $leader = User::factory()->create();
        $kyiv = User::factory()->create();
        $london = User::factory()->create();
        $this->withToken(app(ApiTokens::class)->issue($london, 'android'))->withHeader(UserTime::HEADER, 'Europe/London')->getJson('/api/v1/me')->assertOk();
        $this->flushHeaders();
        $this->actingAs($kyiv)->withUnencryptedCookie(UserTime::COOKIE, 'Europe/Kiev')->get('/friends')->assertOk();
        $this->assertSame('Europe/London', $london->fresh()?->timezone);
        $this->assertSame('Europe/Kyiv', $kyiv->fresh()?->timezone);
        $this->withUnencryptedCookie(UserTime::COOKIE, 'Mars/Base')->get('/friends');
        $this->assertSame('Europe/Kyiv', $kyiv->fresh()?->timezone);

        $clan = $this->guild($leader);
        foreach ([$kyiv, $london] as $u) {
            ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $u->id, 'role' => 'member', 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()]);
        }
        app(GuildRaids::class)->create($clan, $leader, ['title' => 'Ульдуар', 'starts_at' => '2026-07-01T18:00:00Z', 'tanks' => 1, 'healers' => 1, 'dps' => 3, 'dkp' => 0]);
        Notification::assertSentTo($kyiv, GuildRaidNotice::class, fn (GuildRaidNotice $n) => str_contains($n->text, '01.07 21:00'));
        Notification::assertSentTo($london, GuildRaidNotice::class, fn (GuildRaidNotice $n) => str_contains($n->text, '01.07 19:00'));
    }

    public function test_time_without_zone_is_kyiv_and_weekly_repeat_keeps_the_hour(): void
    {
        $this->assertSame('2026-07-01T17:00:00+00:00', UserTime::parse('2026-07-01T20:00')->toIso8601String());
        $this->assertSame('2026-07-01T20:00:00+00:00', UserTime::parse('2026-07-01T20:00:00Z')->toIso8601String());
        // 25 жовтня 2026 Київ переходить на зимовий час: 20:00 лишається 20:00.
        $this->assertSame('2026-10-28 20:00', UserTime::addWeeks(Carbon::parse('2026-10-21 17:00:00'))->setTimezone('Europe/Kyiv')->format('Y-m-d H:i'));
    }

    public function test_training_check_in_after_midnight_counts_kyiv_day(): void
    {
        // 22:30 UTC середи — у Києві вже четвер, 00:30.
        $this->travelTo('2026-12-23 22:30:00');
        $me = User::factory()->create();
        $training = PartyTraining::query()->create(['user_id' => $me->id, 'title' => 'Аім', 'weekday' => 3, 'time' => '00:30']);
        $training->members()->attach([$me->id]);
        $training->refresh();
        $service = app(Trainings::class);
        $service->checkin($training, $me);
        $card = $service->card($training, $me);
        $this->assertTrue($card['today']);
        $this->assertTrue($card['checked']);
        $this->assertSame('2026-12-24', $card['next']);
    }

    private function guild(User $leader): Clan
    {
        $clan = Clan::query()->create(['type' => 'guild', 'slug' => 'ravens', 'name' => 'Ravens', 'tag' => 'RVN', 'owner_id' => $leader->id, 'features' => ['events', 'shifts'], 'game_id' => Game::query()->create(['slug' => 'wow', 'name' => 'World of Warcraft', 'letter' => 'W', 'category' => 'mmo', 'is_published' => true])->id]);
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $leader->id, 'role' => 'leader', 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()]);

        return $clan;
    }
}
