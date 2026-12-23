<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMatch;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\FamilyAuditLog;
use App\Models\FamilyDailyTask;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\HallOfFameEntry;
use App\Models\PlaylistShare;
use App\Models\QuestClaim;
use App\Models\Track;
use App\Models\User;
use App\Notifications\ClanScrimNotice;
use App\Notifications\FamilyActivity;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyDaily;
use App\Services\Families\FamilyGate;
use App\Services\Families\FamilyRating;
use App\Services\Families\FamilyService;
use App\Services\HallOfFame;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Група B: випробувальний термін, завдання дня сім’ї, скріми, зал слави й спільні плейлисти. */
class FamilyClanGroupFiveTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Family $family;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $server = GtaServer::query()->create(['slug' => 'g5-rp', 'name' => 'G5 RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
        $this->family->forceFill(['status' => Family::STATUS_ACTIVE])->save();
    }

    private function mate(int $rank = 1, string $nick = 'Rocco_Lampone', string $status = FamilyMember::STATUS_ACTIVE): FamilyMember
    {
        return FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => User::factory()->create()->id, 'rp_nickname' => $nick, 'static_id' => (string) random_int(100, 99999), 'rank' => $rank, 'status' => $status, 'joined_at' => now()]);
    }

    private function token(User $user): string
    {
        return app(ApiTokens::class)->issue($user, 'android');
    }

    private function clan(string $name, string $tag, User $owner): Clan
    {
        $game = Game::query()->firstOrCreate(['slug' => 'cs2'], ['name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $this->actingAs($owner)->post(route('clans.store'), ['type' => 'clan', 'name' => $name, 'tag' => $tag, 'game_id' => $game->id, 'features' => ['news', 'events', 'chat'], 'join_mode' => 'open'])->assertRedirect();

        return Clan::query()->where('tag', strtoupper($tag))->sole();
    }

    public function test_probation_starts_on_accept_and_the_leader_decides(): void
    {
        Notification::fake();
        $slug = $this->family->slug;
        $this->family->forceFill(['settings' => ['newbies' => ['enabled' => true, 'xp' => 10, 'days' => 0, 'to_rank' => 2, 'probation_days' => 7]]])->save();
        $member = $this->mate(1, 'Tom_Hagen', FamilyMember::STATUS_PENDING);
        $url = "/f/{$slug}/members/{$member->id}";
        $this->actingAs($this->owner)->post("{$url}/accept")->assertRedirect();
        $this->assertEqualsWithDelta(7 * 86400, now()->diffInSeconds($member->fresh()->probation_until), 60);

        // Людина бачить свій термін, а лідер — у складі.
        $this->app->forgetInstance(FamilyGate::class);
        $this->actingAs($member->user)->get("/f/{$slug}")->assertInertia(fn ($page) => $page->where('probation.days_left', 7)->where('probation.due', false));

        // Рядовий вирішувати не може.
        $this->actingAs($member->user)->post("{$url}/probation", ['action' => 'pass'])->assertForbidden();

        // XP вистачає, але під час терміну авторангу немає.
        $this->travel(8)->days();
        $this->artisan('families:tick')->assertSuccessful();
        $this->assertSame(1, $member->fresh()->rank);
        Notification::assertSentToTimes($this->owner, FamilyActivity::class, 1);
        // Нагадування одне, хоч би скільки разів спрацював планувальник.
        $this->artisan('families:tick')->assertSuccessful();
        Notification::assertSentToTimes($this->owner, FamilyActivity::class, 1);

        // Продовжили від сьогодні, а не від дати в минулому.
        $this->actingAs($this->owner)->post("{$url}/probation", ['action' => 'extend'])->assertSessionHasErrors('days');
        $this->actingAs($this->owner)->post("{$url}/probation", ['action' => 'extend', 'days' => 3, 'reason' => 'мало звітів'])->assertSessionHasNoErrors();
        $this->assertEqualsWithDelta(3 * 86400, now()->diffInSeconds($member->fresh()->probation_until), 60);

        // Зараховано: термін знято й авторанг спрацював одразу.
        $this->actingAs($this->owner)->post("{$url}/probation", ['action' => 'pass'])->assertSessionHasNoErrors();
        $this->assertNull($member->fresh()->probation_until);
        $this->assertSame(2, $member->fresh()->rank);
        $this->actingAs($this->owner)->post("{$url}/probation", ['action' => 'pass'])->assertSessionHasErrors('member');

        // Інший не впорався — виключено із записом у журналі.
        $other = $this->mate(1, 'Luca_Brasi');
        $this->withToken($this->token($this->owner))->postJson("/api/v1/site/f/{$slug}/members/{$other->id}/probation", ['action' => 'start', 'days' => 5])->assertSuccessful();
        $this->withToken($this->token($this->owner))->postJson("/api/v1/site/f/{$slug}/members/{$other->id}/probation", ['action' => 'fail', 'reason' => 'не з’являвся'])->assertSuccessful();
        $this->assertSame(FamilyMember::STATUS_KICKED, $other->fresh()->status);
        foreach (['PROBATION_START', 'PROBATION_EXTEND', 'PROBATION_PASS', 'PROBATION_FAIL'] as $action) {
            $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => $action]);
        }
    }

    public function test_family_daily_tasks_reward_contributors_and_build_a_streak(): void
    {
        $slug = $this->family->slug;
        $people = [$this->mate(1, 'Tom_Hagen'), $this->mate(1, 'Luca_Brasi'), $this->mate(1, 'Peter_Clemenza')];
        $this->family->forceFill(['members_count' => 4])->save();
        $day = now('Europe/Kyiv')->toDateString();
        // Закріплюємо набір, щоб тест не залежав від дати.
        FamilyDailyTask::query()->insert([
            ['family_id' => $this->family->id, 'day' => $day, 'task' => 'online', 'target' => 1, 'completed_at' => null],
            ['family_id' => $this->family->id, 'day' => $day, 'task' => 'reports', 'target' => 3, 'completed_at' => null],
        ]);
        FamilyDailyTask::query()->insert(['family_id' => $this->family->id, 'day' => now('Europe/Kyiv')->subDay()->toDateString(), 'task' => 'online', 'target' => 1, 'completed_at' => now()->subDay()]);
        $this->owner->forceFill(['last_seen_at' => now()])->save();
        $report = fn (FamilyMember $m) => FamilyReport::query()->create(['family_id' => $this->family->id, 'type' => FamilyReport::TYPE_BIZWAR, 'submitter_id' => $m->id, 'beneficiary_id' => $m->id, 'event_date' => now()->toDateString(), 'data' => ['wins' => 1, 'losses' => 0], 'status' => FamilyReport::STATUS_PENDING, 'reward' => 0, 'points' => 0]);
        $report($people[0]);
        $report($people[1]);

        $this->actingAs($people[0]->user)->get("/f/{$slug}")->assertInertia(fn ($page) => $page
            ->where('daily.tasks.0.done', true)->where('daily.tasks.0.mine', null)
            ->where('daily.tasks.1.progress', 2)->where('daily.tasks.1.mine', 1)
            ->where('daily.done', false)->where('daily.streak', 1));
        $this->assertSame(0, QuestClaim::query()->count());

        $report($people[2]);
        $this->artisan('families:tick')->assertSuccessful();
        $this->artisan('families:tick')->assertSuccessful();
        $this->assertSame(3, QuestClaim::query()->where('quest', FamilyDaily::QUEST)->where('xp', FamilyDaily::XP)->count());
        $this->assertDatabaseMissing('quest_claims', ['user_id' => $this->owner->id]);
        $this->assertSame(1, $this->family->fresh()->hasMany(FamilyAuditLog::class)->where('action', 'DAILY_DONE')->count());
        $this->assertSame(2, app(FamilyDaily::class)->streak($this->family));
        $this->withToken($this->token($people[0]->user))->getJson("/api/v1/families/{$slug}")->assertOk()->assertJsonPath('overview.daily.streak', 2);

        // Лідер вимкнув — картки немає.
        $this->family->forceFill(['settings' => ['sections' => ['daily' => false]]])->save();
        $this->assertNull(app(FamilyDaily::class)->board($this->family));
    }

    public function test_daily_tasks_are_fixed_for_the_day(): void
    {
        $board = app(FamilyDaily::class)->board($this->family);
        $this->assertGreaterThanOrEqual(2, count($board['tasks']));
        $this->family->forceFill(['members_count' => 90])->save();
        $this->assertSame(array_column($board['tasks'], 'target', 'key'), array_column(app(FamilyDaily::class)->board($this->family->fresh())['tasks'], 'target', 'key'));
    }

    public function test_scrim_goes_from_proposal_to_a_confirmed_score(): void
    {
        Notification::fake();
        [$homeLeader, $awayLeader] = [User::factory()->create(), User::factory()->create()];
        $home = $this->clan('Natus', 'navi', $homeLeader);
        $away = $this->clan('Virtus', 'vp', $awayLeader);
        $rookie = User::factory()->create();
        ClanMember::query()->create(['clan_id' => $away->id, 'user_id' => $rookie->id, 'rank' => 1, 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $store = route('clans.matches.store', $home);
        $act = fn (Clan $clan, string $action) => route('clans.matches.act', [$clan, ClanMatch::query()->latest('id')->firstOrFail(), $action]);

        $this->actingAs($homeLeader)->post($store, ['tag' => 'nope', 'starts_at' => now()->addDay()->toIso8601String()])->assertSessionHasErrors('tag');
        $this->actingAs($homeLeader)->post($store, ['tag' => 'navi', 'starts_at' => now()->addDay()->toIso8601String()])->assertSessionHasErrors('tag');
        $this->actingAs($homeLeader)->post($store, ['tag' => 'vp', 'starts_at' => now()->subDay()->toIso8601String()])->assertSessionHasErrors('starts_at');
        $this->actingAs($rookie)->post(route('clans.matches.store', $away), ['tag' => 'navi', 'starts_at' => now()->addDay()->toIso8601String()])->assertForbidden();

        // Час із форми — київський.
        $local = now('Europe/Kyiv')->addDay()->setTime(20, 0);
        $this->actingAs($homeLeader)->post($store, ['tag' => 'vp', 'starts_at' => $local->format('Y-m-d\TH:i'), 'note' => 'bo3'])->assertSessionHasNoErrors();
        $match = ClanMatch::query()->sole();
        $this->assertTrue($match->starts_at->equalTo($local->copy()->utc()));
        Notification::assertSentTo($awayLeader, ClanScrimNotice::class);
        Notification::assertNotSentTo($rookie, ClanScrimNotice::class);

        // Сам собі згоду не дає; суперник пропонує інший час — тоді погоджується перший.
        $this->actingAs($homeLeader)->post($act($home, 'accept'))->assertForbidden();
        $this->actingAs($awayLeader)->post($act($away, 'reschedule'), ['starts_at' => $local->copy()->addHour()->format('Y-m-d\TH:i')])->assertSessionHasNoErrors();
        $this->actingAs($awayLeader)->post($act($away, 'accept'))->assertForbidden();
        $this->actingAs($homeLeader)->getJson('/me/now?only=scrims')->assertOk()->assertJsonPath('scrims.0.my_turn', true);
        $this->actingAs($homeLeader)->post($act($home, 'accept'))->assertSessionHasNoErrors();
        $this->actingAs($homeLeader)->post($act($home, 'accept'))->assertSessionHasErrors('match');

        // Рахунок — лише після початку.
        $this->actingAs($homeLeader)->post($act($home, 'report'), ['score_home' => 2, 'score_away' => 1])->assertSessionHasErrors('score_home');
        $this->travelTo($match->fresh()->starts_at->subMinutes(30));
        $this->artisan('clans:scrims')->assertSuccessful();
        Notification::assertSentTo($rookie, ClanScrimNotice::class);
        $this->travelTo($match->fresh()->starts_at->addHours(2));
        $this->actingAs($homeLeader)->post($act($home, 'report'), ['score_home' => 2, 'score_away' => 1])->assertSessionHasNoErrors();
        $this->actingAs($homeLeader)->post($act($home, 'confirm'))->assertForbidden();
        $this->actingAs($awayLeader)->post($act($away, 'dispute'))->assertSessionHasNoErrors();
        $this->assertNull($match->fresh()->score_home);
        $this->actingAs($awayLeader)->post($act($away, 'report'), ['score_home' => 1, 'score_away' => 2])->assertSessionHasNoErrors();
        $this->withToken($this->token($homeLeader))->postJson("/api/v1/site/clans/{$home->slug}/matches/{$match->id}/confirm")->assertSuccessful();
        $this->assertSame(ClanMatch::FINISHED, $match->fresh()->status);

        $this->actingAs($rookie)->get(route('clans.show', $away))->assertInertia(fn ($page) => $page->where('scrims.record.wins', 1)->where('scrims.items.0.score', [1, 2])->where('scrims.can_manage', false));
        $this->actingAs($rookie)->get(route('clans.show', $home))->assertInertia(fn ($page) => $page->where('scrims.record.losses', 1));
        $this->assertDatabaseHas('clan_logs', ['clan_id' => $home->id, 'action' => 'scrim']);
        // Чужий клан у цей скрім не втрутиться.
        $third = $this->clan('Fnatic', 'fnc', User::factory()->create());
        $this->actingAs($third->owner)->post($act($third, 'cancel'))->assertNotFound();
    }

    public function test_scrim_tick_confirms_silent_scores_and_drops_old_proposals(): void
    {
        $home = $this->clan('Natus', 'navi', User::factory()->create());
        $away = $this->clan('Virtus', 'vp', User::factory()->create());
        $make = fn (array $extra) => ClanMatch::query()->create(['clan_id' => $home->id, 'opponent_id' => $away->id, 'proposed_by_clan_id' => $home->id, 'starts_at' => now()->subDays(3), ...$extra]);
        $silent = $make(['status' => ClanMatch::REPORTED, 'score_home' => 3, 'score_away' => 0, 'reported_by_clan_id' => $home->id, 'reported_at' => now()->subDays(3)]);
        $fresh = $make(['status' => ClanMatch::REPORTED, 'score_home' => 3, 'score_away' => 0, 'reported_by_clan_id' => $home->id, 'reported_at' => now()]);
        $stale = $make(['status' => ClanMatch::PENDING]);
        $this->artisan('clans:scrims')->assertSuccessful();
        $this->assertSame([ClanMatch::FINISHED, ClanMatch::REPORTED, ClanMatch::CANCELLED], [$silent->fresh()->status, $fresh->fresh()->status, $stale->fresh()->status]);

        app(Plugins::class)->set('clan_scrims', false);
        $this->actingAs($home->owner)->get(route('clans.show', $home))->assertInertia(fn ($page) => $page->where('scrims', null));
        $this->actingAs($home->owner)->post(route('clans.matches.store', $home), ['tag' => 'vp', 'starts_at' => now()->addDay()->toIso8601String()])->assertNotFound();
    }

    public function test_hall_of_fame_keeps_months_and_hides_foreign_seasons(): void
    {
        FamilyReport::query()->create(['family_id' => $this->family->id, 'type' => FamilyReport::TYPE_BIZWAR, 'submitter_id' => $this->ownerMember()->id, 'beneficiary_id' => $this->ownerMember()->id, 'event_date' => now('Europe/Kyiv')->toDateString(), 'data' => ['wins' => 5, 'losses' => 0], 'reward' => 0, 'points' => 0, 'status' => FamilyReport::STATUS_APPROVED])->forceFill(['reviewed_at' => now()])->save();
        $this->assertSame(1, app(HallOfFame::class)->snapshot());
        $this->assertSame(1, app(HallOfFame::class)->snapshot());
        $this->assertSame(1, HallOfFameEntry::query()->count());
        app(FamilyRating::class)->endSeason($this->family->fresh(), $this->ownerMember());

        // Поточний місяць — «зараз», в архів він потрапляє наступного.
        $this->actingAs($this->owner)->get('/hall-of-fame')->assertOk()->assertInertia(fn ($page) => $page->component('hall-of-fame')
            ->where('families.current.0.id', $this->family->id)->has('families.months', 0)->where('mine.0.number', 1)->has('mine.0.top', 1));
        $this->travelTo(now('Europe/Kyiv')->startOfMonth()->addMonth()->addDays(2));
        $stranger = User::factory()->create();
        $this->withToken($this->token($stranger))->getJson('/api/v1/site/hall-of-fame')->assertOk()
            ->assertJsonPath('families.months.0.rows.0.family.id', $this->family->id)->assertJsonCount(0, 'mine')->assertJsonPath('families.current', []);

        // Сім’ю закрили — запис лишається, але без картки.
        $this->family->forceFill(['status' => Family::STATUS_SUSPENDED])->save();
        $this->withToken($this->token($stranger))->getJson('/api/v1/site/hall-of-fame')->assertJsonPath('families.months.0.rows.0.family', null)->assertJsonPath('families.months.0.rows.0.name', 'Corleone');
    }

    public function test_family_and_chat_share_a_playlist_until_the_member_leaves(): void
    {
        $mate = $this->mate(1, 'Tom_Hagen');
        $stranger = User::factory()->create();
        $playlist = $this->owner->playlists()->create(['title' => 'Нічний рейд', 'is_public' => false]);
        $track = Track::query()->create(['title' => 'Neon', 'artist' => 'Kyiv', 'genre' => 'Electronic', 'duration' => 180, 'path' => 'music/a.mp3', 'mime' => 'audio/mpeg', 'size' => 1000]);
        $show = route('playlists.show', $playlist);
        $this->actingAs($mate->user)->get($show)->assertNotFound();

        $this->actingAs($this->owner)->getJson(route('playlists.groups'))->assertOk()->assertJsonPath('groups.0.scope', 'family');
        $this->actingAs($mate->user)->post(route('playlists.groups.store', $playlist), ['scope' => 'family', 'id' => $this->family->id])->assertForbidden();
        $this->actingAs($this->owner)->post(route('playlists.groups.store', $playlist), ['scope' => 'clan', 'id' => 999])->assertForbidden();
        $this->actingAs($this->owner)->post(route('playlists.groups.store', $playlist), ['scope' => 'family', 'id' => $this->family->id])->assertSessionHasNoErrors();

        $this->actingAs($mate->user)->get($show)->assertOk()->assertInertia(fn ($page) => $page->where('can.manage', true)->where('can.own', false)->where('groups.0.name', 'Corleone'));
        $this->actingAs($mate->user)->postJson(route('playlists.attach', [$playlist, $track]))->assertOk()->assertJsonPath('added', true);
        $this->actingAs($mate->user)->getJson(route('music.playlists.mine'))->assertOk()->assertJsonPath('playlists.0.id', $playlist->id);
        $this->withToken($this->token($mate->user))->getJson("/api/v1/site/music/playlists/of/family/{$this->family->id}")->assertOk()->assertJsonPath('playlists.0.tracks_count', 1)->assertJsonPath('playlists.0.can_remove', false);
        $this->actingAs($stranger)->get($show)->assertNotFound();
        $this->actingAs($stranger)->getJson(route('playlists.of', ['family', $this->family->id]))->assertForbidden();

        // Перейменувати чи видалити може лише власник.
        $this->actingAs($mate->user)->delete(route('playlists.destroy', $playlist))->assertForbidden();
        $share = PlaylistShare::query()->sole();
        $this->actingAs($mate->user)->delete(route('playlists.groups.destroy', $share))->assertForbidden();

        // Вийшов із сім’ї — доступ зник сам.
        $mate->update(['status' => FamilyMember::STATUS_LEFT]);
        $this->actingAs($mate->user)->get($show)->assertNotFound();
        $this->actingAs($this->owner)->delete(route('playlists.groups.destroy', $share))->assertRedirect();
        $this->assertSame(0, PlaylistShare::query()->count());
    }

    private function ownerMember(): FamilyMember
    {
        return FamilyMember::query()->where('family_id', $this->family->id)->where('user_id', $this->owner->id)->firstOrFail();
    }
}
