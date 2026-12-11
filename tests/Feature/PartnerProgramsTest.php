<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\Game;
use App\Models\PartnerGrant;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Billing\Shop;
use App\Services\Billing\Wallet;
use App\Services\Clans\ClanService;
use App\Services\Developer\DeveloperPro;
use App\Services\Partners\Packs;
use App\Services\Partners\Partners;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/** Партнерські програми (верифікація з привілеями) і пакети «Студія+» / «Клан+» з оплатою через банк. */
class PartnerProgramsTest extends TestCase
{
    use RefreshDatabase;

    private function clan(User $owner): Clan
    {
        $game = Game::query()->create(['slug' => 'wow', 'name' => 'WoW', 'letter' => 'W', 'category' => 'pc', 'is_published' => true]);

        return Clan::query()->create(['game_id' => $game->id, 'slug' => 'raiders', 'type' => 'clan', 'name' => 'Raiders', 'tag' => 'RDR', 'owner_id' => $owner->id, 'features' => [], 'join_mode' => 'open', 'is_recruiting' => true]);
    }

    public function test_request_approve_edit_and_revoke_change_perks(): void
    {
        $user = User::factory()->create();
        $admin = User::factory()->admin()->create();

        $this->actingAs($user)->postJson('/settings/partner', ['program' => 'creator_stream'])->assertUnprocessable(); // без посилання й опису
        $this->actingAs($user)->postJson('/settings/partner', ['program' => 'creator_stream', 'link' => 'https://twitch.tv/me'])
            ->assertOk()->assertJsonPath('pending', true);
        $grant = PartnerGrant::query()->firstOrFail();
        $this->assertFalse(Packs::studio($user));

        $this->actingAs($admin)->patch("/admin/partners/{$grant->id}", ['program' => 'creator_stream'])->assertRedirect();
        Partners::forget();
        $this->assertTrue(Packs::studio($user->fresh()));
        $this->assertFalse($user->fresh()->isPlus());

        // Адмін змінив програму на «Усе включено» з терміном — відкриваються особисті й сімейні функції.
        $this->actingAs($admin)->patch("/admin/partners/{$grant->id}", ['program' => 'creator_full', 'until' => now()->addMonth()->toDateString()])->assertRedirect();
        Partners::forget();
        $this->assertTrue($user->fresh()->isPlus());
        $this->assertFalse($user->fresh()->hasPaidPlus());
        $this->assertFalse(app(DeveloperPro::class)->active($user->fresh()));

        $this->actingAs($admin)->post("/admin/partners/{$grant->id}/revoke", ['note' => 'Завершено'])->assertRedirect();
        Partners::forget();
        $this->assertFalse($user->fresh()->isPlus());
        $this->assertFalse(Packs::studio($user->fresh()));
    }

    public function test_admin_grants_directly_and_scopes_follow_program(): void
    {
        $leader = User::factory()->create(['username' => 'leader']);
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->post('/admin/partners', ['username' => '@leader', 'program' => 'integrator'])->assertRedirect();
        Partners::forget();
        $this->assertTrue(app(DeveloperPro::class)->active($leader->fresh()));
        $this->assertFalse($leader->fresh()->isPlus());
        $this->actingAs($admin)->get('/admin/partners?status=active')->assertOk();
    }

    public function test_points_only_pay_for_gamecon_plus_and_packs_go_through_bank(): void
    {
        $user = User::factory()->create();
        app(Wallet::class)->credit($user, 100_000, 'topup', 'Тест');
        try {
            app(Shop::class)->buy($user, 'studio_month', []);
            $this->fail('«Студія+» не має купуватися за GC Coin.');
        } catch (ValidationException $e) {
            $this->assertStringContainsString('карткою', $e->getMessage());
        }
        $this->assertSame(100_000, (int) $user->fresh()->balance);

        $clan = $this->clan($user);
        app(Packs::class)->extendClan($clan, 30);
        $this->assertTrue(Packs::clan($clan->fresh()));
        app(Packs::class)->extendStudio($user, 30);
        $this->assertTrue(Packs::studio($user->fresh()));
    }

    public function test_clan_member_cap_lifts_with_clan_plus_or_partner(): void
    {
        config(['partners.limits.clan_members' => [2, 3]]);
        $owner = User::factory()->create();
        $clan = $this->clan($owner);
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $owner->id, 'status' => ClanMember::STATUS_ACTIVE, 'rank' => 'leader']);
        $clans = app(ClanService::class);
        $clans->join($clan, User::factory()->create(), null, null);
        try {
            $clans->join($clan, User::factory()->create(), null, null);
            $this->fail('Ліміт учасників не спрацював.');
        } catch (ValidationException $e) {
            $this->assertStringContainsString('Клан+', $e->getMessage());
        }
        app(Partners::class)->grant($owner, User::factory()->admin()->create(), 'honored_clan', null);
        $clans->join($clan->fresh(), User::factory()->create(), null, null);
        $this->assertSame(3, ClanMember::query()->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)->count());
    }

    public function test_family_partner_unlocks_family_plus_and_app_bridge_shows_programs(): void
    {
        $leader = User::factory()->create();
        $family = Family::query()->forceCreate(['owner_id' => $leader->id, 'server_id' => null, 'name' => 'Corleone', 'slug' => 'corleone', 'tag' => 'CRL', 'status' => Family::STATUS_ACTIVE]);
        $this->assertFalse($family->isPlus());
        app(Partners::class)->grant($leader, User::factory()->admin()->create(), 'honored_family', null);
        $this->assertTrue($family->fresh()->isPlus());

        $token = app(ApiTokens::class)->issue($leader, 'android');
        $this->withToken($token)->getJson('/api/v1/site/settings/partner')->assertOk()
            ->assertJsonCount(7, 'programs')
            ->assertJsonPath('perks.0.key', 'family');
    }
}
