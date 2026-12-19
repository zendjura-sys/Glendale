<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanLeagueEntry;
use App\Models\ClanLeagueMatch;
use App\Models\ClanLeagueSeason;
use App\Models\ClanMember;
use App\Models\ClanNews;
use App\Models\Game;
use App\Models\User;
use App\Services\Achievements;
use App\Services\Auth\ApiTokens;
use App\Services\Clans\ClanLeague;
use App\Services\Games\GameCatalog;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ClanLeagueTest extends TestCase
{
    use RefreshDatabase;

    private Game $game;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        app(GameCatalog::class)->seed();
        $this->game = Game::query()->where('slug', 'counter-strike-2')->sole();
    }

    public function test_elo_delta_uses_k32_and_expected_score(): void
    {
        $this->assertSame(16, ClanLeague::delta(1000, 1000, 1.0));
        $this->assertSame(-16, ClanLeague::delta(1000, 1000, 0.0));
        $this->assertSame(0, ClanLeague::delta(1000, 1000, 0.5));
        // Перемога слабшого над сильнішим дає більше очок.
        $this->assertSame(21, ClanLeague::delta(1000, 1120, 1.0));
    }

    public function test_full_season_challenge_report_confirm_dispute_resolve_and_finish(): void
    {
        $log = Log::spy();
        $staff = User::factory()->create(['role' => User::ROLE_MODERATOR]);
        $homeLeader = User::factory()->create();
        $awayLeader = User::factory()->create();
        $home = $this->clan('Natus Vincere', 'navi', $homeLeader);
        $away = $this->clan('Virtus Pro', 'vp', $awayLeader);
        $stranger = User::factory()->create();

        // Сезон створює лише персонал — і це пишеться в журнал.
        $this->actingAs($homeLeader)->post(route('clans.league.seasons.store'), $this->seasonData())->assertForbidden();
        $this->actingAs($staff)->post(route('clans.league.seasons.store'), $this->seasonData())->assertRedirect();
        $season = ClanLeagueSeason::query()->sole();
        $log->shouldHaveReceived('info')->withArgs(fn (string $msg, array $ctx = []) => $msg === 'admin: clan_league.season.create' && $ctx['by'] === $staff->id)->once();

        // Заявку подає лідер (офіцер); чужа людина — ні.
        $this->actingAs($stranger)->post(route('clans.league.join', $home))->assertForbidden();
        $this->actingAs($homeLeader)->post(route('clans.league.join', $home))->assertRedirect();
        $this->actingAs($awayLeader)->post(route('clans.league.join', $away))->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.join', $home))->assertInvalid(['season']);
        $this->assertSame(1000, ClanLeagueEntry::query()->where('clan_id', $home->id)->value('rating'));

        // Матч 1: виклик → прийняття → результат 3:1 → підтвердження суперником.
        $this->actingAs($homeLeader)->post(route('clans.league.challenge', $home), ['opponent_id' => $away->id, 'note' => 'bo3'])->assertRedirect();
        $match = ClanLeagueMatch::query()->sole();
        $this->assertDatabaseHas('notifications', ['notifiable_id' => $awayLeader->id]);
        $this->actingAs($homeLeader)->post(route('clans.league.challenge', $home), ['opponent_id' => $away->id])->assertInvalid(['opponent_id']);
        // «Зараз» у лобі: суперникові — виклик, який треба прийняти.
        $this->actingAs($awayLeader)->getJson(route('lobby.now'))->assertOk()
            ->assertJsonPath('league.0.id', $match->id)
            ->assertJsonPath('league.0.my_clan_id', $away->id)
            ->assertJsonPath('league.0.can_manage', true);
        $this->actingAs($homeLeader)->post(route('clans.league.matches.act', [$home, $match->id, 'accept']))->assertInvalid(['match']);
        $this->actingAs($awayLeader)->post(route('clans.league.matches.act', [$away, $match->id, 'accept']))->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.matches.report', [$home, $match->id]), ['home_score' => 3, 'away_score' => 1])->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.matches.act', [$home, $match->id, 'confirm']))->assertInvalid(['match']);
        $this->actingAs($awayLeader)->post(route('clans.league.matches.act', [$away, $match->id, 'confirm']))->assertRedirect();
        $this->assertSame(ClanLeagueMatch::CONFIRMED, $match->refresh()->status);
        $this->assertSame(1016, ClanLeagueEntry::query()->where('clan_id', $home->id)->value('rating'));
        $this->assertSame(984, ClanLeagueEntry::query()->where('clan_id', $away->id)->value('rating'));

        // Матч 2: суперник оскаржує результат, модератор зараховує нічию.
        $this->actingAs($awayLeader)->post(route('clans.league.challenge', $away), ['opponent_id' => $home->id])->assertRedirect();
        $second = ClanLeagueMatch::query()->latest('id')->firstOrFail();
        $this->actingAs($homeLeader)->post(route('clans.league.matches.act', [$home, $second->id, 'accept']))->assertRedirect();
        $this->actingAs($awayLeader)->post(route('clans.league.matches.report', [$away, $second->id]), ['home_score' => 2, 'away_score' => 0])->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.matches.act', [$home, $second->id, 'dispute']))->assertRedirect();
        $this->assertSame(ClanLeagueMatch::DISPUTED, $second->refresh()->status);
        $this->actingAs($awayLeader)->post(route('clans.league.matches.resolve', $second->id), ['home_score' => 1, 'away_score' => 1])->assertForbidden();
        $this->actingAs($staff)->post(route('clans.league.matches.resolve', $second->id), ['home_score' => 1, 'away_score' => 1])->assertRedirect();
        $this->assertSame(ClanLeagueMatch::RESOLVED, $second->refresh()->status);
        // Нічия: слабший (984) отримує 1 очко від сильнішого (1016).
        $this->assertSame(985, ClanLeagueEntry::query()->where('clan_id', $away->id)->value('rating'));
        $this->assertSame(1015, ClanLeagueEntry::query()->where('clan_id', $home->id)->value('rating'));
        $log->shouldHaveReceived('info')->withArgs(fn (string $msg) => $msg === 'admin: clan_league.match.resolve')->once();

        // Таблиця ліги й вкладка в клані.
        $this->actingAs($stranger)->get(route('clans.league'))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('clans/league')
            ->where('season.id', $season->id)
            ->where('table.0.clan.id', $home->id)
            ->where('table.0.rating', 1015)
            ->where('table.0.wins', 1)
            ->where('table.1.draws', 1)
            ->where('can_moderate', false)
            ->has('matches', 2));
        $this->actingAs($homeLeader)->get(route('clans.show', $home))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('league.entry.place', 1)
            ->where('league.can_manage', true)
            ->where('league.opponents.0.id', $away->id));

        // Підсумки: місця, новина в кожному клані, сповіщення учасникам, журнал.
        $this->actingAs($staff)->post(route('clans.league.seasons.finish', $season->id))->assertRedirect();
        $this->assertSame(ClanLeagueSeason::STATUS_FINISHED, $season->refresh()->status);
        $this->assertSame(1, ClanLeagueEntry::query()->where('clan_id', $home->id)->value('place'));
        $this->assertSame(2, ClanLeagueEntry::query()->where('clan_id', $away->id)->value('place'));
        $this->assertTrue(ClanNews::query()->where('clan_id', $away->id)->where('title', 'like', 'Підсумки сезону%')->exists());
        $this->assertDatabaseHas('notifications', ['notifiable_id' => $homeLeader->id, 'data->kind' => 'clan_league']);
        $log->shouldHaveReceived('info')->withArgs(fn (string $msg) => $msg === 'admin: clan_league.season.finish')->once();
        $this->actingAs($staff)->post(route('clans.league.seasons.finish', $season->id))->assertInvalid(['season']);
        $this->actingAs($homeLeader)->post(route('clans.league.challenge', $home), ['opponent_id' => $away->id])->assertNotFound();
    }

    public function test_season_for_another_game_rejects_clan_and_matches_wait_for_season_dates(): void
    {
        $staff = User::factory()->create(['role' => User::ROLE_MODERATOR]);
        $leader = User::factory()->create();
        $home = $this->clan('Astralis', 'ast', $leader);
        $away = $this->clan('Fnatic', 'fnc');
        $other = Game::query()->where('id', '!=', $this->game->id)->firstOrFail();

        $this->actingAs($staff)->post(route('clans.league.seasons.store'), [...$this->seasonData(), 'game_id' => $other->id])->assertRedirect();
        $this->actingAs($leader)->post(route('clans.league.join', $home))->assertInvalid(['season']);

        ClanLeagueSeason::query()->update(['game_id' => null, 'starts_at' => now()->addWeek(), 'ends_at' => now()->addWeeks(3)]);
        $this->actingAs($leader)->post(route('clans.league.join', $home))->assertRedirect();
        ClanLeagueEntry::query()->create(['season_id' => ClanLeagueSeason::query()->value('id'), 'clan_id' => $away->id]);
        $this->actingAs($leader)->post(route('clans.league.challenge', $home), ['opponent_id' => $away->id])->assertInvalid(['season']);
    }

    public function test_fans_predict_league_matches_for_xp_and_season_table(): void
    {
        $staff = User::factory()->create(['role' => User::ROLE_MODERATOR]);
        $homeLeader = User::factory()->create();
        $awayLeader = User::factory()->create();
        $home = $this->clan('Natus Vincere', 'navi', $homeLeader);
        $away = $this->clan('Virtus Pro', 'vp', $awayLeader);
        [$fan, $doubter] = User::factory()->count(2)->create()->all();
        $this->actingAs($staff)->post(route('clans.league.seasons.store'), $this->seasonData())->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.join', $home))->assertRedirect();
        $this->actingAs($awayLeader)->post(route('clans.league.join', $away))->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.challenge', $home), ['opponent_id' => $away->id])->assertRedirect();
        $match = ClanLeagueMatch::query()->sole();
        $xpBefore = app(Achievements::class)->for($fan)['xp'];
        // Лобі пропонує уболівальнику прогноз; гравцям матчу — ні.
        $this->actingAs($fan)->getJson(route('lobby.now'))->assertOk()->assertJsonPath('predict.id', $match->id);
        $this->actingAs($homeLeader)->getJson(route('lobby.now'))->assertOk()->assertJsonPath('predict', null);

        // Свій клан — без прогнозу; чужий клан не з матчу — помилка; уболівальники — так, і можна передумати.
        $this->actingAs($homeLeader)->post(route('clans.league.matches.predict', $match->id), ['clan_id' => $home->id])->assertInvalid(['clan_id']);
        $this->actingAs($fan)->post(route('clans.league.matches.predict', $match->id), ['clan_id' => 999999])->assertInvalid(['clan_id']);
        $this->actingAs($fan)->post(route('clans.league.matches.predict', $match->id), ['clan_id' => $away->id])->assertRedirect();
        $this->actingAs($fan)->post(route('clans.league.matches.predict', $match->id), ['clan_id' => $home->id])->assertRedirect();
        $this->actingAs($doubter)->post(route('clans.league.matches.predict', $match->id), ['clan_id' => $away->id])->assertRedirect();
        $this->actingAs($fan)->get(route('clans.league'))->assertInertia(fn (Assert $page) => $page
            ->where("predictions.matches.{$match->id}.home", 1)->where("predictions.matches.{$match->id}.away", 1)
            ->where("predictions.matches.{$match->id}.mine", $home->id));

        // Матч зіграно 2:0 — прогнози закрито, влучний дає XP і місце в таблиці.
        $this->actingAs($awayLeader)->post(route('clans.league.matches.act', [$away, $match->id, 'accept']))->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.matches.report', [$home, $match->id]), ['home_score' => 2, 'away_score' => 0])->assertRedirect();
        $this->actingAs($fan)->post(route('clans.league.matches.predict', $match->id), ['clan_id' => $away->id])->assertInvalid(['clan_id']);
        $this->actingAs($awayLeader)->post(route('clans.league.matches.act', [$away, $match->id, 'confirm']))->assertRedirect();
        Cache::flush();
        $this->assertSame($xpBefore + 10, app(Achievements::class)->for($fan)['xp']);
        $this->actingAs($fan)->get(route('clans.league'))->assertInertia(fn (Assert $page) => $page
            ->has('predictions.leaders', 1)->where('predictions.leaders.0.user.id', $fan->id)->where('predictions.leaders.0.points', 10));
        // Застосунок і ПК — через міст: та сама сторінка й той самий маршрут прогнозу.
        $token = app(ApiTokens::class)->issue($doubter, 'android');
        $this->withToken($token)->getJson('/api/v1/site/clans/league')->assertOk()->assertJsonPath('predictions.points', 10);
        $this->withToken($token)->postJson("/api/v1/site/clans/league/matches/{$match->id}/predict", ['clan_id' => $home->id])->assertStatus(422);
    }

    public function test_leader_picks_lineup_and_players_confirm(): void
    {
        $staff = User::factory()->create(['role' => User::ROLE_MODERATOR]);
        $homeLeader = User::factory()->create();
        $awayLeader = User::factory()->create();
        $home = $this->clan('Natus Vincere', 'navi', $homeLeader);
        $away = $this->clan('Virtus Pro', 'vp', $awayLeader);
        [$s1mple, $electronic, $sub, $outsider] = User::factory()->count(4)->create()->all();
        foreach ([$s1mple, $electronic, $sub] as $u) {
            ClanMember::query()->create(['clan_id' => $home->id, 'user_id' => $u->id, 'rank' => 1, 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()]);
        }
        $this->actingAs($staff)->post(route('clans.league.seasons.store'), $this->seasonData())->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.join', $home))->assertRedirect();
        $this->actingAs($awayLeader)->post(route('clans.league.join', $away))->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.challenge', $home), ['opponent_id' => $away->id])->assertRedirect();
        $match = ClanLeagueMatch::query()->sole();
        $url = route('clans.league.matches.lineup', [$home, $match->id]);

        // Склад обирає лідер; рядовий — ні; чужих у склад не взяти.
        $this->actingAs($s1mple)->post($url, ['main' => [$s1mple->id]])->assertForbidden();
        $this->actingAs($homeLeader)->post($url, ['main' => [$s1mple->id, $outsider->id]])->assertInvalid(['main']);
        $this->actingAs($homeLeader)->post($url, ['main' => [$homeLeader->id, $s1mple->id, $electronic->id], 'subs' => [$sub->id]])->assertRedirect();
        $this->assertDatabaseHas('notifications', ['notifiable_id' => $s1mple->id]);
        $this->actingAs($s1mple)->getJson(route('lobby.now'))->assertOk()->assertJsonPath('league.0.lineup_status', 'invited');

        // Гравці відповідають; хто не в складі — помилка.
        $respond = route('clans.league.matches.respond', [$home, $match->id]);
        $this->actingAs($s1mple)->post($respond, ['going' => true])->assertRedirect();
        $this->actingAs($electronic)->post($respond, ['going' => false, 'note' => 'Вільний після 21:00'])->assertRedirect();
        $this->actingAs($outsider)->post($respond, ['going' => true])->assertInvalid(['lineup']);

        // Лідер перекроїв склад: відповідь тих, хто лишився, зберігається; виключеного прибрано.
        $this->actingAs($homeLeader)->post($url, ['main' => [$homeLeader->id, $s1mple->id, $sub->id], 'subs' => []])->assertRedirect();
        $this->assertDatabaseHas('clan_league_lineups', ['match_id' => $match->id, 'user_id' => $s1mple->id, 'status' => 'confirmed']);
        $this->assertDatabaseMissing('clan_league_lineups', ['match_id' => $match->id, 'user_id' => $electronic->id]);
        $this->actingAs($homeLeader)->get(route('clans.show', $home))->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('league.matches.0.lineup.main', 3)->where('league.matches.0.lineup.confirmed', 1)->has('league.members', 4));

        // Після результату склад заморожено.
        $this->actingAs($awayLeader)->post(route('clans.league.matches.act', [$away, $match->id, 'accept']))->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.matches.report', [$home, $match->id]), ['home_score' => 1, 'away_score' => 0])->assertRedirect();
        $this->actingAs($sub)->post($respond, ['going' => true])->assertInvalid(['lineup']);
    }

    public function test_league_is_hidden_when_plugin_is_off(): void
    {
        $leader = User::factory()->create();
        $clan = $this->clan('Liquid', 'tl', $leader);
        app(SiteSettings::class)->put(['plugins' => ['clan_league' => false]]);
        $this->assertFalse(app(Plugins::class)->on('clan_league'));

        $this->actingAs($leader)->get(route('clans.league'))->assertNotFound();
        $this->actingAs($leader)->post(route('clans.league.join', $clan))->assertNotFound();
        $this->actingAs($leader)->get(route('clans.show', $clan))->assertOk()->assertInertia(fn (Assert $page) => $page->where('league', null));
    }

    /**
     * @return array<string, string>
     */
    public function test_faceit_room_confirms_league_match_without_opponent(): void
    {
        config(['services.faceit.key' => 'test-key']);
        $staff = User::factory()->create(['role' => User::ROLE_MODERATOR]);
        $homeLeader = User::factory()->create(['steam_id' => '76561198000000011']);
        $awayLeader = User::factory()->create(['steam_id' => '76561198000000022']);
        $home = $this->clan('Natus Vincere', 'navi', $homeLeader);
        $away = $this->clan('Virtus Pro', 'vp', $awayLeader);
        $this->actingAs($staff)->post(route('clans.league.seasons.store'), $this->seasonData())->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.join', $home))->assertRedirect();
        $this->actingAs($awayLeader)->post(route('clans.league.join', $away))->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.challenge', $home), ['opponent_id' => $away->id])->assertRedirect();
        $match = ClanLeagueMatch::query()->sole();
        $room = '1-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
        Http::fake(['open.faceit.com/*' => Http::response([
            'status' => 'FINISHED',
            'results' => ['winner' => 'faction2', 'score' => ['faction1' => 1, 'faction2' => 2]],
            'teams' => [
                'faction1' => ['faction_id' => 'x', 'name' => 'team_vp', 'roster' => [['game_player_id' => '76561198000000022']]],
                'faction2' => ['faction_id' => 'y', 'name' => 'team_navi', 'roster' => [['game_player_id' => '76561198000000011']]],
            ],
        ])]);

        // До прийняття виклику — ні; після — результат з Faceit зараховано одразу.
        $this->actingAs($homeLeader)->post(route('clans.league.matches.faceit', [$home, $match->id]), ['url' => $room])->assertInvalid(['match']);
        $this->actingAs($awayLeader)->post(route('clans.league.matches.act', [$away, $match->id, 'accept']))->assertRedirect();
        $this->actingAs(User::factory()->create())->post(route('clans.league.matches.faceit', [$home, $match->id]), ['url' => $room])->assertForbidden();
        $token = app(ApiTokens::class)->issue($homeLeader, 'android');
        $this->withToken($token)->postJson("/api/v1/site/clans/{$home->slug}/league/matches/{$match->id}/faceit", ['url' => "https://www.faceit.com/en/cs2/room/{$room}"])->assertSuccessful();

        $match->refresh();
        $this->assertSame(ClanLeagueMatch::CONFIRMED, $match->status);
        $this->assertSame([2, 1], [$match->home_score, $match->away_score]);
        $this->assertSame($room, $match->faceit_match_id);
        $this->assertGreaterThan(1000, ClanLeagueEntry::query()->where('clan_id', $home->id)->value('rating'));
        $this->assertDatabaseHas('notifications', ['notifiable_id' => $awayLeader->id]);
    }

    public function test_team_stats_compare_maps_and_roles_with_coach_report(): void
    {
        config(['services.faceit.key' => 'test-key']);
        $leader = User::factory()->create(['steam_id' => '76561198000000101']);
        $player = User::factory()->create(['steam_id' => '76561198000000102']);
        $outsider = User::factory()->create();
        $clan = $this->clan('Natus Vincere', 'navi', $leader);
        $member = ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $player->id, 'rank' => 1, 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $stat = fn (string $map, string $result, string $kd) => ['stats' => ['Match Id' => uniqid(), 'Result' => $result, 'Map' => $map, 'Score' => '13 / 9', 'Kills' => '20', 'Deaths' => '15', 'Assists' => '4', 'K/D Ratio' => $kd, 'Created At' => now()->toIso8601String()]];
        Http::fake([
            'open.faceit.com/data/v4/players?*' => fn ($request) => Http::response(['player_id' => 'p'.$request['game_player_id'], 'nickname' => 'nick'.substr((string) $request['game_player_id'], -3), 'games' => ['cs2' => ['skill_level' => 8, 'faceit_elo' => 1900]]]),
            'open.faceit.com/data/v4/players/*/stats/cs2' => Http::response(['lifetime' => ['Matches' => '300', 'Win Rate %' => '54', 'Average K/D Ratio' => '1.1']]),
            'open.faceit.com/data/v4/players/*/games/cs2/stats*' => Http::response(['items' => [$stat('de_mirage', '1', '1.5'), $stat('de_mirage', '0', '0.9'), $stat('de_inferno', '1', '1.2')]]),
        ]);

        $this->actingAs($outsider)->getJson(route('clans.team-stats', $clan))->assertForbidden();
        $this->actingAs($player)->postJson(route('clans.team-stats.role', [$clan, $member->id]), ['role' => 'awp'])->assertOk();
        $leaderMember = ClanMember::query()->where('clan_id', $clan->id)->where('user_id', $leader->id)->sole();
        $this->actingAs($player)->postJson(route('clans.team-stats.role', [$clan, $leaderMember->id]), ['role' => 'igl'])->assertForbidden();
        $this->actingAs($leader)->postJson(route('clans.team-stats.role', [$clan, $leaderMember->id]), ['role' => 'carry'])->assertInvalid(['role']);
        $this->actingAs($leader)->postJson(route('clans.team-stats.role', [$clan, $leaderMember->id]), ['role' => 'igl'])->assertOk();

        $data = $this->actingAs($player)->getJson(route('clans.team-stats', $clan))->assertOk()
            ->assertJsonPath('game', 'cs2')->assertJsonPath('team.linked', 2)->assertJsonPath('team.games', 6)
            ->assertJsonPath('maps.0.name', 'de_mirage')->assertJsonPath('maps.0.games', 4)->assertJsonPath('maps.0.win_rate', 50)
            ->assertJsonCount(2, 'by_role')->json();
        $this->actingAs($player)->get(route('clans.show', $clan))->assertInertia(fn (Assert $page) => $page->where('team_stats', true));

        // Звіт і CSV — лише за підписаним посиланням (його відкриває й застосунок).
        $this->get(route('clans.team-stats.report', $clan))->assertForbidden();
        $this->get($data['report_url'])->assertOk()->assertSee('Natus Vincere')->assertSee('de_mirage')->assertSee('AWP')->assertSee('Зберегти PDF');
        $csv = $this->get($data['csv_url'])->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8')->getContent();
        $this->assertStringContainsString('de_inferno', (string) $csv);

        $token = app(ApiTokens::class)->issue($leader, 'android');
        $this->withToken($token)->getJson("/api/v1/site/clans/{$clan->slug}/team-stats")->assertOk()->assertJsonPath('can_manage', true);
    }

    public function test_fans_follow_team_get_schedule_reminder_result_and_discuss(): void
    {
        $staff = User::factory()->create(['role' => User::ROLE_MODERATOR]);
        $homeLeader = User::factory()->create();
        $awayLeader = User::factory()->create();
        $fan = User::factory()->create();
        $home = $this->clan('Natus Vincere', 'navi', $homeLeader);
        $away = $this->clan('Virtus Pro', 'vp', $awayLeader);
        $this->actingAs($staff)->post(route('clans.league.seasons.store'), $this->seasonData())->assertRedirect();
        $this->actingAs($homeLeader)->post(route('clans.league.join', $home))->assertRedirect();
        $this->actingAs($awayLeader)->post(route('clans.league.join', $away))->assertRedirect();

        // Стежити — і бачити це на сторінці клану.
        $this->actingAs($fan)->post(route('clans.follow', $home))->assertRedirect();
        $this->actingAs($fan)->get(route('clans.show', $home))->assertInertia(fn (Assert $page) => $page->where('follow.on', true)->where('follow.count', 1));
        $this->actingAs($fan)->get(route('clans.following'))->assertInertia(fn (Assert $page) => $page->component('clans/following')->has('clans', 1)->has('upcoming', 0));

        $this->actingAs($homeLeader)->post(route('clans.league.challenge', $home), ['opponent_id' => $away->id, 'scheduled_at' => now()->addMinutes(40)->toDateTimeString()])->assertRedirect();
        $match = ClanLeagueMatch::query()->sole();
        // Обговорення відкривається, коли виклик прийнято.
        $this->actingAs($fan)->postJson(route('clans.league.matches.comment', $match->id), ['body' => 'Наві виграють'])->assertInvalid(['body']);
        $this->actingAs($awayLeader)->post(route('clans.league.matches.act', [$away, $match->id, 'accept']))->assertRedirect();
        $this->assertSame(1, $fan->notifications()->count());
        $this->actingAs($fan)->get(route('clans.following'))->assertInertia(fn (Assert $page) => $page->has('upcoming', 1));

        // Нагадування за годину до гри — один раз.
        $this->artisan('clans:follow-reminders')->assertSuccessful();
        $this->artisan('clans:follow-reminders')->assertSuccessful();
        $this->assertSame(2, $fan->notifications()->count());
        $this->assertNotNull($match->fresh()->reminded_at);
        $this->actingAs($fan)->getJson(route('lobby.now'))->assertOk()->assertJsonPath('clan_follow.0.id', $match->id);

        $this->actingAs($fan)->postJson(route('clans.league.matches.comment', $match->id), ['body' => 'Наві виграють'])->assertOk()->assertJsonPath('comments.0.body', 'Наві виграють');
        $token = app(ApiTokens::class)->issue($awayLeader, 'android');
        $this->withToken($token)->getJson("/api/v1/site/clans/league/matches/{$match->id}/comments")->assertOk()->assertJsonCount(1, 'comments');

        // Результат зараховано — підписник дізнається.
        $this->actingAs($homeLeader)->post(route('clans.league.matches.report', [$home, $match->id]), ['home_score' => 2, 'away_score' => 0])->assertRedirect();
        $this->actingAs($awayLeader)->post(route('clans.league.matches.act', [$away, $match->id, 'confirm']))->assertRedirect();
        $this->assertSame(3, $fan->notifications()->count());
        $this->actingAs($fan)->get(route('clans.following'))->assertInertia(fn (Assert $page) => $page->has('results', 1)->where('results.0.comments', 1));

        // Відписатися.
        $this->actingAs($fan)->post(route('clans.follow', $home))->assertRedirect();
        $this->actingAs($fan)->get(route('clans.show', $home))->assertInertia(fn (Assert $page) => $page->where('follow.on', false));
    }

    public function test_guild_raid_slots_bench_dkp_and_loot(): void
    {
        $officer = User::factory()->create();
        $tank = User::factory()->create();
        $tank2 = User::factory()->create();
        $healer = User::factory()->create();
        $this->actingAs($officer)->post(route('clans.store'), [
            'type' => 'guild', 'name' => 'Срібна Варта', 'tag' => 'sv', 'game_id' => $this->game->id,
            'features' => ['events'], 'join_mode' => 'request',
        ])->assertRedirect();
        $guild = Clan::query()->where('tag', 'SV')->firstOrFail();
        foreach ([$tank, $tank2, $healer] as $u) {
            ClanMember::query()->create(['clan_id' => $guild->id, 'user_id' => $u->id, 'rank' => 1, 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()]);
        }

        // Рядовий не призначає рейд; офіцер — так, учасники отримують сповіщення.
        $raid = ['title' => 'Цитадель', 'starts_at' => now()->addMinutes(50)->toIso8601String(), 'tanks' => 1, 'healers' => 1, 'dps' => 0, 'dkp' => 15];
        $this->actingAs($tank)->postJson(route('clans.raids.store', $guild), $raid)->assertForbidden();
        $id = $this->actingAs($officer)->postJson(route('clans.raids.store', $guild), $raid)->assertCreated()->json('id');
        $this->assertSame(1, $tank->notifications()->count());

        // Один слот танка: другий — у запас; вихід першого піднімає запасного.
        $this->actingAs($tank)->postJson(route('clans.raids.signup', [$guild, $id]), ['role' => 'tank'])->assertJsonPath('slot', 'main');
        $this->actingAs($tank2)->postJson(route('clans.raids.signup', [$guild, $id]), ['role' => 'tank'])->assertJsonPath('slot', 'bench');
        $this->actingAs($healer)->postJson(route('clans.raids.signup', [$guild, $id]), ['role' => 'heal'])->assertJsonPath('slot', 'main');
        $this->actingAs($tank)->postJson(route('clans.raids.leave', [$guild, $id]))->assertOk();
        $this->actingAs($tank2)->getJson(route('clans.raids', $guild))->assertOk()->assertJsonPath('raids.0.mine.slot', 'main')->assertJsonPath('raids.0.roles.tank.taken', 1);
        $this->actingAs($tank)->postJson(route('clans.raids.signup', [$guild, $id]), ['role' => 'tank'])->assertJsonPath('slot', 'bench');

        // Нагадування за годину — один раз, лише основі; лобі показує рейд.
        $this->artisan('guilds:raid-reminders')->assertSuccessful();
        $this->artisan('guilds:raid-reminders')->assertSuccessful();
        // Новий рейд + «звільнився слот» + нагадування.
        $this->assertSame(3, $tank2->notifications()->count());
        $this->actingAs($healer)->getJson(route('lobby.now'))->assertOk()->assertJsonPath('guild_raids.0.id', $id);

        // Завершити: DKP присутнім; здобич списує DKP, але не в мінус.
        $this->actingAs($officer)->postJson(route('clans.raids.complete', [$guild, $id]), ['attended' => [$tank2->id, $healer->id]])->assertJsonPath('awarded', 2);
        $this->actingAs($officer)->postJson(route('clans.raids.loot', [$guild, $id]), ['user_id' => $healer->id, 'item' => 'Посох світла', 'cost' => 20])->assertInvalid(['raid']);
        $this->actingAs($officer)->postJson(route('clans.raids.loot', [$guild, $id]), ['user_id' => $healer->id, 'item' => 'Посох світла', 'cost' => 12])->assertOk();
        $token = app(ApiTokens::class)->issue($healer, 'android');
        $this->withToken($token)->getJson("/api/v1/site/clans/{$guild->slug}/raids")->assertOk()
            ->assertJsonPath('my_dkp', 3)->assertJsonPath('log.0.item', 'Посох світла')->assertJsonPath('raids.0.status', 'done');

        // У звичайного клану рейдів немає.
        $clan = $this->clan('Без рейдів', 'br', $officer);
        $this->actingAs($officer)->getJson(route('clans.raids', $clan))->assertNotFound();
    }

    private function seasonData(): array
    {
        return ['title' => 'Осінній сезон', 'starts_at' => now()->subHour()->toDateTimeString(), 'ends_at' => now()->addMonth()->toDateTimeString()];
    }

    private function clan(string $name, string $tag, ?User $owner = null): Clan
    {
        $owner ??= User::factory()->create();
        $this->actingAs($owner)->post(route('clans.store'), [
            'type' => 'clan',
            'name' => $name,
            'tag' => $tag,
            'game_id' => $this->game->id,
            'features' => ['news', 'events'],
            'join_mode' => 'request',
        ])->assertRedirect();

        return Clan::query()->where('tag', strtoupper($tag))->firstOrFail();
    }
}
