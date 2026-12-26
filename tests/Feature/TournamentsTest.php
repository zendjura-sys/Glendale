<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\GtaServer;
use App\Models\Tournament;
use App\Models\TournamentEntry;
use App\Models\TournamentMatch;
use App\Models\TournamentSubmission;
use App\Models\User;
use App\Notifications\TournamentNotice;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use App\Services\Games\FaceitResults;
use App\Services\Servers\Tournaments;
use App\Services\Servers\TournamentSpectator;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class TournamentsTest extends TestCase
{
    use RefreshDatabase;

    public function test_faceit_room_reports_the_result_by_itself(): void
    {
        $room = '1-0f4a1b2c-3d4e-4f50-8a6b-7c8d9e0f1a2b';
        $this->assertSame($room, FaceitResults::parseId("https://www.faceit.com/uk/cs2/room/{$room}/scoreboard"));
        $this->assertNull(FaceitResults::parseId('https://example.com/room/42'));

        config(['services.faceit.key' => 'test-key']);
        [$tournament, $owner] = $this->formatTournament('single', 2);
        $match = TournamentMatch::query()->where('tournament_id', $tournament->id)->sole();
        $a = TournamentEntry::query()->findOrFail($match->a_entry_id);
        $b = TournamentEntry::query()->findOrFail($match->b_entry_id);
        $a->user->forceFill(['steam_id' => '76561198000000001'])->save();
        $b->user->forceFill(['steam_id' => '76561198000000002'])->save();

        // Гравець A — у faction2, B — у faction1: сторони впізнаються за Steam, не за порядком.
        $status = 'ONGOING';
        Http::fake(function ($request) use (&$status, $room) {
            if (str_ends_with($request->url(), "/matches/{$room}/stats")) {
                return Http::response(['rounds' => [['teams' => [
                    ['team_id' => 'f1', 'team_stats' => ['Final Score' => '16']],
                    ['team_id' => 'f2', 'team_stats' => ['Final Score' => '12']],
                ]]]]);
            }

            return Http::response([
                'status' => $status,
                'results' => $status === 'FINISHED' ? ['winner' => 'faction1', 'score' => ['faction1' => 1, 'faction2' => 0]] : null,
                'teams' => [
                    'faction1' => ['faction_id' => 'f1', 'name' => 'team_b', 'roster' => [['game_player_id' => '76561198000000002']]],
                    'faction2' => ['faction_id' => 'f2', 'name' => 'team_a', 'roster' => [['game_player_id' => '76561198000000001']]],
                ],
            ]);
        });

        $url = "/tournaments/{$tournament->id}/matches/{$match->id}/faceit";
        $this->actingAs($a->user)->post($url, ['url' => $room])->assertForbidden();
        $this->actingAs($owner)->post($url, ['url' => 'не посилання'])->assertInvalid(['faceit']);
        $this->actingAs($owner)->post($url, ['url' => "https://www.faceit.com/uk/cs2/room/{$room}"])->assertRedirect();
        $this->assertSame($room, $match->fresh()->faceit_match_id);
        $this->assertFalse($match->fresh()->done);
        $this->actingAs($owner)->get("/tournaments/{$tournament->id}")->assertInertia(fn (AssertableInertia $page) => $page
            ->where('faceit', true)->where('rounds.0.0.faceit', true));

        // Гра завершилась — фонова перевірка зараховує рахунок з погляду сторін сітки (A:B = 12:16).
        $status = 'FINISHED';
        Cache::forget("faceit.match.{$room}");
        $this->artisan('faceit:results')->assertSuccessful();
        $match->refresh();
        $this->assertTrue($match->done);
        $this->assertSame($b->id, $match->winner_entry_id);
        $this->assertSame('12:16', $match->score);
        $this->assertSame(Tournament::FINISHED, $tournament->fresh()->status);
    }

    private function server(?User $owner = null): GtaServer
    {
        $server = GtaServer::query()->create([
            'slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $server->forceFill(['owner_id' => $owner?->id])->save();

        return $server;
    }

    private function bracket(GtaServer $server, User $owner, int $size = 8): Tournament
    {
        $this->actingAs($owner)->post("/servers/{$server->slug}/tournaments", [
            'title' => 'Кубок Quant', 'kind' => 'bracket', 'size' => $size, 'starts_at' => now()->addDay()->toIso8601String(),
        ])->assertRedirect();

        return Tournament::query()->latest('id')->firstOrFail();
    }

    public function test_only_server_owner_or_staff_hosts_tournaments(): void
    {
        $owner = User::factory()->create();
        $server = $this->server($owner);
        $this->actingAs(User::factory()->create())->post("/servers/{$server->slug}/tournaments", [
            'title' => 'Чужий', 'kind' => 'bracket', 'size' => 8, 'starts_at' => now()->addDay()->toIso8601String(),
        ])->assertForbidden();

        $tournament = $this->bracket($server, $owner);
        $this->assertSame($owner->id, $tournament->user_id);
        $this->actingAs($owner)->get("/servers/{$server->slug}")->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->where('tournaments.can_host', true)->where('tournaments.list.0.title', 'Кубок Quant'));
    }

    public function test_bracket_with_byes_runs_to_a_winner(): void
    {
        Notification::fake();
        $owner = User::factory()->create();
        $tournament = $this->bracket($this->server($owner), $owner);
        $players = User::factory()->count(5)->create();
        foreach ($players as $player) {
            $this->actingAs($player)->post("/tournaments/{$tournament->id}/join")->assertRedirect();
        }
        $this->actingAs($players[0])->post("/tournaments/{$tournament->id}/join")->assertStatus(422);
        $this->actingAs($players[0])->post("/tournaments/{$tournament->id}/start")->assertForbidden();
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/start")->assertRedirect();
        Notification::assertSentTo($players[0], TournamentNotice::class);

        // 5 учасників → сітка на 8: 3 раунди, троє проходять перший раунд без суперника.
        $this->assertSame(7, TournamentMatch::query()->where('tournament_id', $tournament->id)->count());
        $this->assertSame(3, TournamentMatch::query()->where('tournament_id', $tournament->id)->where('round', 1)->whereNotNull('winner_entry_id')->count());

        while ($match = TournamentMatch::query()->where('tournament_id', $tournament->id)->whereNull('winner_entry_id')
            ->whereNotNull('a_entry_id')->whereNotNull('b_entry_id')->orderBy('round')->first()) {
            $this->actingAs($owner)->post("/tournaments/{$tournament->id}/matches/{$match->id}", ['winner_id' => $match->a_entry_id, 'score' => '2:1'])->assertRedirect();
        }

        $this->assertSame(Tournament::FINISHED, $tournament->fresh()->status);
        $this->actingAs($players[1])->get("/tournaments/{$tournament->id}")->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->component('tournaments/show')->has('rounds', 3)->whereNot('winner', null));

        // Публічна сторінка без реєстрації й віджет для чужого сайту.
        auth()->logout();
        $this->get("/t/{$tournament->id}")->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->component('tournaments/show')->where('guest', true)->has('rounds', 3)->where('me.entry_id', null)->where('me.can_manage', false));
        $embed = $this->get("/t/{$tournament->id}/embed")->assertOk()->assertHeader('Content-Security-Policy', 'frame-ancestors *');
        $embed->assertSee('Кубок Quant')->assertSee('Фінал')->assertSee('Переможець');
        $this->actingAs($players[1])->get("/t/{$tournament->id}")->assertRedirect("/tournaments/{$tournament->id}");
        $tournament->server->forceFill(['status' => GtaServer::STATUS_PENDING])->save();
        auth()->logout();
        $this->get("/t/{$tournament->id}")->assertNotFound();
        $this->get("/t/{$tournament->id}/embed")->assertNotFound();
        $tournament->server->forceFill(['status' => GtaServer::STATUS_PUBLISHED])->save();

        // Результат зіграного раунду не змінити, коли наступний уже зіграно.
        $first = TournamentMatch::query()->where('tournament_id', $tournament->id)->where('round', 1)->whereNotNull('b_entry_id')->whereNotNull('a_entry_id')->firstOrFail();
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/matches/{$first->id}", ['winner_id' => $first->b_entry_id])->assertStatus(422);
    }

    /** Зіграти всі доступні матчі (перемагає перший учасник), поки турнір не завершиться. */
    private function playOut(Tournament $tournament, User $owner, int $limit = 200): int
    {
        $played = 0;
        while ($played < $limit && ($match = TournamentMatch::query()->where('tournament_id', $tournament->id)->where('done', false)
            ->whereNotNull('a_entry_id')->whereNotNull('b_entry_id')->orderBy('id')->first())) {
            $this->actingAs($owner)->post("/tournaments/{$tournament->id}/matches/{$match->id}", ['winner_id' => $match->a_entry_id])->assertRedirect();
            $played++;
        }

        return $played;
    }

    private function formatTournament(string $format, int $players): array
    {
        Notification::fake();
        $owner = User::factory()->create();
        $server = $this->server($owner);
        $this->actingAs($owner)->post("/servers/{$server->slug}/tournaments", [
            'title' => 'Кубок '.$format, 'kind' => 'bracket', 'format' => $format, 'size' => 16, 'starts_at' => now()->addDay()->toIso8601String(),
        ])->assertRedirect();
        $tournament = Tournament::query()->latest('id')->firstOrFail();
        $this->assertSame($format, $tournament->format);
        foreach (User::factory()->count($players)->create() as $player) {
            $this->actingAs($player)->post("/tournaments/{$tournament->id}/join")->assertRedirect();
        }
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/start")->assertRedirect();

        return [$tournament, $owner];
    }

    public function test_double_elimination_gives_everyone_a_second_chance(): void
    {
        [$tournament, $owner] = $this->formatTournament(Tournament::DOUBLE, 6);
        $q = fn (string $stage) => TournamentMatch::query()->where('tournament_id', $tournament->id)->where('stage', $stage);
        // 6 → сітка на 8: верхня 7 матчів, нижня 2·(3−1)=4 раунди (2+2+1+1), гранд-фінал.
        $this->assertSame(7, $q('upper')->count());
        $this->assertSame(6, $q('lower')->count());
        $this->assertSame(1, $q('final')->count());

        // Двоє з вільним проходом не мають переможених — нижній матч закривається сам.
        $this->playOut($tournament, $owner);
        $tournament->refresh();
        $this->assertSame(Tournament::FINISHED, $tournament->status);
        $final = $q('final')->firstOrFail();
        $this->assertNotNull($final->a_entry_id);
        $this->assertNotNull($final->b_entry_id);
        // Кожен, крім чемпіона, програв рівно двічі або вилетів з нижньої сітки.
        $losses = [];
        foreach (TournamentMatch::query()->where('tournament_id', $tournament->id)->get() as $m) {
            if ($m->loserId() !== null) {
                $losses[$m->loserId()] = ($losses[$m->loserId()] ?? 0) + 1;
            }
        }
        $this->assertCount(5, $losses);
        $this->actingAs($owner)->get("/tournaments/{$tournament->id}")->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->where('tournament.format', 'double')->has('rounds', 3)->has('lower', 4)->whereNot('final', null)->where('winner.id', $final->winner_entry_id));
        auth()->logout();
        $this->get("/t/{$tournament->id}/embed")->assertOk()->assertSee('Нижня сітка')->assertSee('Гранд-фінал');
    }

    public function test_no_shows_disputes_and_replays_do_not_break_the_bracket(): void
    {
        [$tournament, $owner] = $this->formatTournament(Tournament::SINGLE, 4);
        $tournament->forceFill(['prize' => 'Авто'])->save();
        $url = "/tournaments/{$tournament->id}";
        $upper = fn (int $round) => TournamentMatch::query()->where('tournament_id', $tournament->id)->where('round', $round)->orderBy('slot')->get();
        [$one, $two] = $upper(1)->all();
        $user = fn (?int $entry) => TournamentEntry::query()->findOrFail($entry)->user;

        // Неявка: технічна перемога; учасник не може зробити це сам.
        $this->actingAs($user($one->a_entry_id))->post("{$url}/matches/{$one->id}/no-show", ['absent' => 'b'])->assertForbidden();
        $this->actingAs($owner)->post("{$url}/matches/{$one->id}/no-show", ['absent' => 'a'])->assertRedirect();
        $this->assertSame($one->b_entry_id, $upper(2)[0]->a_entry_id);

        // Суперечка: лише від учасника матчу, причину чужі не бачать.
        $this->actingAs($user($two->a_entry_id))->post("{$url}/matches/{$one->id}/dispute", ['reason' => 'Мене там не було'])->assertForbidden();
        $this->actingAs($user($one->a_entry_id))->post("{$url}/matches/{$one->id}/dispute", ['reason' => 'Я був, сервер впав'])->assertRedirect();
        Notification::assertSentTo($owner, TournamentNotice::class);
        $this->actingAs($owner)->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('rounds.0.0.dispute.reason', 'Я був, сервер впав')->where('rounds.0.0.absent', 'a'));
        $this->actingAs($user($two->a_entry_id))->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('rounds.0.0.dispute.reason', null));

        // Перегравання: місце у фіналі звільняється, матч знову чекає результату.
        $this->actingAs($owner)->post("{$url}/matches/{$one->id}/replay")->assertRedirect();
        $this->assertFalse($one->fresh()->done);
        $this->assertNull($one->fresh()->disputed_at);
        $this->assertNull($upper(2)[0]->a_entry_id);

        // Ніхто не прийшов: суперник з іншого півфіналу перемагає без фіналу.
        $this->actingAs($owner)->post("{$url}/matches/{$two->id}", ['winner_id' => $two->a_entry_id])->assertRedirect();
        $this->actingAs($owner)->post("{$url}/matches/{$one->id}/no-show", ['absent' => 'both'])->assertRedirect();
        $this->assertSame(Tournament::FINISHED, $tournament->fresh()->status);
        $this->assertSame($two->a_entry_id, $upper(2)[0]->winner_entry_id);

        // Помилилися — фінал був закритий сам, тож півфінал можна переграти й тепер.
        $this->actingAs($owner)->post("{$url}/matches/{$one->id}/replay")->assertRedirect();
        $this->assertSame(Tournament::RUNNING, $tournament->fresh()->status);
        $this->assertFalse($upper(2)[0]->done);
        $this->actingAs($owner)->post("{$url}/prize")->assertStatus(422);
        $this->playOut($tournament, $owner);
        $final = $upper(2)[0];
        $this->assertTrue($final->played());
        $this->actingAs($owner)->post("{$url}/matches/{$one->id}/replay")->assertStatus(422);

        // Приз: позначка й звістка переможцю.
        $this->actingAs($owner)->post("{$url}/prize")->assertRedirect();
        $this->assertNotNull($tournament->fresh()->prize_given_at);
        Notification::assertSentTo($user($final->winner_entry_id), TournamentNotice::class, fn (TournamentNotice $n) => str_contains($n->text, 'Приз: Авто'));
    }

    public function test_check_in_keeps_absent_players_out_and_a_deleted_player_does_not_stop_the_game(): void
    {
        Notification::fake();
        $owner = User::factory()->create();
        $server = $this->server($owner);
        $this->actingAs($owner)->post("/servers/{$server->slug}/tournaments", ['title' => 'Кубок', 'kind' => 'bracket', 'format' => 'swiss', 'size' => 8, 'starts_at' => now()->addHours(5)->toIso8601String()])->assertRedirect();
        $tournament = Tournament::query()->sole();
        $url = "/tournaments/{$tournament->id}";
        $players = User::factory()->count(5)->create();
        foreach ($players as $player) {
            $this->actingAs($player)->post("{$url}/join")->assertRedirect();
        }
        $this->actingAs($players[0])->post("{$url}/check-in")->assertStatus(422);
        $this->travel(260)->minutes();
        $this->artisan('tournaments:tick');
        $this->artisan('tournaments:tick');
        Notification::assertSentToTimes($players[0], TournamentNotice::class, 1);
        foreach ($players->take(4) as $player) {
            $this->actingAs($player)->post("{$url}/check-in")->assertRedirect();
        }
        $this->actingAs($owner)->post("{$url}/start", ['confirmed_only' => true])->assertRedirect();
        $this->assertSame(4, $tournament->entries()->count());
        $this->assertFalse($tournament->entries()->where('user_id', $players[4]->id)->exists());

        $first = TournamentMatch::query()->where('tournament_id', $tournament->id)->orderBy('id')->firstOrFail();
        TournamentEntry::query()->findOrFail($first->a_entry_id)->user->delete();
        $this->artisan('tournaments:tick');
        $this->assertTrue($first->fresh()->done);
        $this->assertSame($first->b_entry_id, $first->fresh()->winner_entry_id);
        $this->playOut($tournament, $owner);
        $this->assertSame(Tournament::FINISHED, $tournament->fresh()->status);
    }

    public function test_swiss_pairs_by_score_without_rematches(): void
    {
        [$tournament, $owner] = $this->formatTournament(Tournament::SWISS, 7);
        $q = fn () => TournamentMatch::query()->where('tournament_id', $tournament->id)->where('stage', 'swiss');
        // 7 учасників: 3 пари й вільний прохід у першому раунді.
        $this->assertSame(4, $q()->where('round', 1)->count());
        $this->assertSame(1, $q()->where('round', 1)->whereNull('b_entry_id')->where('done', true)->count());

        $this->playOut($tournament, $owner);
        $this->assertSame(Tournament::FINISHED, $tournament->fresh()->status);
        $this->assertSame(3, (int) $q()->max('round'));
        $pairs = $q()->whereNotNull('b_entry_id')->get()->map(fn (TournamentMatch $m) => min($m->a_entry_id, $m->b_entry_id).'-'.max($m->a_entry_id, $m->b_entry_id));
        $this->assertSame($pairs->count(), $pairs->unique()->count());
        // Вільний прохід — щоразу інший учасник.
        $byes = $q()->whereNull('b_entry_id')->pluck('a_entry_id');
        $this->assertSame($byes->count(), $byes->unique()->count());
        $this->actingAs($owner)->get("/tournaments/{$tournament->id}")->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->has('rounds', 3)->has('standings', 7)->where('standings.0.wins', 3)->where('tournament.swiss_rounds', 3)->whereNot('winner', null));
    }

    public function test_group_stage_feeds_playoff(): void
    {
        [$tournament, $owner] = $this->formatTournament(Tournament::GROUPS, 8);
        $q = fn (string $stage) => TournamentMatch::query()->where('tournament_id', $tournament->id)->where('stage', $stage);
        // Дві групи по 4: по 6 матчів кожен з кожним.
        $this->assertSame(12, $q('group')->count());
        $this->assertSame(0, $q('upper')->count());

        $groups = $q('group')->get();
        $this->playOut($tournament, $owner, 12);
        // Плей-оф з’являється, коли групи зіграно: 4 учасники — півфінали й фінал.
        $this->assertSame(3, $q('upper')->count());
        $semis = $q('upper')->where('round', 1)->get();
        foreach ($semis as $semi) {
            $groupOf = fn (int $id) => $groups->first(fn (TournamentMatch $m) => in_array($id, [$m->a_entry_id, $m->b_entry_id], true))?->group_no;
            $this->assertNotSame($groupOf($semi->a_entry_id), $groupOf($semi->b_entry_id));
        }
        // Плей-оф почався — результат групи вже не змінити.
        $this->playOut($tournament, $owner, 1);
        $group = $groups->first();
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/matches/{$group->id}", ['winner_id' => $group->b_entry_id])->assertStatus(422);

        $this->playOut($tournament, $owner);
        $this->assertSame(Tournament::FINISHED, $tournament->fresh()->status);
        $this->actingAs($owner)->get("/tournaments/{$tournament->id}")->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->has('groups', 2)->has('groups.0.table', 4)->where('groups.0.table.0.wins', 3)->has('rounds', 2)->whereNot('winner', null));
    }

    public function test_double_elimination_needs_four_entrants(): void
    {
        $owner = User::factory()->create();
        $server = $this->server($owner);
        $this->actingAs($owner)->post("/servers/{$server->slug}/tournaments", [
            'title' => 'Малий', 'kind' => 'bracket', 'format' => 'double', 'size' => 4, 'starts_at' => now()->addDay()->toIso8601String(),
        ])->assertRedirect();
        $tournament = Tournament::query()->latest('id')->firstOrFail();
        foreach (User::factory()->count(3)->create() as $player) {
            $this->actingAs($player)->post("/tournaments/{$tournament->id}/join");
        }
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/start")->assertStatus(422);
    }

    public function test_spectator_mode_live_score_moments_player_page_and_mvp(): void
    {
        Notification::fake();
        Http::fake(['www.youtube.com/*' => Http::response(['title' => 'Ейс у фіналі'])]);
        $owner = User::factory()->create();
        $commentator = User::factory()->create(['username' => 'caster']);
        $tournament = $this->bracket($this->server($owner), $owner, 4);
        $players = User::factory()->count(4)->create();
        foreach ($players as $player) {
            $this->actingAs($player)->post("/tournaments/{$tournament->id}/join")->assertRedirect();
        }
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/start")->assertRedirect();
        $fan = User::factory()->create();

        // Ефір: коментатор за ніком і трансляція Twitch; чужий — без прав.
        $this->actingAs($fan)->post("/tournaments/{$tournament->id}/broadcast", ['commentator' => 'caster'])->assertForbidden();
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/broadcast", ['commentator' => '@nobody'])->assertInvalid(['commentator']);
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/broadcast", ['stream_url' => 'https://example.com/live'])->assertInvalid(['stream_url']);
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/broadcast", ['commentator' => '@caster', 'stream_url' => 'https://twitch.tv/gamecon_ua'])->assertRedirect();

        // Матч наживо з рахунком — глядачі бачать, гравці бачать у «Зараз» лобі.
        $match = TournamentMatch::query()->where('tournament_id', $tournament->id)->where('round', 1)->orderBy('slot')->firstOrFail();
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/matches/{$match->id}/live", ['live' => true, 'score' => '1:0'])->assertRedirect();
        $this->actingAs($fan)->get("/tournaments/{$tournament->id}")->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->where('spectator', true)->where('broadcast.commentator.id', $commentator->id)
            ->where('broadcast.player', fn ($url) => str_contains((string) $url, 'channel=gamecon_ua'))
            ->where('rounds.0.0.live', true)->where('rounds.0.0.live_score', '1:0'));
        $player = TournamentEntry::query()->findOrFail($match->a_entry_id)->user;
        $this->actingAs($player)->getJson(route('lobby.now'))->assertOk()->assertJsonPath('tournament_live.0.score', '1:0');

        // Момент глядача — у стрічці турніру й у загальних «Моментах».
        $this->actingAs($fan)->post("/tournaments/{$tournament->id}/moments", ['url' => 'https://example.com/clip'])->assertStatus(422);
        $this->actingAs($fan)->post("/tournaments/{$tournament->id}/moments", ['url' => 'https://youtu.be/dQw4w9WgXcQ'])->assertRedirect();
        $this->assertDatabaseHas('moments', ['tournament_id' => $tournament->id, 'title' => 'Ейс у фіналі', 'user_id' => $fan->id]);

        // Результат знімає «наживо».
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/matches/{$match->id}", ['winner_id' => $match->a_entry_id, 'score' => '2:0'])->assertRedirect();
        $this->assertNull($match->fresh()->live_at);
        // MVP — лише після фіналу.
        $this->actingAs($fan)->post("/tournaments/{$tournament->id}/mvp", ['entry_id' => $match->a_entry_id])->assertStatus(422);
        $this->playOut($tournament, $owner);
        $tournament->refresh();
        $this->assertSame(Tournament::FINISHED, $tournament->status);
        $this->assertNotNull($tournament->finished_at);

        $this->actingAs($fan)->post("/tournaments/{$tournament->id}/mvp", ['entry_id' => $match->a_entry_id])->assertRedirect();
        $this->actingAs($player)->post("/tournaments/{$tournament->id}/mvp", ['entry_id' => $match->a_entry_id])->assertStatus(422);
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/mvp", ['entry_id' => $match->a_entry_id])->assertRedirect();
        $this->actingAs($fan)->get("/tournaments/{$tournament->id}/players/{$match->a_entry_id}")->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->component('tournaments/player')->where('stats.wins', fn ($w) => $w >= 1)->where('mvp.votes', 2)->where('mvp.mine', true)->where('mvp.open', true));
        $this->withToken(app(ApiTokens::class)->issue($fan, 'android'))->getJson("/api/v1/site/tournaments/{$tournament->id}/players/{$match->a_entry_id}")->assertOk();

        // Через тиждень голосування закрито, звання MVP і досягнення — переможцю голосування.
        $this->travel(TournamentSpectator::MVP_DAYS + 1)->days();
        $this->actingAs($fan)->post("/tournaments/{$tournament->id}/mvp", ['entry_id' => $match->a_entry_id])->assertStatus(422);
        $this->actingAs($fan)->get("/tournaments/{$tournament->id}")->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->where('mvp.open', false)->where('mvp.mvp_id', $match->a_entry_id));
        $this->assertSame(1, app(TournamentSpectator::class)->mvpWins($player));
    }

    public function test_match_predictions_score_points(): void
    {
        Notification::fake();
        $owner = User::factory()->create();
        $tournament = $this->bracket($this->server($owner), $owner, 4);
        $players = User::factory()->count(4)->create();
        foreach ($players as $player) {
            $this->actingAs($player)->post("/tournaments/{$tournament->id}/join")->assertRedirect();
        }
        [$fan, $doubter] = User::factory()->count(2)->create();
        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/start")->assertRedirect();
        $match = TournamentMatch::query()->where('tournament_id', $tournament->id)->where('round', 1)->orderBy('slot')->firstOrFail();
        $url = "/tournaments/{$tournament->id}/matches/{$match->id}/predict";

        $this->actingAs($fan)->postJson($url, ['entry_id' => 999999])->assertStatus(422);
        $this->actingAs($fan)->postJson($url, ['entry_id' => $match->a_entry_id])->assertOk()->assertJsonPath('prediction.a', 1)->assertJsonPath('prediction.mine', $match->a_entry_id);
        $this->actingAs($doubter)->postJson($url, ['entry_id' => $match->b_entry_id])->assertOk()->assertJsonPath('prediction.b', 1);
        // Гравець матчу на себе не прогнозує.
        $self = $match->a_entry_id ? TournamentEntry::query()->findOrFail($match->a_entry_id)->user : null;
        $this->actingAs($self)->postJson($url, ['entry_id' => $match->a_entry_id])->assertStatus(422);

        $this->actingAs($owner)->post("/tournaments/{$tournament->id}/matches/{$match->id}", ['winner_id' => $match->a_entry_id])->assertRedirect();
        // Після результату прогноз не змінити.
        $this->actingAs($doubter)->postJson($url, ['entry_id' => $match->a_entry_id])->assertStatus(422);

        $this->actingAs($doubter)->get("/tournaments/{$tournament->id}")->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('predictors.0.user.id', $fan->id)->where('predictors.0.points', 10)->count('predictors', 1)
                ->where('rounds.0.0.prediction.mine', $match->b_entry_id));
        $this->withToken(app(ApiTokens::class)->issue($fan, 'android'))
            ->postJson("/api/v1/site{$url}", ['entry_id' => $match->a_entry_id])->assertStatus(422);
    }

    public function test_family_entry_is_for_family_leaders_of_this_server(): void
    {
        $owner = User::factory()->create();
        $server = $this->server($owner);
        $leader = User::factory()->create();
        $family = app(FamilyService::class)->create($leader, ['server_id' => $server->id, 'name' => 'Scaletta Family', 'tag' => 'SCL', 'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001']);
        $family->update(['status' => Family::STATUS_VERIFIED]);

        $this->actingAs($owner)->post("/servers/{$server->slug}/tournaments", [
            'title' => 'Кубок сімей', 'kind' => 'bracket', 'entry' => 'family', 'size' => 4, 'starts_at' => now()->addDay()->toIso8601String(),
        ]);
        $tournament = Tournament::query()->latest('id')->firstOrFail();

        $this->actingAs(User::factory()->create())->post("/tournaments/{$tournament->id}/join", ['family_id' => $family->id])->assertStatus(422);
        $this->actingAs($leader)->get("/tournaments/{$tournament->id}")
            ->assertInertia(fn (AssertableInertia $page) => $page->where('me.families.0.id', $family->id));
        $this->actingAs($leader)->post("/tournaments/{$tournament->id}/join", ['family_id' => $family->id])->assertRedirect();
        $this->assertDatabaseHas('tournament_entries', ['tournament_id' => $tournament->id, 'family_id' => $family->id]);
    }

    public function test_challenge_scores_need_approval_and_close_on_schedule(): void
    {
        Storage::fake('public');
        Notification::fake();
        $owner = User::factory()->create();
        $server = $this->server($owner);
        $this->actingAs($owner)->post("/servers/{$server->slug}/tournaments", [
            'title' => 'Найшвидше коло', 'kind' => 'challenge', 'metric' => 'Час, с', 'lower_is_better' => true,
            'starts_at' => now()->toIso8601String(), 'ends_at' => now()->addDays(3)->toIso8601String(),
        ])->assertRedirect();
        $tournament = Tournament::query()->latest('id')->firstOrFail();
        $this->assertSame(1, app(Tournaments::class)->tick());

        [$a, $b] = User::factory()->count(2)->create();
        $this->actingAs($a)->post("/tournaments/{$tournament->id}/submissions", ['value' => 72.5, 'proof' => UploadedFile::fake()->image('lap.png')])->assertRedirect();
        $this->actingAs($b)->post("/tournaments/{$tournament->id}/submissions", ['value' => 65])->assertRedirect();
        $this->actingAs($a)->post("/tournaments/{$tournament->id}/submissions", ['value' => 61])->assertRedirect();

        // До перевірки таблиця порожня.
        $this->assertSame([], app(Tournaments::class)->leaderboard($tournament));
        $this->actingAs($a)->post("/tournaments/{$tournament->id}/submissions/".TournamentSubmission::query()->value('id'), ['approve' => true])->assertForbidden();

        foreach (TournamentSubmission::query()->get() as $submission) {
            $this->actingAs($owner)->post("/tournaments/{$tournament->id}/submissions/{$submission->id}", ['approve' => (float) $submission->value !== 61.0])->assertRedirect();
        }
        Notification::assertSentTo($a, TournamentNotice::class);

        $board = app(Tournaments::class)->leaderboard($tournament);
        $this->assertSame([65.0, 72.5], array_column($board, 'value'));
        $this->assertSame($b->name, $board[0]['entry']['name']);

        $this->travel(4)->days();
        app(Tournaments::class)->tick();
        $this->assertSame(Tournament::FINISHED, $tournament->fresh()->status);
        $this->actingAs($a)->post("/tournaments/{$tournament->id}/submissions", ['value' => 50])->assertStatus(422);
    }

    public function test_disabled_plugin_hides_tournaments(): void
    {
        $owner = User::factory()->create();
        $tournament = $this->bracket($this->server($owner), $owner);
        app(Plugins::class)->set('server_tournaments', false);
        $this->actingAs($owner)->get("/tournaments/{$tournament->id}")->assertNotFound();
        $this->actingAs($owner)->get('/servers/quant-rp')->assertInertia(fn (AssertableInertia $page) => $page->where('tournaments', null));
    }
}
