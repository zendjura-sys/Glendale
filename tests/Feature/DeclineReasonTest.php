<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Clans\ClanService;
use App\Services\Families\FamilyService;
use App\Services\Games\GameCatalog;
use App\Support\Declines;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Відмова в заявці: причина й строк кандидату, готові відповіді керівництву. */
class DeclineReasonTest extends TestCase
{
    use RefreshDatabase;

    private const APPLY = ['rp_nickname' => 'New_Man', 'static_id' => '777'];

    /** @return array{Family, User, User} */
    private function family(): array
    {
        $server = GtaServer::query()->create(['slug' => 'd-rp', 'name' => 'Decline RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $leader = User::factory()->create(['name' => 'Дон Секретний']);
        $family = app(FamilyService::class)->create($leader, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Don_Secret', 'static_id' => '1']);
        $family->update(['is_recruiting' => true]);

        return [$family->fresh(), $leader, User::factory()->create()];
    }

    private function applicant(Family $family, User $user): FamilyMember
    {
        return FamilyMember::query()->where('family_id', $family->id)->where('user_id', $user->id)->sole();
    }

    public function test_family_candidate_sees_reason_and_date_but_not_who_declined(): void
    {
        [$family, $leader, $user] = $this->family();
        $this->actingAs($user)->post("/f/{$family->slug}/apply", self::APPLY)->assertSessionHasNoErrors();
        $member = $this->applicant($family, $user);
        $this->actingAs($leader)->post("/f/{$family->slug}/members/{$member->id}/decline", ['reason' => 'Зараз немає вільних місць.', 'days' => 7])->assertSessionHasNoErrors();

        $data = $user->notifications()->sole()->data;
        $this->assertStringContainsString('немає вільних місць. Знову можна з', $data['text']);
        $this->assertStringNotContainsString('Секретний', json_encode($data, JSON_UNESCAPED_UNICODE));
        $this->assertNull($data['actor_id'] ?? null);

        $this->actingAs($user)->get("/f/{$family->slug}")->assertInertia(fn (Assert $p) => $p
            ->where('application.decline.reason', 'Зараз немає вільних місць.')
            ->where('application.decline.retry_at', fn (?string $at) => $at !== null)
            ->missing('decline_replies'));
        $this->post("/f/{$family->slug}/apply", self::APPLY)->assertSessionHasErrors('family');

        // Строк минув — заявка проходить, стара причина зникає.
        $this->travel(8)->days();
        $this->post("/f/{$family->slug}/apply", self::APPLY)->assertSessionHasNoErrors();
        $this->assertSame([FamilyMember::STATUS_PENDING, null, null], [$member->fresh()->status, $member->fresh()->decline_reason, $member->fresh()->retry_at]);
    }

    public function test_reason_and_wait_are_optional_and_invitation_ignores_the_wait(): void
    {
        [$family, $leader, $user] = $this->family();
        $this->actingAs($user)->post("/f/{$family->slug}/apply", self::APPLY);
        $member = $this->applicant($family, $user);
        $this->actingAs($leader)->post("/f/{$family->slug}/members/{$member->id}/decline")->assertSessionHasNoErrors();
        $this->assertSame('Заявку до [CRL] Corleone відхилено', $user->notifications()->sole()->data['text']);
        $this->actingAs($user)->post("/f/{$family->slug}/apply", self::APPLY)->assertSessionHasNoErrors();

        $this->actingAs($leader)->post("/f/{$family->slug}/members/{$member->id}/decline", ['days' => 30]);
        app(FamilyService::class)->apply($family, $user, self::APPLY, invited: true);
        $this->assertSame(FamilyMember::STATUS_PENDING, $member->fresh()->status);
        $this->actingAs($leader)->post("/f/{$family->slug}/members/{$member->id}/decline", ['days' => 400])->assertSessionHasErrors('days');
    }

    public function test_own_replies_are_limited_and_only_for_management(): void
    {
        [$family, $leader, $user] = $this->family();
        $url = "/f/{$family->slug}/decline-replies";
        $this->actingAs($leader)->put($url, ['replies' => ['Приходьте після вайпу', ' Приходьте після вайпу ', Declines::READY[0]]])->assertSessionHasNoErrors();
        $this->assertSame(['Приходьте після вайпу'], $family->fresh()->decline_replies);
        $this->get("/f/{$family->slug}/members")->assertInertia(fn (Assert $p) => $p->where('decline_replies.own', ['Приходьте після вайпу'])->has('decline_replies.ready', count(Declines::READY)));
        $this->put($url, ['replies' => array_map(fn (int $i) => "Відповідь {$i}", range(1, 11))])->assertSessionHasErrors('replies');
        $this->actingAs($user)->put($url, ['replies' => []])->assertForbidden();
    }

    public function test_clan_candidate_is_told_too(): void
    {
        app(GameCatalog::class)->seed();
        $leader = User::factory()->create();
        $user = User::factory()->create();
        $clan = app(ClanService::class)->create($leader, ['type' => 'clan', 'name' => 'Falcons', 'tag' => 'FLC', 'game_id' => Game::query()->where('slug', 'counter-strike-2')->sole()->id, 'features' => [], 'join_mode' => Clan::JOIN_REQUEST], null);
        $this->actingAs($user)->post("/clans/{$clan->slug}/join")->assertSessionHasNoErrors();
        $member = ClanMember::query()->where('user_id', $user->id)->sole();
        $this->actingAs($leader)->post("/clans/{$clan->slug}/members/{$member->id}", ['action' => 'decline', 'reason' => 'Потрібен мікрофон', 'days' => 3])->assertSessionHasNoErrors();

        $this->assertStringContainsString('Потрібен мікрофон. Знову можна з', $user->notifications()->sole()->data['text']);
        $this->actingAs($user)->get("/clans/{$clan->slug}")->assertInertia(fn (Assert $p) => $p->where('declined.reason', 'Потрібен мікрофон')->where('decline_replies', null));
        $this->post("/clans/{$clan->slug}/join")->assertSessionHasErrors('clan');
        $this->travel(4)->days();
        $this->post("/clans/{$clan->slug}/join")->assertSessionHasNoErrors();
        $this->assertNull($member->fresh()->declined_at);
        $this->actingAs($leader)->put("/clans/{$clan->slug}/decline-replies", ['replies' => ['Лише 18+']])->assertSessionHasNoErrors();
        $this->assertSame(['Лише 18+'], $clan->fresh()->decline_replies);
    }
}
