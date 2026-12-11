<?php

namespace Tests\Feature;

use App\Models\GtaServer;
use App\Models\PlayedPlace;
use App\Models\RpCharacter;
use App\Models\ServerPlayer;
use App\Models\User;
use App\Services\Achievements;
use App\Services\Ai\AiClient;
use App\Services\Auth\ApiTokens;
use App\Services\Servers\ServerOAuth;
use App\Services\Servers\ServerQuests;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ServerOwnerToolsTest extends TestCase
{
    use RefreshDatabase;

    private function server(User $owner): GtaServer
    {
        $server = GtaServer::query()->create([
            'slug' => 'nova-rp', 'name' => 'Nova RP', 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $server->forceFill(['owner_id' => $owner->id])->save();

        return $server;
    }

    public function test_whitelist_application_decision_and_server_check(): void
    {
        $owner = User::factory()->create();
        $player = User::factory()->create();
        $server = $this->server($owner);
        [$client, $secret] = app(ServerOAuth::class)->createClient($server, $owner, 'Nova', ['https://nova.example/cb']);

        $this->actingAs($player)->postJson(route('servers.whitelist.apply', $server), ['character_name' => 'Tony', 'answers' => []])->assertInvalid(['whitelist']);
        $this->actingAs($player)->postJson(route('servers.whitelist.settings', $server), ['open' => true, 'questions' => ['Що таке RP?']])->assertInvalid(['whitelist']);
        $this->actingAs($owner)->postJson(route('servers.whitelist.settings', $server), ['open' => true, 'questions' => ['Що таке RP?', 'Що таке MG?']])->assertOk();

        $this->actingAs($player)->postJson(route('servers.whitelist.apply', $server), ['character_name' => 'Tony Moretti', 'answers' => ['Рольова гра']])->assertInvalid(['whitelist']);
        $this->actingAs($player)->postJson(route('servers.whitelist.apply', $server), ['character_name' => 'Tony Moretti', 'answers' => ['Рольова гра', 'Метагейм']])->assertCreated();
        $this->assertSame(1, $owner->notifications()->count());
        $this->actingAs($player)->postJson(route('servers.whitelist.apply', $server), ['character_name' => 'Tony', 'answers' => ['a', 'b']])->assertInvalid(['whitelist']);
        $this->actingAs($player)->getJson(route('servers.community', $server))->assertJsonPath('whitelist.mine.status', 'pending')->assertJsonPath('whitelist.gc_id', $player->id);
        $this->actingAs($owner)->getJson(route('lobby.now'))->assertJsonPath('server_hub.0.kind', 'owner')->assertJsonPath('server_hub.0.whitelist', 1);

        // Сервер перевіряє статус за GC ID.
        $this->withBasicAuth($client->client_id, $secret)->getJson("/api/oauth/server/whitelist/{$player->id}")->assertJsonPath('status', 'pending');
        $this->withBasicAuth($client->client_id, 'wrong')->getJson("/api/oauth/server/whitelist/{$player->id}")->assertStatus(401);

        $this->withoutVite();
        $this->actingAs($player)->get(route('servers.manage', $server))->assertForbidden();
        $app = null;
        $this->actingAs($owner)->get(route('servers.manage', $server).'?tab=whitelist')->assertOk()->assertInertia(function (Assert $page) use (&$app) {
            $page->component('servers/manage')->where('tab', 'whitelist')->where('whitelist.pending', 1)->where('whitelist.apps.0.answers.1.a', 'Метагейм')->has('analytics.days');
            $app = $page->toArray()['props']['whitelist']['apps'][0]['id'];
        });
        $this->actingAs($owner)->postJson(route('servers.whitelist.decide', [$server, $app]), ['approve' => true, 'note' => 'Ласкаво просимо'])->assertOk();
        $this->assertSame(1, $player->notifications()->count());
        $this->withBasicAuth($client->client_id, $secret)->getJson("/api/oauth/server/whitelist/{$player->id}")->assertJsonPath('status', 'approved');
        $this->actingAs($player)->getJson(route('lobby.now'))->assertJsonPath('server_hub.0.kind', 'whitelist')->assertJsonPath('server_hub.0.status', 'approved');

        // Міст застосунку.
        $token = app(ApiTokens::class)->issue($owner, 'android');
        $this->withToken($token)->getJson('/api/v1/site/servers/nova-rp/manage')->assertOk()->assertJsonPath('whitelist.apps.0.status', 'approved');
    }

    public function test_quests_streak_code_server_rewards_and_xp(): void
    {
        $owner = User::factory()->create();
        $player = User::factory()->create();
        $server = $this->server($owner);
        PlayedPlace::query()->create(['user_id' => $player->id, 'kind' => PlayedPlace::SERVER, 'subject_id' => $server->id]);
        ServerPlayer::query()->create(['gta_server_id' => $server->id, 'user_id' => $player->id, 'nickname' => 'Tony', 'verified_at' => now()]);
        [$client, $secret] = app(ServerOAuth::class)->createClient($server, $owner, 'Nova', ['https://nova.example/cb']);

        $this->actingAs($player)->postJson(route('servers.quests.store', $server), ['title' => 'x', 'kind' => 'code', 'code' => 'abcd'])->assertInvalid(['quest']);
        $streak = $this->actingAs($owner)->postJson(route('servers.quests.store', $server), ['title' => 'Три дні поспіль', 'kind' => 'streak', 'target' => 3, 'xp' => 30])->assertCreated()->json('id');
        $code = $this->actingAs($owner)->postJson(route('servers.quests.store', $server), ['title' => 'Пасхалка в порту', 'kind' => 'code', 'code' => 'Golden-Duck', 'xp' => 15, 'reward' => '$5000'])->assertCreated()->json('id');
        $job = $this->actingAs($owner)->postJson(route('servers.quests.store', $server), ['title' => '10 рейсів далекобійником', 'kind' => 'server', 'target' => 10, 'reward' => 'Тягач'])->assertCreated()->json('id');
        $this->actingAs($player)->getJson(route('lobby.now'))->assertJsonPath('server_hub.0.kind', 'quest');

        // Пасхалка: неправильний код — ні, правильний (регістр не важливий) — так, повтор — ні.
        $this->actingAs($player)->postJson(route('servers.quests.code', [$server, $code]), ['code' => 'duck'])->assertJsonPath('ok', false);
        $this->actingAs($player)->postJson(route('servers.quests.code', [$server, $code]), ['code' => ' golden-duck '])->assertJsonPath('ok', true);
        $this->actingAs($player)->postJson(route('servers.quests.code', [$server, $code]), ['code' => 'golden-duck'])->assertInvalid(['quest']);

        // «Днів поспіль» тікає від онлайну через sync — раз на добу; пропуск дня скидає серію.
        $sync = fn () => $this->withBasicAuth($client->client_id, $secret)->postJson('/api/oauth/server/sync', ['online' => 5, 'players' => [['user_id' => $player->id]]])->assertOk();
        $sync();
        $sync();
        Carbon::setTestNow(now()->addDay());
        $sync();
        Carbon::setTestNow(now()->addDays(2));
        $sync();
        $this->actingAs($player)->getJson(route('servers.community', $server))->assertJsonPath('quests', fn ($q) => collect($q)->firstWhere('id', $streak)['progress'] === 1);
        Carbon::setTestNow(now()->addDay());
        $sync();
        Carbon::setTestNow(now()->addDay());
        $sync();
        $this->actingAs($player)->getJson(route('servers.community', $server))->assertJsonPath('quests', fn ($q) => collect($q)->firstWhere('id', $streak)['completed'] === true);
        Carbon::setTestNow();

        // Квест сервера: прогрес і виконання через API; чужий гравець — відмова.
        $this->withBasicAuth($client->client_id, $secret)->postJson("/api/oauth/server/quests/{$job}/progress", ['user_id' => $owner->id])->assertInvalid(['quest']);
        $this->withBasicAuth($client->client_id, $secret)->postJson("/api/oauth/server/quests/{$job}/progress", ['user_id' => $player->id])->assertJsonPath('progress', 1);
        $this->withBasicAuth($client->client_id, $secret)->postJson("/api/oauth/server/quests/{$job}/progress", ['user_id' => $player->id, 'progress' => 10])->assertJsonPath('completed', true);

        // Нагороди: черга → видача → черга порожня.
        $rewards = $this->withBasicAuth($client->client_id, $secret)->getJson('/api/oauth/server/quests/rewards')->assertJsonCount(2, 'rewards')->json('rewards');
        foreach ($rewards as $r) {
            $this->withBasicAuth($client->client_id, $secret)->postJson("/api/oauth/server/quests/rewards/{$r['id']}/ack")->assertJsonPath('ok', true);
        }
        $this->withBasicAuth($client->client_id, $secret)->getJson('/api/oauth/server/quests/rewards')->assertJsonCount(0, 'rewards');

        // XP GameCon: 30 + 15 + 20.
        $this->assertSame(65, app(ServerQuests::class)->totalXp($player));
        $this->assertIsArray(app(Achievements::class)->for($player));

        $this->withoutVite();
        $this->actingAs($owner)->get(route('servers.manage', $server))->assertInertia(fn (Assert $page) => $page->where('quests', fn ($q) => collect($q)->firstWhere('id', $job)['done'] === 1));
        $this->actingAs($owner)->postJson(route('servers.quests.toggle', [$server, $job]), ['active' => false])->assertOk();
        $this->actingAs($player)->getJson(route('servers.community', $server))->assertJsonCount(2, 'quests');
    }

    public function test_ai_backstory_draft_and_save(): void
    {
        $owner = User::factory()->create();
        $player = User::factory()->create();
        $server = $this->server($owner);
        $server->forceFill(['whitelist_questions' => ['Звідки персонаж?']])->save();
        $character = RpCharacter::query()->create(['user_id' => $player->id, 'gta_server_id' => $server->id, 'name' => 'Tony Moretti', 'status' => 'active']);
        $this->mock(AiClient::class, fn ($m) => $m->shouldReceive('complete')->once()->andReturn('```json {"bio":"Механік з Палето","story":"Тоні виріс біля доків..."} ```')
            ->shouldReceive('proofread')->twice()->andReturnArg(0));

        $this->actingAs($player)->postJson(route('servers.backstory', $server), ['name' => 'Tony Moretti', 'age' => 31, 'traits' => 'Спокійний', 'answers' => ['Палето-Бей']])
            ->assertOk()->assertJsonPath('bio', 'Механік з Палето')->assertJsonPath('story', 'Тоні виріс біля доків...');
        $this->actingAs($owner)->postJson(route('servers.backstory.save', $server), ['character_id' => $character->id, 'story' => 'x'])->assertInvalid(['character']);
        $this->actingAs($player)->postJson(route('servers.backstory.save', $server), ['character_id' => $character->id, 'bio' => 'Механік', 'story' => 'Тоні виріс біля доків, правлено.'])->assertOk();
        $this->assertSame('Тоні виріс біля доків, правлено.', $character->fresh()->story);
        $this->actingAs($player)->getJson(route('servers.community', $server))->assertJsonPath('characters.0.name', 'Tony Moretti')->assertJsonPath('backstory', true);
    }
}
