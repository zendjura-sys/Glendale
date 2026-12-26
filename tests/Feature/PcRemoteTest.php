<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class PcRemoteTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/site/pc/remote';

    private string $pc = '0f8fad5b-d9cb-469f-a165-70867728950e';

    private function person(): User
    {
        $user = User::factory()->create();
        $this->as($user)->putJson('/api/v1/site/pc/library', ['games' => [
            ['launcher' => 'steam', 'key' => '730', 'title' => 'Counter-Strike 2'],
            ['launcher' => 'custom', 'key' => 'a1', 'title' => 'Моя гра'],
        ]])->assertOk();

        return $user;
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken(app(ApiTokens::class)->issue($user, 'x'));
    }

    /** @param  list<string>|null  $games */
    private function beat(?array $games = null, ?string $device = null): mixed
    {
        return $this->postJson(self::URL.'/beat', ['device' => $device ?? $this->pc, 'name' => 'ДЕСКТОП', ...($games === null ? [] : ['games' => $games])])->assertOk();
    }

    public function test_phone_starts_a_game_once_and_sees_the_answer(): void
    {
        Game::query()->create(['slug' => 'cs2', 'name' => 'Counter-Strike 2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $me = $this->person();
        $this->getJson(self::URL)->assertOk()->assertJsonCount(0, 'devices');
        $this->beat()->assertJsonPath('need_games', true);
        $this->beat(['steam:730', 'custom:a1'])->assertJsonPath('need_games', false)->assertJsonPath('command', null);
        $this->getJson(self::URL.'?slug=cs2')->assertJsonPath('devices.0.online', true)->assertJsonPath('devices.0.games', [['id' => 'steam:730', 'title' => 'Counter-Strike 2', 'slug' => 'cs2']]);

        $id = $this->postJson(self::URL.'/launch', ['device' => $this->pc, 'game' => 'steam:730'])->assertOk()->assertJsonPath('status', 'waiting')->json('id');
        // Подвійне натискання — та сама команда.
        $this->postJson(self::URL.'/launch', ['device' => $this->pc, 'game' => 'steam:730'])->assertJsonPath('id', $id);
        $this->beat()->assertJsonPath('command', ['id' => $id, 'game' => 'steam:730']);
        $this->beat()->assertJsonPath('command', null);
        $this->getJson(self::URL."/commands/$id")->assertJsonPath('status', 'taken');
        $this->postJson(self::URL."/commands/$id", ['device' => $this->pc, 'status' => 'started'])->assertOk();
        $this->getJson(self::URL."/commands/$id")->assertJsonPath('status', 'started');

        // Дозвіл на ПК вимкнули.
        $this->deleteJson(self::URL.'/'.$this->pc)->assertOk();
        $this->getJson(self::URL)->assertJsonCount(0, 'devices');
        $this->as($me)->postJson(self::URL.'/launch', ['device' => $this->pc, 'game' => 'steam:730'])->assertJsonValidationErrors('device');
    }

    public function test_stale_command_foreign_account_and_unknown_game_do_not_run(): void
    {
        $me = $this->person();
        $this->beat(['steam:730']);
        $this->postJson(self::URL.'/launch', ['device' => $this->pc, 'game' => 'custom:a1'])->assertJsonValidationErrors('game');
        $id = $this->postJson(self::URL.'/launch', ['device' => $this->pc, 'game' => 'steam:730'])->json('id');

        $other = $this->person();
        $this->getJson(self::URL)->assertJsonCount(0, 'devices');
        $this->getJson(self::URL."/commands/$id")->assertJsonPath('status', 'silent');
        $this->postJson(self::URL.'/launch', ['device' => $this->pc, 'game' => 'steam:730'])->assertJsonValidationErrors('device');
        $this->beat(['steam:730'])->assertJsonPath('command', null);

        // ПК повернувся в мережу пізніше: команда вже не діє.
        $this->travel(25)->seconds();
        $this->as($me)->getJson(self::URL)->assertJsonPath('devices.0.online', false);
        $this->beat()->assertJsonPath('command', null);
        $this->getJson(self::URL."/commands/$id")->assertJsonPath('status', 'silent');
        $this->assertNotSame($me->id, $other->id);
    }

    public function test_two_computers_get_their_own_commands_and_plugin_switches_it_off(): void
    {
        $this->person();
        $second = (string) Str::uuid();
        $this->beat(['steam:730']);
        $this->beat(['steam:730', 'custom:a1'], $second);
        $this->getJson(self::URL)->assertJsonCount(2, 'devices');
        $this->postJson(self::URL.'/launch', ['device' => $second, 'game' => 'steam:730'])->assertOk();
        $this->beat()->assertJsonPath('command', null);
        $this->beat(null, $second)->assertJsonPath('command.game', 'steam:730');

        app(Plugins::class)->set('pc_remote', false);
        $this->getJson(self::URL)->assertNotFound();
    }
}
