<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\FamilyAuditLog;
use App\Models\FamilyMember;
use App\Models\Game;
use App\Models\GroupDeputy;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Clans\ClanService;
use App\Services\Families\FamilyGate;
use App\Services\Families\FamilyService;
use App\Services\Leadership\Deputies;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** T106 «Заступник на час». */
class GroupDeputyTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Family $family;

    private FamilyMember $mate;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(CarbonImmutable::parse('2026-05-10 12:00', 'Europe/Kyiv'));
        app(Plugins::class)->set('leader_2fa', false);
        $server = GtaServer::query()->create(['slug' => 'de-rp', 'name' => 'DE RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
        $this->mate = $this->join('Rocco_Lampone', 3);
    }

    private function join(string $nick, int $rank, string $status = FamilyMember::STATUS_ACTIVE): FamilyMember
    {
        return FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => User::factory()->create()->id, 'rp_nickname' => $nick, 'static_id' => (string) random_int(100, 99999), 'rank' => $rank, 'status' => $status, 'joined_at' => now()]);
    }

    /** @param list<string> $rights */
    private function appoint(array $rights = ['members.manage'], string $to = '2026-05-12'): void
    {
        $this->actingAs($this->owner)->post("/deputy/family/{$this->family->id}", ['user_id' => $this->mate->user_id, 'to' => $to, 'permissions' => $rights])->assertSessionHasNoErrors()->assertRedirect();
    }

    private function can(string $permission): bool
    {
        $this->app->forgetScopedInstances();

        return app(FamilyGate::class)->can($this->mate->refresh(), $this->family->refresh(), $permission);
    }

    public function test_rights_come_on_top_of_rank_and_vanish_at_the_very_moment(): void
    {
        $this->assertFalse($this->can('members.manage'));
        $this->appoint(['members.manage', 'ranks.manage', 'settings.manage']);
        $this->assertTrue($this->can('members.manage'));
        // Те, що лишило б права назавжди, і казну без галочки не передаємо.
        $this->assertFalse($this->can('ranks.manage'));
        $this->assertFalse($this->can('settings.manage'));
        $this->assertFalse($this->can('treasury.manage'));
        $this->assertSame(3, $this->mate->rank);

        $applicant = $this->join('New_One', 1, FamilyMember::STATUS_PENDING);
        $this->actingAs($this->mate->user)->post("/f/{$this->family->slug}/members/{$applicant->id}/accept")->assertSessionHasNoErrors();
        $this->assertSame(FamilyMember::STATUS_ACTIVE, $applicant->refresh()->status);
        $this->assertTrue(FamilyAuditLog::query()->where('action', 'MEMBER_ACCEPT')->latest('id')->firstOrFail()->details['deputy']);

        $this->travelTo(CarbonImmutable::parse('2026-05-12 23:59:59', 'Europe/Kyiv'));
        $this->assertTrue($this->can('members.manage'));
        $deputies = app(Deputies::class);
        $deputies->is('family', $this->family->id, $this->mate->user_id);
        $this->travelTo(CarbonImmutable::parse('2026-05-13 00:00:00', 'Europe/Kyiv'));
        // Навіть пам’ять того самого запиту строку не продовжує.
        $this->assertFalse($deputies->is('family', $this->family->id, $this->mate->user_id));
        $this->assertFalse($this->can('members.manage'));
        $this->assertSame(1, app(Deputies::class)->sweep());
        $this->assertSame(0, app(Deputies::class)->sweep());
        $this->assertTrue(FamilyAuditLog::query()->where('action', 'DEPUTY_END')->exists());
    }

    public function test_only_leader_appoints_and_dates_are_checked(): void
    {
        $url = "/deputy/family/{$this->family->id}";
        $other = $this->join('Clem_Enza', 9);
        $this->appoint();
        $this->actingAs($this->mate->user)->post($url, ['user_id' => $other->user_id, 'to' => '2026-05-12', 'permissions' => ['members.manage']])->assertForbidden();
        $this->actingAs($other->user)->delete($url)->assertForbidden();
        $this->actingAs($this->owner);
        $this->post($url, ['user_id' => $this->mate->user_id, 'to' => '2026-05-09', 'permissions' => ['members.manage']])->assertSessionHasErrors('to');
        $this->post($url, ['user_id' => $this->mate->user_id, 'to' => '2026-07-09', 'permissions' => ['members.manage']])->assertSessionHasErrors('to');
        $this->post($url, ['user_id' => User::factory()->create()->id, 'to' => '2026-05-12', 'permissions' => ['members.manage']])->assertSessionHasErrors('user_id');
        $this->post($url, ['user_id' => $this->mate->user_id, 'to' => '2026-05-12', 'permissions' => ['ranks.manage']])->assertSessionHasErrors('permissions');
        // Лідер скасовує раніше — права зникають одразу.
        $this->delete($url)->assertRedirect();
        $this->assertFalse($this->can('members.manage'));
    }

    public function test_treasury_and_leader_need_second_factor(): void
    {
        app(Plugins::class)->set('leader_2fa', true);
        $this->actingAs($this->owner)->post("/deputy/family/{$this->family->id}", ['user_id' => $this->mate->user_id, 'to' => '2026-05-12', 'permissions' => ['members.manage']])->assertSessionHasErrors('two_factor');
        $this->owner->forceFill(['two_factor_secret' => encrypt('x'), 'two_factor_confirmed_at' => now()])->save();
        $this->post("/deputy/family/{$this->family->id}", ['user_id' => $this->mate->user_id, 'to' => '2026-05-12', 'permissions' => ['treasury.manage']])->assertSessionHasErrors('permissions');
        $this->mate->user->forceFill(['two_factor_secret' => encrypt('x'), 'two_factor_confirmed_at' => now()])->save();
        $this->appoint(['treasury.manage']);
        $this->assertTrue($this->can('treasury.manage'));
    }

    public function test_leaving_or_new_leader_ends_it_but_rank_change_does_not(): void
    {
        $this->appoint();
        $this->mate->update(['rank' => 2]);
        $this->assertTrue($this->can('members.manage'));
        $this->mate->update(['status' => FamilyMember::STATUS_LEFT]);
        $this->mate->update(['status' => FamilyMember::STATUS_ACTIVE]);
        $this->assertFalse($this->can('members.manage'));
        $this->assertSame(0, GroupDeputy::query()->whereNull('closed_at')->count());
    }

    public function test_leader_on_leave_is_offered_and_panel_is_not_for_everyone(): void
    {
        $this->actingAs($this->owner)->post("/absence/family/{$this->family->id}", ['from' => '2026-05-11', 'to' => '2026-05-14'])->assertSessionHasNoErrors();
        $deputies = app(Deputies::class);
        $this->assertSame('2026-05-14', $deputies->panel($this->family, $this->owner)['absence_to']);
        $this->assertNull($deputies->panel($this->family, $this->mate->user));
        $this->appoint();
        $this->app->forgetScopedInstances();
        $panel = app(Deputies::class)->panel($this->family, $this->mate->user);
        $this->assertSame('2026-05-12', $panel['current']['to']);
        $this->assertSame([], $panel['permissions']);
    }

    public function test_clan_and_bridge(): void
    {
        $game = Game::query()->create(['name' => 'Celeste', 'slug' => 'celeste', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $clan = app(ClanService::class)->create($this->owner, ['type' => 'clan', 'name' => 'Wolves', 'tag' => 'WLV', 'game_id' => $game->id, 'features' => [], 'join_mode' => 'open'], null);
        $member = ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $this->mate->user_id, 'rank' => 1, 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $token = app(ApiTokens::class)->issue($this->owner, 'android');
        $this->withToken($token)->postJson("/api/v1/site/deputy/clan/{$clan->id}", ['user_id' => $this->mate->user_id, 'to' => '2026-05-12', 'permissions' => ['news.post']])->assertOk();
        $this->app->forgetScopedInstances();
        $clans = app(ClanService::class);
        $this->assertTrue($clans->can($member, $clan, 'news.post'));
        $this->assertFalse($clans->can($member, $clan, 'members.manage'));
        $this->assertSame(1, Clan::query()->count());
    }
}
