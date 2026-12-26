<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\LeadershipRequest;
use App\Models\User;
use App\Notifications\ComeBackNudge;
use App\Notifications\LeadershipNotice;
use App\Services\Account\AccountDeletion;
use App\Services\CommunityService;
use App\Services\Families\FamilyService;
use App\Services\Games\GameCatalog;
use App\Services\Leadership\Leadership;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Група 10: згода на лідерство, заміна зниклого лідера, панель лідера, чорний список, закрита сім’я. */
class LeadershipTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Notification::fake();
    }

    private function person(int $seenDaysAgo = 0): User
    {
        return User::factory()->create(['last_seen_at' => now()->subDays($seenDaysAgo)]);
    }

    private function clan(User $owner): Clan
    {
        app(GameCatalog::class)->seed();
        $clan = Clan::query()->create(['game_id' => Game::query()->where('slug', 'counter-strike-2')->value('id'), 'slug' => 'navi', 'type' => 'clan', 'name' => 'NaVi', 'tag' => 'NAVI', 'owner_id' => $owner->id, 'features' => ['events', 'chat'], 'join_mode' => 'request', 'is_recruiting' => true]);
        $this->join($clan, $owner, Clan::LEADER_RANK);

        return $clan;
    }

    private function join(Clan $clan, User $user, int $rank, int $days = 60): void
    {
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $user->id, 'rank' => $rank, 'status' => ClanMember::STATUS_ACTIVE, 'joined_at' => now()->subDays($days)]);
    }

    private function community(User $owner): Community
    {
        return app(CommunityService::class)->create($owner, ['name' => 'Стрільці', 'type' => Community::TYPES[0] ?? 'group', 'privacy' => 'open', 'category' => array_key_first(Community::CATEGORIES)]);
    }

    private function family(User $owner): Family
    {
        $server = GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);

        return app(FamilyService::class)->create($owner, ['server_id' => $server->id, 'name' => 'Scaletta', 'tag' => 'SCL', 'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001']);
    }

    private function seen(User $user, int $days): void
    {
        $user->forceFill(['last_seen_at' => now()->subDays($days)])->saveQuietly();
    }

    public function test_community_owner_changes_only_after_consent_and_a_refusal_changes_nothing(): void
    {
        [$owner, $next, $stranger] = [$this->person(), $this->person(), $this->person()];
        $community = $this->community($owner);
        app(CommunityService::class)->join($community, $next);

        $this->actingAs($owner)->patch("/c/{$community->slug}/members/{$next->username}", ['role' => 'owner'])->assertSessionHasNoErrors();
        $this->assertSame($owner->id, $community->fresh()?->owner_id);
        Notification::assertSentTo($next, LeadershipNotice::class);
        $offer = LeadershipRequest::query()->sole();

        $this->actingAs($stranger)->post("/leader/requests/{$offer->id}/accept")->assertForbidden();
        $this->actingAs($owner)->post("/leader/requests/{$offer->id}/accept")->assertForbidden();
        $this->actingAs($next)->post("/leader/requests/{$offer->id}/decline")->assertSessionHasNoErrors();
        $this->actingAs($next)->post("/leader/requests/{$offer->id}/accept")->assertStatus(409);
        $this->assertSame($owner->id, $community->fresh()?->owner_id);

        $this->actingAs($owner)->patch("/c/{$community->slug}/members/{$next->username}", ['role' => 'owner']);
        $second = LeadershipRequest::query()->latest('id')->firstOrFail();
        $this->actingAs($next)->post("/leader/requests/{$second->id}/accept")->assertSessionHasNoErrors();
        $this->assertSame($next->id, $community->fresh()?->owner_id);
        $this->assertSame([CommunityMember::ROLE_ADMIN, CommunityMember::ROLE_OWNER], [$community->membershipFor($owner)?->role, $community->fresh()?->membershipFor($next)?->role]);
        $this->assertSame(1, $community->memberships()->where('role', CommunityMember::ROLE_OWNER)->count());
    }

    public function test_a_vanished_clan_leader_is_warned_and_replaced_only_after_a_week(): void
    {
        [$owner, $officer, $soldier] = [$this->person(5), $this->person(), $this->person()];
        $clan = $this->clan($owner);
        $this->join($clan, $officer, 4);
        $this->join($clan, $soldier, 2);
        $url = "/leader/clan/{$clan->id}/claim";

        $this->actingAs($officer)->post($url)->assertSessionHasErrors('leadership');
        $this->seen($owner, 40);
        // Просить найстарший із тих, хто заходить, а не будь-хто.
        $this->actingAs($soldier)->post($url)->assertSessionHasErrors('leadership');
        $this->actingAs($this->person())->post($url)->assertSessionHasErrors('leadership');
        $this->actingAs($officer)->get('/clans/navi')->assertInertia(fn (Assert $p) => $p->where('leadership.can_claim', true));
        $this->actingAs($officer)->post($url)->assertSessionHasNoErrors();
        Notification::assertSentTo($owner, LeadershipNotice::class, fn (LeadershipNotice $n, array $channels) => in_array('mail', $channels, true));
        Notification::assertSentTo($soldier, LeadershipNotice::class);

        app(Leadership::class)->tick();
        $this->assertSame($owner->id, $clan->fresh()?->owner_id);
        $this->travel(8)->days();
        app(Leadership::class)->tick();
        $this->assertSame($officer->id, $clan->fresh()?->owner_id);
        $this->assertSame(4, (int) ClanMember::query()->where('clan_id', $clan->id)->where('user_id', $owner->id)->value('rank'));
    }

    public function test_a_leader_who_comes_back_keeps_leadership(): void
    {
        [$owner, $officer] = [$this->person(40), $this->person()];
        $clan = $this->clan($owner);
        $this->join($clan, $officer, 4);
        $this->actingAs($officer)->post("/leader/clan/{$clan->id}/claim")->assertSessionHasNoErrors();

        $this->travel(3)->days();
        $this->seen($owner, 0);
        app(Leadership::class)->tick();
        $this->travel(10)->days();
        app(Leadership::class)->tick();
        $this->assertSame($owner->id, $clan->fresh()?->owner_id);
        $this->assertSame(LeadershipRequest::CANCELLED, LeadershipRequest::query()->sole()->status);
    }

    public function test_deleting_the_leader_account_hands_over_to_someone_who_is_around(): void
    {
        [$owner, $gone, $around] = [$this->person(), $this->person(90), $this->person()];
        $clan = $this->clan($owner);
        $this->join($clan, $gone, 4);
        $this->join($clan, $around, 2);

        app(AccountDeletion::class)->purge($owner);
        $this->assertSame($around->id, $clan->fresh()?->owner_id);
        Notification::assertSentTo($around, LeadershipNotice::class);
    }

    public function test_the_desk_shows_requests_and_sleepers_and_lets_only_managers_act(): void
    {
        [$owner, $sleeper, $guest, $soldier] = [$this->person(), $this->person(20), $this->person(), $this->person()];
        $clan = $this->clan($owner);
        $this->join($clan, $sleeper, 2);
        $this->join($clan, $soldier, 1);
        $community = $this->community($owner);
        $this->actingAs($guest)->post('/clans/navi/join', ['note' => 'Хочу до вас'])->assertSessionHasNoErrors();

        $this->actingAs($owner)->get('/leader')->assertInertia(fn (Assert $p) => $p->component('leader/index')->has('groups', 2)
            ->where('groups.0.kind', 'clan')->where('groups.0.requests_total', 1)->where('groups.0.requests.0.note', 'Хочу до вас')
            ->where('groups.0.away.0.user.id', $sleeper->id)->where('groups.0.away_total', 1));
        $this->actingAs($soldier)->get('/leader')->assertInertia(fn (Assert $p) => $p->has('groups', 0));

        $this->actingAs($soldier)->post("/leader/clan/{$clan->id}/people/{$guest->id}", ['accept' => true])->assertForbidden();
        $this->actingAs($soldier)->post("/leader/clan/{$clan->id}/people/{$sleeper->id}/nudge")->assertForbidden();
        $this->actingAs($owner)->post("/leader/clan/{$clan->id}/people/{$guest->id}", ['accept' => true])->assertSessionHasNoErrors();
        $this->assertTrue($clan->activeMembers()->where('user_id', $guest->id)->exists());
        $this->actingAs($owner)->post("/leader/clan/{$clan->id}/people/{$sleeper->id}/nudge")->assertSessionHasNoErrors();
        Notification::assertSentTo($sleeper, ComeBackNudge::class);

        // Спільнота тепер теж уміє нагадувати.
        app(CommunityService::class)->join($community, $sleeper);
        $this->actingAs($owner)->post("/leader/community/{$community->id}/people/{$sleeper->id}/nudge")->assertSessionHasNoErrors();
    }

    public function test_blacklist_works_in_clan_and_community_even_with_an_invite(): void
    {
        [$owner, $bad] = [$this->person(), $this->person()];
        $clan = $this->clan($owner);
        $community = $this->community($owner);
        $this->actingAs($bad)->post('/clans/navi/join', ['note' => ''])->assertSessionHasNoErrors();
        $this->actingAs($bad)->post("/leader/clan/{$clan->id}/blocks", ['username' => $owner->username])->assertForbidden();

        foreach (['clan' => $clan->id, 'community' => $community->id] as $kind => $id) {
            $this->actingAs($owner)->post("/leader/{$kind}/{$id}/blocks", ['username' => $bad->username])->assertSessionHasNoErrors();
        }
        // Заявка, що чекала, зникла.
        $this->assertSame(ClanMember::STATUS_LEFT, ClanMember::query()->where('user_id', $bad->id)->value('status'));
        $this->actingAs($bad)->post('/clans/navi/join', ['note' => ''])->assertSessionHasErrors('clan');
        $this->actingAs($bad)->post("/c/{$community->slug}/join")->assertSessionHasErrors('community');
        $this->assertNull($community->membershipFor($bad));

        $this->actingAs($owner)->delete("/leader/clan/{$clan->id}/blocks/{$bad->id}")->assertSessionHasNoErrors();
        $this->actingAs($bad)->post('/clans/navi/join', ['note' => ''])->assertSessionHasNoErrors();
    }

    public function test_clan_leadership_can_add_a_donation_jar(): void
    {
        [$owner, $soldier] = [$this->person(), $this->person()];
        $clan = $this->clan($owner);
        $this->join($clan, $soldier, 1);

        $this->actingAs($soldier)->put('/clans/navi/settings/jar', ['url' => 'https://send.monobank.ua/jar/AbCdEf1234'])->assertForbidden();
        $this->actingAs($owner)->put('/clans/navi/settings/jar', ['url' => 'https://example.com/jar'])->assertStatus(422);
        $this->actingAs($owner)->put('/clans/navi/settings/jar', ['url' => 'https://send.monobank.ua/jar/AbCdEf1234', 'note' => 'На турнір'])->assertSessionHasNoErrors();
        $this->assertStringContainsString('AbCdEf1234', (string) $clan->fresh()?->donation_jar);
    }

    public function test_closed_family_shows_strangers_only_the_minimum(): void
    {
        [$owner, $stranger] = [$this->person(), $this->person()];
        $family = $this->family($owner);
        $family->update(['description' => 'Таємний опис', 'is_recruiting' => false]);
        $url = '/f/'.$family->slug;

        $this->actingAs($stranger)->get($url)->assertInertia(fn (Assert $p) => $p->component('families/public')->where('minimal', true)
            ->where('family.description', null)->where('family.members_count', null)->has('leaders', 0));
        $this->assertStringNotContainsString('Marco_Scaletta', (string) $this->actingAs($stranger)->get($url)->getContent());

        $family->update(['is_recruiting' => true]);
        $this->actingAs($stranger)->get($url)->assertInertia(fn (Assert $p) => $p->where('minimal', false)->where('family.description', 'Таємний опис')->has('leaders', 1));
        $this->assertSame(1, FamilyMember::query()->where('family_id', $family->id)->count());
    }
}
