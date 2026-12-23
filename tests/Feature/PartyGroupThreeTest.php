<?php

namespace Tests\Feature;

use App\Models\FriendChallenge;
use App\Models\Friendship;
use App\Models\Game;
use App\Models\GameNight;
use App\Models\PartyMember;
use App\Models\PartyPost;
use App\Models\PartyTraining;
use App\Models\Post;
use App\Models\TeammateProfile;
use App\Models\User;
use App\Notifications\PartyInvite;
use App\Notifications\PartyNotice;
use App\Services\Party\Reputation;
use App\Services\Party\Teammates;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Група 3 «Паті й гра з друзями». */
class PartyGroupThreeTest extends TestCase
{
    use RefreshDatabase;

    private function friends(User $a, User $b): void
    {
        Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
    }

    private function game(string $slug = 'cs2', string $name = 'CS2'): Game
    {
        return Game::query()->create(['slug' => $slug, 'name' => $name, 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
    }

    private function party(User $host, array $members = [], array $extra = []): PartyPost
    {
        $party = PartyPost::query()->create(['user_id' => $host->id, 'title' => 'Вечір', 'slots' => 5, 'expires_at' => now()->addHours(3), ...$extra]);
        foreach ($members as $m) {
            PartyMember::query()->create(['party_post_id' => $party->id, 'user_id' => $m->id]);
        }

        return $party;
    }

    public function test_play_now_matches_two_people_into_party_with_voice(): void
    {
        Notification::fake();
        $this->game();
        $a = User::factory()->create();
        $b = User::factory()->create();

        $this->actingAs($a)->postJson('/party/play-now', ['game' => 'cs2', 'size' => 1])->assertOk()
            ->assertJsonPath('searching', true)->assertJsonPath('party', null);
        $res = $this->actingAs($b)->postJson('/party/play-now', ['game' => 'cs2', 'size' => 1])->assertOk()
            ->assertJsonPath('searching', false);
        $partyId = $res->json('party.id');
        $this->assertNotNull($partyId);
        $this->assertNotNull($res->json('party.voice_room.id'));
        $party = PartyPost::query()->findOrFail($partyId);
        $this->assertSame($a->id, $party->user_id);
        $this->assertTrue($party->hasMember($b));
        Notification::assertSentTo($a, PartyNotice::class, fn (PartyNotice $n) => $n->kind === 'party_quick');
        $this->actingAs($a)->getJson('/party/play-now')->assertJsonPath('party.id', $partyId);
        $this->actingAs($a)->deleteJson('/party/play-now')->assertOk()->assertJsonPath('searching', false);
    }

    public function test_free_time_overlap_suggests_best_hour(): void
    {
        $me = User::factory()->create();
        $f1 = User::factory()->create();
        $f2 = User::factory()->create();
        $this->friends($me, $f1);
        $this->friends($me, $f2);
        $this->actingAs($f1)->putJson('/party/hours', ['slots' => [[4, 21], [5, 20]]])->assertOk();
        $this->actingAs($f2)->putJson('/party/hours', ['slots' => [[4, 21]]])->assertOk();

        $this->actingAs($me)->putJson('/party/hours', ['slots' => [[4, 21], [5, 20], [0, 9]]])->assertOk()
            ->assertJsonPath('best.0.day', 4)->assertJsonPath('best.0.hour', 21)->assertJsonPath('best.0.count', 2)
            ->assertJsonPath('best.0.day_label', 'Пт');
    }

    public function test_training_streak_counts_only_when_everyone_came(): void
    {
        $this->travelTo(now()->startOfWeek()->addDay()->setTime(12, 0)); // вівторок
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $this->friends($me, $friend);
        $this->actingAs($me)->postJson('/party/trainings', ['title' => 'Аім', 'weekday' => 1, 'time' => '20:00', 'friends' => [$friend->id]])
            ->assertOk()->assertJsonPath('trainings.0.today', true)->assertJsonCount(2, 'trainings.0.members');
        $training = PartyTraining::query()->firstOrFail();

        $this->actingAs($me)->postJson("/party/trainings/{$training->id}/checkin")->assertOk();
        $this->actingAs($friend)->postJson("/party/trainings/{$training->id}/checkin")->assertOk()->assertJsonPath('trainings.0.checked', true);
        $this->travel(7)->days();
        // Минулого тижня були всі — серія 1; сьогодні лише я.
        $this->actingAs($me)->postJson("/party/trainings/{$training->id}/checkin")->assertOk()->assertJsonPath('trainings.0.streak', 1);
        $this->travel(1)->days();
        $this->actingAs($friend)->postJson("/party/trainings/{$training->id}/checkin")->assertStatus(422);
        $res = $this->actingAs($friend)->getJson('/party/hub')->assertOk()->assertJsonPath('trainings.0.streak', 0);
        $missed = collect($res->json('trainings.0.members'))->firstWhere('id', $friend->id);
        $this->assertFalse($missed['came']);
    }

    public function test_tactic_board_live_drawing_and_save(): void
    {
        $host = User::factory()->create();
        $mate = User::factory()->create();
        $stranger = User::factory()->create();
        $party = $this->party($host, [$mate]);

        $board = $this->actingAs($host)->postJson('/party/boards', ['map' => 'mirage', 'party' => $party->id])->assertOk()->json();
        $this->actingAs($mate)->postJson('/party/boards', ['map' => 'mirage', 'party' => $party->id])->assertOk()->assertJsonPath('id', $board['id']);
        $this->actingAs($mate)->postJson("/party/boards/{$board['id']}/strokes", ['tool' => 'arrow', 'color' => '#6b8afd', 'points' => [[0.1, 0.2], [0.5, 0.6]]])
            ->assertOk()->assertJsonPath('version', 1)->assertJsonPath('strokes.0.tool', 'arrow');
        $this->actingAs($host)->getJson("/party/boards/{$board['id']}?v=1")->assertOk()->assertJsonPath('same', true);
        $this->actingAs($host)->getJson("/party/boards/{$board['id']}?v=0")->assertOk()->assertJsonCount(1, 'strokes');
        $this->actingAs($stranger)->postJson("/party/boards/{$board['id']}/strokes", ['tool' => 'dot', 'color' => '#ffffff', 'points' => [[0.1, 0.1]]])->assertForbidden();
        $this->actingAs($host)->postJson("/party/boards/{$board['id']}/save", ['title' => 'Вихід Б'])->assertOk()->assertJsonPath('saved', true);
        $this->actingAs($host)->getJson('/party/hub')->assertJsonPath('boards.0.title', 'Вихід Б');
        $this->actingAs($host)->getJson("/party/{$party->id}/extras")->assertOk()->assertJsonPath('board.id', $board['id']);
    }

    public function test_invite_card_png_and_party_pass(): void
    {
        $this->game();
        $host = User::factory()->create();
        $guest = User::factory()->create();
        $party = $this->party($host, [], ['game_id' => Game::query()->value('id'), 'starts_at' => now()->addHour()]);

        $this->get("/party/{$party->id}/card.png")->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->actingAs($host)->getJson("/party/{$party->id}/extras")->assertJsonPath('invite_card.text', fn (string $t) => str_starts_with($t, 'Кличу в CS2'));
        $url = $this->actingAs($host)->postJson("/party/{$party->id}/pass")->assertOk()->json('url');
        $code = basename((string) $url);
        $this->actingAs($guest)->get('/pp/'.$code)->assertRedirect('/party/'.$party->id.'?pass=1');
        $this->assertTrue($party->fresh()->hasMember($guest));
        $this->actingAs($guest)->postJson("/party/{$party->id}/pass")->assertOk()->assertJsonPath('url', $url);
    }

    public function test_friends_playing_and_call_into_party(): void
    {
        Notification::fake();
        $game = $this->game('dota', 'Dota 2');
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $this->friends($me, $friend);
        $friend->forceFill(['playing_kind' => 'game', 'playing_ref_id' => $game->id, 'playing_label' => 'Dota 2', 'playing_until' => now()->addHour()])->save();

        $this->actingAs($me)->getJson('/party/hub')->assertOk()->assertJsonPath('friends_playing.0.game.slug', 'dota')->assertJsonPath('friends_playing.0.now', 1);
        $href = $this->actingAs($me)->postJson('/party/friends-playing/dota')->assertOk()->json('href');
        Notification::assertSentTo($friend, PartyInvite::class);
        $this->assertStringStartsWith('/party/', $href);
    }

    public function test_challenge_manual_scores_and_winner_posted(): void
    {
        Notification::fake();
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $this->friends($me, $friend);
        $this->actingAs($me)->postJson('/party/challenges', ['title' => 'Більше перемог', 'days' => 1, 'source' => 'manual', 'friends' => [$friend->id]])->assertOk();
        $c = FriendChallenge::query()->firstOrFail();
        $this->actingAs($me)->postJson("/party/challenges/{$c->id}/score", ['delta' => 1])->assertOk();
        $this->actingAs($me)->postJson("/party/challenges/{$c->id}/score", ['delta' => 1])->assertOk()->assertJsonPath('challenges.0.table.0.score', 2);
        $this->actingAs($friend)->postJson("/party/challenges/{$c->id}/score", ['delta' => 1])->assertOk();

        $this->travel(2)->days();
        $this->artisan('party:tick')->assertSuccessful();
        $c->refresh();
        $this->assertSame($me->id, $c->winner_id);
        $this->assertStringContainsString('Переможець — '.$me->name, (string) Post::query()->findOrFail($c->post_id)->body);
    }

    public function test_nearby_is_opt_in_and_shows_district_only(): void
    {
        $me = User::factory()->create();
        $other = User::factory()->create();
        $far = User::factory()->create();
        $this->actingAs($me)->getJson('/party/hub')->assertJsonPath('nearby.mine', null)->assertJsonCount(0, 'nearby.people');
        $this->actingAs($other)->putJson('/party/nearby', ['city' => 'Львів', 'district' => 'Сихів'])->assertOk();
        $this->actingAs($far)->putJson('/party/nearby', ['city' => 'Київ'])->assertOk();
        $this->actingAs($me)->putJson('/party/nearby', ['city' => 'львів', 'district' => 'Сихів'])->assertOk()
            ->assertJsonCount(1, 'people')->assertJsonPath('people.0.id', $other->id)->assertJsonPath('people.0.district', 'Сихів');
        $this->actingAs($other)->deleteJson('/party/nearby')->assertOk();
        $this->actingAs($me)->getJson('/party/hub')->assertJsonCount(0, 'nearby.people');
    }

    public function test_game_accounts_on_profile_and_friend_finder(): void
    {
        $me = User::factory()->create();
        $other = User::factory()->create(['discord_username' => 'NightOwl']);
        $xbox = User::factory()->create();
        $this->actingAs($xbox)->putJson('/settings/game-accounts', ['platform' => 'xbox', 'value' => 'Shadow Fox'])->assertOk();
        $this->actingAs($me)->putJson('/settings/game-accounts', ['platform' => 'genshin', 'value' => '700123456'])->assertOk()
            ->assertJsonPath('accounts.0.name', 'Genshin Impact')->assertJsonPath('accounts.0.mobile', true);

        $this->actingAs($other)->getJson('/u/'.$me->username.'/player-card')->assertOk()->assertJsonPath('accounts.0.value', '700123456');
        $this->actingAs($me)->postJson('/party/finder', ['platform' => 'xbox', 'handles' => "shadowfox\nnobody"])->assertOk()
            ->assertJsonPath('found.0.id', $xbox->id)->assertJsonPath('missing.0', 'nobody')->assertJsonPath('invite_url', fn (string $u) => str_contains($u, '/r/'));
        $this->actingAs($me)->postJson('/party/finder', ['platform' => 'discord', 'handles' => 'nightowl'])->assertOk()->assertJsonPath('found.0.id', $other->id);
        $this->actingAs($me)->deleteJson('/settings/game-accounts/genshin')->assertOk()->assertJsonCount(0, 'accounts');
    }

    public function test_reputation_summary_and_matching_prefers_good_teammates(): void
    {
        $host = User::factory()->create();
        $good = User::factory()->create(['last_seen_at' => now()]);
        $bad = User::factory()->create(['last_seen_at' => now()]);
        $raters = User::factory()->count(3)->create();
        $party = $this->party($host, [$good, $bad, ...$raters]);
        foreach ($raters as $r) {
            $this->actingAs($r)->postJson("/party/{$party->id}/review/{$good->id}", ['tags' => ['helpful', 'connected']])->assertOk();
            $this->actingAs($r)->postJson("/party/{$party->id}/review/{$bad->id}", ['tags' => ['toxic']])->assertOk();
        }
        $outsider = User::factory()->create();
        $this->actingAs($outsider)->postJson("/party/{$party->id}/review/{$good->id}", ['tags' => ['helpful']])->assertForbidden();
        $this->actingAs($host)->getJson('/u/'.$good->username.'/player-card')->assertJsonPath('reputation.level', 'good')->assertJsonMissingPath('reputation.toxic');
        $this->actingAs($host)->getJson('/u/'.$bad->username.'/player-card')->assertJsonPath('reputation.level', 'bad');

        $game = $this->game();
        foreach ([$host, $good, $bad] as $u) {
            TeammateProfile::query()->create(['user_id' => $u->id, 'games' => [$game->id], 'times' => ['evening'], 'skill' => 'mid', 'mic' => true]);
        }
        $matches = app(Teammates::class)->matches($host);
        $this->assertSame($good->id, $matches[0]['user']['id'] ?? $matches[0]['id'] ?? null);
        $this->assertSame([], app(Reputation::class)->scores([]));
    }

    public function test_repeat_party_and_summary_with_consent(): void
    {
        Notification::fake();
        $host = User::factory()->create();
        $yes = User::factory()->create(['username' => 'yesman']);
        $no = User::factory()->create(['username' => 'noman']);
        $party = $this->party($host, [$yes, $no], ['starts_at' => now()->addHour()]);

        $this->actingAs($host)->putJson("/party/{$party->id}/repeat", ['on' => true])->assertOk()->assertJsonPath('repeat.on', true);
        $this->actingAs($yes)->putJson("/party/{$party->id}/summary-consent", ['ok' => true])->assertOk()->assertJsonPath('summary.consent', true);
        $this->actingAs($host)->postJson("/party/{$party->id}/summary")->assertStatus(422);

        $this->travel(2)->hours();
        $post = $this->actingAs($host)->postJson("/party/{$party->id}/summary", ['note' => 'Ми затащили'])->assertOk()->json('post_id');
        $body = (string) Post::query()->findOrFail($post)->body;
        $this->assertStringContainsString('@yesman', $body);
        $this->assertStringNotContainsString('@noman', $body);

        $this->artisan('party:tick')->assertSuccessful();
        $next = PartyPost::query()->where('repeat_of_id', $party->id)->firstOrFail();
        $this->assertTrue($next->hasMember($yes));
        $this->assertTrue($next->starts_at->isFuture());
        Notification::assertSentTo($no, PartyNotice::class, fn (PartyNotice $n) => $n->kind === 'party_repeat');
    }

    public function test_game_night_winner_becomes_party(): void
    {
        Notification::fake();
        $game = $this->game();
        $host = User::factory()->create();
        $friend = User::factory()->create();
        $night = GameNight::query()->create(['user_id' => $host->id, 'title' => 'П’ятниця', 'status' => 'planning']);
        $night->members()->attach($friend->id, ['status' => 'going']);
        $t1 = $night->options()->create(['kind' => 'time', 'starts_at' => now()->addDay()]);
        $t2 = $night->options()->create(['kind' => 'time', 'starts_at' => now()->addDays(2)]);
        $g = $night->options()->create(['kind' => 'game', 'game_id' => $game->id]);
        DB::table('game_night_votes')->insert([['game_night_option_id' => $t2->id, 'user_id' => $friend->id], ['game_night_option_id' => $t2->id, 'user_id' => $host->id], ['game_night_option_id' => $t1->id, 'user_id' => $host->id]]);

        $this->actingAs($host)->post("/game-nights/{$night->id}/finalize", ['auto' => true])->assertRedirect();
        $night->refresh();
        $this->assertNotNull($night->party_post_id);
        $party = PartyPost::query()->findOrFail($night->party_post_id);
        $this->assertSame($game->id, $party->game_id);
        $this->assertTrue($party->hasMember($friend));
        $this->assertSame($t2->fresh()->starts_at->timestamp, $party->starts_at->timestamp);
        $this->assertNotNull($g->id);
    }

    public function test_recruit_profile_search_and_invite(): void
    {
        $player = User::factory()->create();
        $game = $this->game();
        TeammateProfile::query()->create(['user_id' => $player->id, 'games' => [$game->id], 'times' => ['night'], 'mic' => true]);
        $this->actingAs($player)->putJson('/party/recruit', ['recruit' => true, 'roles' => ['Снайпер'], 'ranks' => ['CS2' => 'Faceit 8'], 'hours_week' => 20])->assertOk();
        $leader = User::factory()->create();
        $this->actingAs($leader)->getJson('/party/recruits?game=cs2&role=снайпер&mic=1')->assertOk()
            ->assertJsonPath('people.0.id', $player->id)->assertJsonPath('people.0.ranks.CS2', 'Faceit 8')->assertJsonPath('targets', []);
        $this->actingAs($leader)->postJson("/party/recruits/{$player->id}", ['kind' => 'family', 'id' => 999])->assertNotFound();
    }
}
