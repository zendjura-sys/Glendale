<?php

namespace Tests\Feature;

use App\Models\BotLink;
use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityMember;
use App\Models\CommunityWikiPage;
use App\Models\User;
use App\Services\Communities\CommunityChannels;
use App\Services\Communities\InviteSeasons;
use App\Services\CommunityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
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

    public function test_discord_import_copies_channels_roles_and_pins_once(): void
    {
        config(['services.discord.bot_token' => 'test-token', 'services.discord.client_id' => '1', 'services.discord.api_url' => 'https://discord.test/api']);
        $owner = User::factory()->create();
        $community = $this->community($owner);
        $url = "/c/{$community->slug}/discord/import";
        $this->actingAs($owner)->postJson($url)->assertStatus(422);

        BotLink::query()->create(['platform' => BotLink::DISCORD, 'owner_type' => 'community', 'owner_id' => $community->id, 'guild_id' => '77', 'title' => 'Сервер', 'linked_by' => $owner->id]);
        Http::fake([
            'discord.test/api/v10/guilds/77/channels' => Http::response([
                ['id' => '1', 'type' => 4, 'name' => 'Ігри', 'position' => 0],
                ['id' => '2', 'type' => 0, 'name' => 'тімейти', 'parent_id' => '1', 'position' => 1, 'topic' => 'Шукаємо склад'],
                ['id' => '3', 'type' => 2, 'name' => 'Голос CS2', 'parent_id' => '1', 'position' => 2],
                ['id' => '4', 'type' => 13, 'name' => 'сцена', 'position' => 3],
            ]),
            'discord.test/api/v10/guilds/77/roles' => Http::response([
                ['id' => '9', 'name' => '@everyone', 'color' => 0, 'position' => 0],
                ['id' => '10', 'name' => 'Модератор', 'color' => 16711680, 'position' => 2],
                ['id' => '11', 'name' => 'Бот', 'managed' => true, 'position' => 1],
            ]),
            'discord.test/api/v10/channels/2/pins' => Http::response([['content' => 'Правило: без токсичності', 'author' => ['username' => 'admin'], 'timestamp' => '2026-01-01T00:00:00Z']]),
            'discord.test/*' => Http::response([]),
        ]);

        $this->actingAs($owner)->postJson($url)->assertOk()
            ->assertJsonPath('done.categories', 1)->assertJsonPath('done.channels', 2)->assertJsonPath('done.roles', 1)->assertJsonPath('done.pins', 1);
        $channel = CommunityChannel::query()->where('community_id', $community->id)->where('name', 'тімейти')->firstOrFail();
        $this->assertSame('Шукаємо склад', $channel->topic);
        $this->assertNotNull($channel->category_id);
        $this->assertSame(CommunityChannel::VOICE, CommunityChannel::query()->where('name', 'Голос CS2')->value('type'));
        $this->assertDatabaseHas('community_roles', ['community_id' => $community->id, 'name' => 'Модератор', 'color' => '#ff0000', 'self_assign' => false]);
        $this->assertStringContainsString('без токсичності', (string) CommunityWikiPage::query()->where('community_id', $community->id)->value('body'));
        $this->assertDatabaseHas('community_logs', ['action' => 'discord.import']);

        // Повтор нічого не дублює.
        $this->actingAs($owner)->postJson($url)->assertOk()->assertJsonPath('done.channels', 0)->assertJsonPath('done.roles', 0);
        $this->assertSame(1, $community->channelCategories()->where('name', 'Ігри')->count());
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
