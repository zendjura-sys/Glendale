<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanLog;
use App\Models\Family;
use App\Models\FamilyAuditLog;
use App\Models\FamilyDailyTask;
use App\Models\FamilyMember;
use App\Models\Game;
use App\Models\GroupAbsence;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\User;
use App\Notifications\ComeBackNudge;
use App\Notifications\FamilyActivity;
use App\Notifications\LeadershipNotice;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyDaily;
use App\Services\Families\FamilyNewbies;
use App\Services\Families\FamilyService;
use App\Services\Leadership\Absences;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** «Мене не буде з … до …» у сім’ї та клані. */
class GroupAbsenceTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Family $family;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Carbon::setTestNow('2026-12-10 10:00:00');
        $server = GtaServer::query()->create(['slug' => 'ab-rp', 'name' => 'AB RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
        $this->family->forceFill(['status' => Family::STATUS_ACTIVE])->save();
    }

    private function mate(string $nick): FamilyMember
    {
        $user = User::factory()->create(['last_seen_at' => now()->subDays(20)]);

        return FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => $user->id, 'rp_nickname' => $nick, 'static_id' => (string) random_int(100, 99999), 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
    }

    public function test_dates_follow_the_leaders_limit_and_never_start_in_the_past(): void
    {
        $user = $this->mate('Rocco_Lampone')->user;
        $url = "/absence/family/{$this->family->id}";
        $this->actingAs($user)->post($url, ['from' => '2026-12-09', 'to' => '2026-12-12'])->assertSessionHasErrors('from');
        $this->actingAs($user)->post($url, ['from' => '2026-12-15', 'to' => '2026-12-12'])->assertSessionHasErrors('to');
        $this->actingAs($user)->put("{$url}/limit", ['days' => 90])->assertForbidden();
        $this->actingAs($this->owner)->put("{$url}/limit", ['days' => 5])->assertSessionHasNoErrors();
        $this->actingAs($user)->post($url, ['from' => '2026-12-10', 'to' => '2026-12-15'])->assertSessionHasErrors('to');
        $this->actingAs($user)->post($url, ['from' => '2026-12-10', 'to' => '2026-12-14', 'reason' => 'Гори'])->assertSessionHasNoErrors();
        $this->actingAs($user)->post($url, ['from' => '2026-12-20', 'to' => '2026-12-21'])->assertSessionHasErrors('from');
        $this->actingAs(User::factory()->create())->post($url, ['from' => '2026-12-10', 'to' => '2026-12-11'])->assertNotFound();
        $this->assertSame(['ABSENCE_LIMIT', 'ABSENCE_START'], FamilyAuditLog::query()->where('action', 'like', 'ABSENCE%')->orderBy('id')->pluck('action')->all());

        $this->actingAs($this->owner)->put("{$url}/limit", ['days' => 0]);
        $this->actingAs($this->mate('Al_Neri')->user)->post($url, ['from' => '2026-12-10', 'to' => '2026-12-10'])->assertForbidden();
    }

    public function test_resting_member_is_not_inactive_and_reason_stays_with_leaders(): void
    {
        Notification::fake();
        $member = $this->mate('Rocco_Lampone');
        $other = $this->mate('Al_Neri');
        $member->forceFill(['balance' => 12300])->save();
        app(Absences::class)->announce($this->family, $member->user, '2026-12-10', '2026-12-14', 'Гори');
        Notification::assertSentTo($this->owner, FamilyActivity::class);

        $row = fn (User $viewer) => collect($this->actingAs($viewer)->get("/f/{$this->family->slug}/members")->assertOk()->viewData('page')['props']['members'])->firstWhere('id', $member->id);
        $this->assertFalse($row($this->owner)['away']);
        $this->assertSame(['from' => '2026-12-10', 'to' => '2026-12-14', 'reason' => 'Гори', 'now' => true], $row($this->owner)['absence']);
        $this->assertNull($row($other->user)['absence']['reason']);

        $this->actingAs($this->owner)->post("/f/{$this->family->slug}/members/{$member->id}/nudge")->assertSessionHasErrors('member');
        $this->actingAs($this->owner)->post("/leader/family/{$this->family->id}/people/{$member->user->username}/nudge");
        Notification::assertNotSentTo($member->user, ComeBackNudge::class);
        // Сторінку щойно відкривали — повертаємо «давно не заходив».
        User::query()->whereIn('id', [$member->user_id, $other->user_id])->update(['last_seen_at' => now()->subDays(20)]);
        $board = $this->actingAs($this->owner)->get('/leader')->assertOk()->viewData('page')['props']['groups'][0];
        $this->assertSame([$other->user_id], array_column(array_column($board['away'], 'user'), 'id'));
        $this->assertSame(12300, (int) $member->fresh()?->balance);
    }

    public function test_daily_goals_and_probation_wait_and_the_return_is_greeted(): void
    {
        $member = $this->mate('Rocco_Lampone');
        $member->update(['probation_until' => '2026-12-12 10:00:00']);
        foreach (['Al_Neri', 'Tom_Hagen', 'Sal_Tessio', 'Luca_Brasi', 'Carlo_Rizzi'] as $nick) {
            app(Absences::class)->announce($this->family, $this->mate($nick)->user, '2026-12-10', '2026-12-20', null);
        }
        app(Absences::class)->announce($this->family, $member->user, '2026-12-11', '2026-12-14', null);
        $this->family->forceFill(['members_count' => 7])->save();

        // Семеро в складі, п’ятеро відпочивають — цілі рахуються на двох.
        app(FamilyDaily::class)->board($this->family->fresh());
        foreach (FamilyDailyTask::query()->where('family_id', $this->family->id)->get() as $task) {
            $this->assertLessThanOrEqual($task->task === 'messages' ? 8 : 2, $task->target);
        }

        $this->travelTo('2026-12-13 10:00:00');
        $this->assertSame(0, app(FamilyNewbies::class)->sweepProbation());
        $this->assertSame(0, app(Absences::class)->sweep());

        $this->travelTo('2026-12-15 08:00:00');
        Notification::fake();
        $this->assertSame(1, app(Absences::class)->sweep());
        $this->assertSame(0, app(Absences::class)->sweep());
        Notification::assertSentTo($member->user, LeadershipNotice::class);
        // Чотири дні відпустки повернулися до випробувального терміну.
        $this->assertSame('2026-12-16', $member->fresh()?->probation_until?->toDateString());
        $this->assertTrue(Message::query()->where('conversation_id', $this->family->fresh()?->conversation_id)->where('body', 'like', '%знову з нами%')->exists());
    }

    public function test_clan_uses_the_same_rules_from_the_app(): void
    {
        $game = Game::query()->create(['slug' => 'cs2', 'name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $this->actingAs($this->owner)->post(route('clans.store'), ['type' => 'clan', 'name' => 'Night Wolves', 'tag' => 'NWV', 'game_id' => $game->id, 'features' => ['news', 'chat'], 'join_mode' => 'open'])->assertRedirect();
        $clan = Clan::query()->sole();
        $mate = User::factory()->create(['last_seen_at' => now()->subDays(20)]);
        $this->actingAs($mate)->post("/clans/{$clan->slug}/join")->assertSessionHasNoErrors();
        auth()->logout();

        $token = app(ApiTokens::class)->issue($mate, 'android');
        $this->withToken($token)->postJson("/api/v1/site/absence/clan/{$clan->id}", ['from' => '2026-12-12', 'to' => '2026-12-13'])->assertSuccessful();
        $mate->forceFill(['last_seen_at' => now()->subDays(20)])->save();
        $page = fn () => $this->actingAs($this->owner)->get("/clans/{$clan->slug}?tab=members");
        $page()->assertInertia(fn (AssertableInertia $p) => $p->where('members.1.absence.now', false)->where('members.1.away', true)->where('absence.max_days', 30)->where('absence.can_limit', true));
        $this->travelTo('2026-12-12 10:00:00');
        $page()->assertInertia(fn (AssertableInertia $p) => $p->where('members.1.absence.now', true)->where('members.1.away', false));

        $this->actingAs($mate)->delete("/absence/clan/{$clan->id}")->assertSessionHasNoErrors();
        $this->assertSame(0, GroupAbsence::query()->whereNull('returned_at')->count());
        $this->assertSame(2, ClanLog::query()->where('clan_id', $clan->id)->where('action', 'absence')->count());
    }
}
