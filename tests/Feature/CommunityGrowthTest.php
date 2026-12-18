<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\User;
use App\Services\Communities\CommunityChannels;
use App\Services\Communities\InviteSeasons;
use App\Services\CommunityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Група 15C: ролі й онбординг, перенесення з Discord, сезони запрошень, статистика, партнерства. */
class CommunityGrowthTest extends TestCase
{
    use RefreshDatabase;

    private function community(User $owner, string $name = 'Нічні рейди'): Community
    {
        return app(CommunityService::class)->create($owner, ['name' => $name, 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
    }

    public function test_roles_and_onboarding(): void
    {
        [$owner, $alice, $stranger] = User::factory()->count(3)->create();
        $community = $this->community($owner);
        $this->actingAs($alice)->post(route('communities.join', $community))->assertRedirect();
        $base = "/c/{$community->slug}/roles";

        $this->actingAs($alice)->postJson($base, ['name' => 'Снайпер'])->assertForbidden();
        $sniper = $this->actingAs($owner)->postJson($base, ['name' => 'Снайпер', 'color' => '#ff5500'])->assertOk()->json('role.id');
        $staff = $this->actingAs($owner)->postJson($base, ['name' => 'Ветеран', 'self_assign' => false])->assertOk()->json('role.id');
        $this->actingAs($owner)->postJson($base, ['name' => 'Снайпер'])->assertStatus(422);
        $this->assertDatabaseHas('community_logs', ['action' => 'role.create']);

        $this->actingAs($stranger)->getJson($base)->assertForbidden();
        $this->actingAs($alice)->getJson($base)->assertOk()->assertJsonPath('onboarding', true)->assertJsonCount(2, 'roles');

        // Роль, яку видає лише керівник, сам не обереш.
        $this->actingAs($alice)->putJson("{$base}/mine", ['role_ids' => [$sniper, $staff]])->assertOk()->assertJsonPath('role_ids', [$sniper]);
        $state = $this->actingAs($alice)->getJson($base)->assertOk()->assertJsonPath('onboarding', false);
        $this->assertTrue(collect($state->json('roles'))->firstWhere('id', $sniper)['mine']);

        $this->actingAs($owner)->postJson("{$base}/{$staff}/assign", ['user_id' => $alice->id, 'on' => true])->assertOk();
        $this->assertDatabaseHas('community_role_user', ['community_role_id' => $staff, 'user_id' => $alice->id]);
        // Свій вибір не забирає ролі, видані керівником.
        $this->actingAs($alice)->putJson("{$base}/mine", ['role_ids' => []])->assertOk();
        $this->assertDatabaseHas('community_role_user', ['community_role_id' => $staff, 'user_id' => $alice->id]);
        $this->assertDatabaseMissing('community_role_user', ['community_role_id' => $sniper, 'user_id' => $alice->id]);

        $this->actingAs($owner)->deleteJson("{$base}/{$sniper}")->assertOk();
        $this->assertDatabaseMissing('community_roles', ['id' => $sniper]);
    }

    public function test_invite_season_board_badge_and_explore(): void
    {
        [$a, $b] = [User::factory()->create(), User::factory()->create()];
        $first = $this->community($a, 'Перша');
        $second = $this->community($b, 'Друга');
        $lastMonth = now()->subMonthNoOverflow()->startOfMonth()->addDays(3);
        foreach ([[$first, 3], [$second, 1]] as [$community, $n]) {
            foreach (User::factory()->count($n)->create() as $user) {
                CommunityMember::query()->create(['community_id' => $community->id, 'user_id' => $user->id, 'role' => 'member', 'status' => CommunityMember::STATUS_ACTIVE])
                    ->forceFill(['created_at' => $lastMonth, 'points' => 5])->save();
            }
        }
        // Неактивний новачок не рахується.
        CommunityMember::query()->create(['community_id' => $second->id, 'user_id' => User::factory()->create()->id, 'role' => 'member', 'status' => CommunityMember::STATUS_ACTIVE])->forceFill(['created_at' => $lastMonth])->save();

        $winners = $this->actingAs($a)->getJson('/community-season')->assertOk()->json('winners');
        $this->assertSame([$first->id, $second->id], array_column(array_column($winners, 'community'), 'id'));
        $this->assertSame([3, 1], array_column($winners, 'count'));
        $this->assertSame(InviteSeasons::BADGES[1], app(InviteSeasons::class)->badge($first));
        $this->actingAs($a)->getJson('/api/v1/site/community-season')->assertUnauthorized();
    }

    public function test_insights_tips_for_managers_only(): void
    {
        [$owner, $alice] = User::factory()->count(2)->create();
        $community = $this->community($owner);
        $this->actingAs($alice)->post(route('communities.join', $community))->assertRedirect();
        $this->actingAs($alice)->getJson("/c/{$community->slug}/insights")->assertForbidden();
        $data = $this->actingAs($owner)->getJson("/c/{$community->slug}/insights")->assertOk()->json();
        $this->assertSame(2, $data['numbers']['members']);
        $this->assertCount(14, $data['joins']);
        $keys = array_column($data['tips'], 'key');
        $this->assertContains('events', $keys);
        $this->assertContains('roles', $keys);
    }

    public function test_partnership_flow_with_mutual_announcements(): void
    {
        Notification::fake();
        [$a, $b] = [User::factory()->create(), User::factory()->create()];
        $one = $this->community($a, 'Перша');
        $two = $this->community($b, 'Друга');
        app(CommunityChannels::class);
        $this->actingAs($a)->postJson("/c/{$one->slug}/partners", ['slug' => $one->slug])->assertStatus(422);
        $this->actingAs($a)->postJson("/c/{$one->slug}/partners", ['slug' => 'https://gamecon.online/c/'.$two->slug])->assertOk();
        $this->actingAs($a)->postJson("/c/{$one->slug}/partners", ['slug' => $two->slug])->assertStatus(422);
        $id = $this->actingAs($b)->getJson("/c/{$two->slug}/partners")->assertOk()->json('incoming.0.id');
        $this->actingAs($a)->postJson("/c/{$one->slug}/partners/{$id}/accept")->assertForbidden();
        $this->actingAs($b)->postJson("/c/{$two->slug}/partners/{$id}/accept")->assertOk();
        $this->actingAs($b)->post("/c/{$two->slug}/events", ['title' => 'Спільний турнір', 'starts_at' => now()->addDays(2)->toIso8601String()])->assertRedirect();

        $state = $this->actingAs($a)->getJson("/c/{$one->slug}/partners")->assertOk();
        $this->assertSame($two->id, $state->json('partners.0.community.id'));
        $this->assertSame('Спільний турнір', $state->json('events.0.title'));
        $this->assertDatabaseHas('community_logs', ['action' => 'partner.accept', 'community_id' => $two->id]);

        $this->actingAs($b)->deleteJson("/c/{$two->slug}/partners/{$id}")->assertOk();
        $this->assertDatabaseCount('community_partners', 0);
    }
}
