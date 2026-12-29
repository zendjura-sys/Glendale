<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityMember;
use App\Models\User;
use App\Services\Communities\CommunityChannels;
use App\Services\Communities\CommunityPermissions;
use App\Services\CommunityService;
use App\Services\CommunityWall;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Ролі з правами: оголошення, приватні канали, керування каналами, довірені автори, заявки. */
class CommunityRolePermissionsTest extends TestCase
{
    use RefreshDatabase;

    private function community(User $owner, string $privacy = Community::PRIVACY_OPEN): Community
    {
        return app(CommunityService::class)->create($owner, ['name' => 'Рейдери', 'type' => Community::TYPE_GROUP, 'privacy' => $privacy, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
    }

    private function member(Community $community, string $role = 'member'): User
    {
        $user = User::factory()->create();
        CommunityMember::query()->create(['community_id' => $community->id, 'user_id' => $user->id, 'role' => $role, 'status' => CommunityMember::STATUS_ACTIVE]);

        return $user;
    }

    public function test_role_rights_open_channels_and_trusted_posting(): void
    {
        $owner = User::factory()->create();
        $community = $this->community($owner);
        $fan = $this->member($community);
        $channels = app(CommunityChannels::class);
        $channels->bootstrap($community);
        $news = $community->channels()->where('type', CommunityChannel::ANNOUNCEMENT)->firstOrFail();
        $secret = $channels->createChannel($community, ['name' => 'штаб', 'type' => CommunityChannel::TEXT, 'is_private' => true]);
        $base = "/c/{$community->slug}/roles";

        $this->assertFalse($channels->canPost($news, $fan));
        $this->assertFalse($channels->canView($secret, $fan));
        $this->assertFalse($channels->canManage($community, $fan));

        $role = $this->actingAs($owner)->postJson($base, ['name' => 'Модератор', 'permissions' => ['announce', 'private_channels', 'manage_channels', 'trusted', 'bogus']])
            ->assertOk()->assertJsonPath('role.permissions', ['announce', 'trusted', 'private_channels', 'manage_channels'])
            ->assertJsonPath('role.self_assign', false)->json('role.id');
        $this->assertDatabaseHas('community_logs', ['action' => 'role.create']);
        $this->actingAs($owner)->postJson("{$base}/{$role}/assign", ['user_id' => $fan->id, 'on' => true])->assertOk();

        app(CommunityPermissions::class)->forget();
        $this->assertTrue($channels->canPost($news, $fan));
        $this->assertTrue($channels->canView($secret, $fan));
        $this->assertTrue($channels->canManage($community, $fan));
        $community->forceFill(['premoderation' => true])->save();
        $this->assertFalse(app(CommunityWall::class)->needsReview($community, $community->membershipFor($fan)));

        // Без плагіна ролей права ролей не діють.
        app(Plugins::class)->set('community_roles', false);
        app(CommunityPermissions::class)->forget();
        $this->assertFalse($channels->canPost($news, $fan));
    }

    public function test_cannot_grant_more_than_you_have_and_cannot_self_pick_rights(): void
    {
        $owner = User::factory()->create();
        $community = $this->community($owner);
        $editor = $this->member($community, 'editor');
        $fan = $this->member($community);
        $base = "/c/{$community->slug}/roles";

        // Редактор не може дати права розглядати заявки — у нього їх немає.
        $this->actingAs($editor)->postJson($base, ['name' => 'Вахтер', 'permissions' => ['review_requests']])->assertForbidden();
        $mine = $this->actingAs($editor)->getJson($base)->assertOk()->json('permissions');
        $this->assertFalse(collect($mine)->firstWhere('key', 'review_requests')['grantable']);
        $this->assertTrue(collect($mine)->firstWhere('key', 'announce')['grantable']);

        $gate = $this->actingAs($owner)->postJson($base, ['name' => 'Вахтер', 'permissions' => ['review_requests']])->assertOk()->json('role.id');
        // Роль сильніша за редактора — він її не змінить, не видасть і не видалить.
        $this->actingAs($editor)->putJson("{$base}/{$gate}", ['name' => 'Інше'])->assertForbidden();
        $this->actingAs($editor)->postJson("{$base}/{$gate}/assign", ['user_id' => $fan->id, 'on' => true])->assertForbidden();
        $this->actingAs($editor)->deleteJson("{$base}/{$gate}")->assertForbidden();

        // «На вибір» із правами не буває: права вмикають — вибір вимикається, сам не обереш.
        $open = $this->actingAs($owner)->postJson($base, ['name' => 'Новачок'])->assertOk()->assertJsonPath('role.self_assign', true)->json('role.id');
        $this->actingAs($owner)->putJson("{$base}/{$open}", ['permissions' => ['announce']])->assertOk()
            ->assertJsonPath('role.self_assign', false)->assertJsonPath('role.permissions', ['announce']);
        $this->assertDatabaseHas('community_logs', ['action' => 'role.update']);
        $this->actingAs($fan)->putJson("{$base}/mine", ['role_ids' => [$open]])->assertOk()->assertJsonPath('role_ids', []);
        // Застосунок: той самий шлях через міст.
        $this->assertTrue(collect(app('router')->getRoutes()->getRoutes())->contains(fn ($r) => $r->uri() === 'api/v1/site/c/{community}/roles/{role}' && in_array('PUT', $r->methods(), true)));
    }

    public function test_role_reviews_join_requests(): void
    {
        $owner = User::factory()->create();
        $community = $this->community($owner, Community::PRIVACY_CLOSED);
        $gatekeeper = $this->member($community);
        $applicant = User::factory()->create();
        CommunityMember::query()->create(['community_id' => $community->id, 'user_id' => $applicant->id, 'role' => 'member', 'status' => CommunityMember::STATUS_PENDING]);
        $base = "/c/{$community->slug}";

        $this->actingAs($gatekeeper)->post("{$base}/members/{$applicant->username}/approve")->assertForbidden();
        $role = $this->actingAs($owner)->postJson("{$base}/roles", ['name' => 'Вахтер', 'permissions' => ['review_requests']])->json('role.id');
        $this->actingAs($owner)->postJson("{$base}/roles/{$role}/assign", ['user_id' => $gatekeeper->id, 'on' => true])->assertOk();

        $this->actingAs($gatekeeper)->get("{$base}/members?tab=requests")->assertOk()
            ->assertInertia(fn ($page) => $page->where('canReview', true)->where('isAdmin', false));
        $this->actingAs($gatekeeper)->post("{$base}/members/{$applicant->username}/approve")->assertRedirect();
        $this->assertTrue($community->membershipFor($applicant)->isActive());
        // Керувати ролями учасників він усе одно не може.
        $this->actingAs($gatekeeper)->patch("{$base}/members/{$applicant->username}", ['role' => 'editor'])->assertForbidden();
    }
}
