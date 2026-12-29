<?php

namespace Tests\Feature;

use App\Models\FamilyMember;
use App\Models\FamilyShift;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\User;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FamilyWidgetTest extends TestCase
{
    use RefreshDatabase;

    private function token(User $user): string
    {
        return (string) $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'password', 'device' => 'Test'])
            ->assertOk()->json('token');
    }

    public function test_widget_shows_own_money_rank_and_rating_per_family(): void
    {
        $server = GtaServer::query()->create([
            'slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $leader = User::factory()->create();
        $family = app(FamilyService::class)->create($leader, [
            'server_id' => $server->id, 'name' => 'Scaletta Family', 'tag' => 'SCL',
            'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001',
        ]);
        $user = User::factory()->create();
        $member = $family->members()->create([
            'user_id' => $user->id, 'rp_nickname' => 'Tony_Moretti', 'static_id' => '20002',
            'rank' => 3, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now(),
        ]);
        $member->forceFill(['balance' => 150_000])->save();
        // Моя зміна йде зараз — віджет показує, до котрої.
        FamilyShift::query()->create(['family_id' => $family->id, 'member_id' => $member->id, 'title' => 'Патруль', 'starts_at' => now()->subHour(), 'ends_at' => now()->addHour()]);

        $this->withToken($this->token($user))->getJson('/api/v1/me/family-widget')
            ->assertOk()
            ->assertJsonPath('families.0.family.tag', 'SCL')
            ->assertJsonPath('families.0.member.display', 'Tony_Moretti [20002]')
            ->assertJsonPath('families.0.balance', 150_000)
            ->assertJsonPath('families.0.treasury', null)
            ->assertJsonPath('families.0.rating.of', 2)
            ->assertJsonPath('families.0.shift.title', 'Патруль')
            ->assertJsonPath('families.0.shift.active', true);

        // Лідер бачить і казну.
        $this->withToken($this->token($leader))->getJson('/api/v1/me/family-widget')
            ->assertJsonPath('families.0.treasury', 0);

        $this->withToken($this->token(User::factory()->create()))->getJson('/api/v1/me/family-widget')->assertJsonCount(0, 'families');
    }

    public function test_widget_counts_online_members_and_unread_family_chat(): void
    {
        $server = GtaServer::query()->create(['slug' => 'w-rp', 'name' => 'W RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $leader = User::factory()->create();
        $family = app(FamilyService::class)->create($leader, ['server_id' => $server->id, 'name' => 'Online', 'tag' => 'ONL', 'rp_nickname' => 'On_Line', 'static_id' => '1']);
        $conversation = app(FamilyChat::class)->ensure($family->fresh());
        $friend = User::factory()->create(['last_seen_at' => now()]);
        $ghost = User::factory()->create(['last_seen_at' => now()]);
        $ghost->mergePref(['presence' => 'invisible']);
        $ghost->save();
        foreach ([[$friend, '2'], [$ghost, '3']] as [$u, $id]) {
            $family->members()->create(['user_id' => $u->id, 'rp_nickname' => 'M_'.$id, 'static_id' => $id, 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
        }
        $conversation->participants()->create(['user_id' => $friend->id, 'role' => 'member']);
        Message::query()->create(['conversation_id' => $conversation->id, 'user_id' => $friend->id, 'type' => Message::TYPE_TEXT, 'body' => 'збір о 20:00']);
        Message::query()->create(['conversation_id' => $conversation->id, 'user_id' => $leader->id, 'type' => Message::TYPE_TEXT, 'body' => 'ок']);

        // Сам лідер щойно зайшов (токен), друг онлайн, «невидимку» не рахуємо; своє повідомлення — не нове.
        $this->withToken($this->token($leader))->getJson('/api/v1/me/family-widget')
            ->assertOk()->assertJsonPath('families.0.online', 2)->assertJsonPath('families.0.unread', 1);
    }
}
