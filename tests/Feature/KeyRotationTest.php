<?php

namespace Tests\Feature;

use App\Models\DeveloperApp;
use App\Models\User;
use App\Services\Developer\OAuthServer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Ротація ключів застосунку: старий ключ діє в перехідний період і вимикається вчасно. */
class KeyRotationTest extends TestCase
{
    use RefreshDatabase;

    private const OLD_BOT = 'gcb_1_old';

    private function app(User $owner): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => $owner->id, 'name' => 'Бот', 'client_id' => Str::random(24), 'client_secret' => hash('sha256', 'old'),
            'public_key' => Str::random(32), 'confidential' => true, 'redirect_uris' => ['https://example.com/cb'], 'scopes' => ['profile'],
            'bot_enabled' => true, 'bot_token' => hash('sha256', self::OLD_BOT),
        ]);
    }

    public function test_old_keys_work_only_during_grace_period(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $oauth = app(OAuthServer::class);

        $secret = $this->actingAs($owner)->post("/developers/apps/{$app->id}/rotate", ['what' => 'secret', 'grace' => 24])
            ->assertSessionHasNoErrors()->getSession()->get('developer_reveal')['client_secret'];
        $token = $this->post("/developers/apps/{$app->id}/rotate", ['what' => 'bot', 'grace' => 24])
            ->getSession()->get('developer_reveal')['bot_token'];

        foreach (['old', $secret] as $value) {
            $this->assertNotNull($oauth->client($app->client_id, $value));
        }
        foreach ([self::OLD_BOT, $token] as $value) {
            $this->assertSame($app->id, $oauth->appByKey($value)?->id);
        }
        $this->assertNull($oauth->client($app->client_id, 'wrong'));

        // Портал показує строк, але не самі хеші старих ключів.
        $this->get('/developers')->assertInertia(fn ($page) => $page
            ->where('apps.0.previous_secret_until', fn ($at) => $at !== null)
            ->where('apps.0.previous_bot_until', fn ($at) => $at !== null)
            ->missing('apps.0.previous_client_secret')->missing('apps.0.previous_bot_token'));
        $this->assertArrayNotHasKey('previous_client_secret', $app->fresh()->toArray());
        $this->assertArrayNotHasKey('previous_bot_token', $app->fresh()->toArray());

        $this->travel(25)->hours();
        $this->assertNull($oauth->client($app->client_id, 'old'));
        $this->assertNull($oauth->appByKey(self::OLD_BOT));
        $this->assertNotNull($oauth->client($app->client_id, $secret));
        $this->assertNotNull($oauth->appByKey($token));
    }

    public function test_old_keys_can_be_switched_off_at_once(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $oauth = app(OAuthServer::class);

        // Без перехідного періоду старий секрет не діє одразу.
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/rotate", ['what' => 'secret'])->assertSessionHasNoErrors();
        $this->assertNull($oauth->client($app->client_id, 'old'));

        // З періодом — діє, поки власник не вимкне; чужий вимкнути не може.
        $this->post("/developers/apps/{$app->id}/rotate", ['what' => 'bot', 'grace' => 168])->assertSessionHasNoErrors();
        $this->actingAs(User::factory()->create())->post("/developers/apps/{$app->id}/rotate/expire", ['what' => 'bot'])->assertStatus(404);
        $this->assertNotNull($oauth->appByKey(self::OLD_BOT));
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/rotate/expire", ['what' => 'bot'])->assertSessionHasNoErrors();
        $this->assertNull($oauth->appByKey(self::OLD_BOT));

        $this->post("/developers/apps/{$app->id}/rotate", ['what' => 'secret', 'grace' => 5])->assertSessionHasErrors('grace');
    }
}
