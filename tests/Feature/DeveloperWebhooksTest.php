<?php

namespace Tests\Feature;

use App\Models\DeveloperApp;
use App\Models\DeveloperWebhookDelivery;
use App\Models\Post;
use App\Models\User;
use App\Services\Developer\DeveloperWebhooks;
use App\Services\Developer\OAuthServer;
use App\Support\Net\PublicUrl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Група 16: вебхуки застосунків розробників (підпис, події, журнал) і ліміт запитів від адміна. */
class DeveloperWebhooksTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // DNS у тестах: hooks.example.com — публічна адреса, усе інше — нікуди.
        $this->app->instance(PublicUrl::class, new PublicUrl(fn (string $host) => $host === 'hooks.example.com' ? ['93.184.216.34'] : []));
    }

    private function app(User $owner): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => $owner->id, 'name' => 'Бот клану', 'client_id' => Str::random(24), 'client_secret' => hash('sha256', 'x'),
            'public_key' => Str::random(32), 'confidential' => true, 'redirect_uris' => ['https://hooks.example.com/cb'], 'scopes' => ['profile', 'posts:read'],
        ]);
    }

    public function test_owner_sets_webhook_gets_secret_and_signed_test_call(): void
    {
        Http::fake(['hooks.example.com/*' => Http::response('ok')]);
        $owner = User::factory()->create();
        $app = $this->app($owner);

        // Лише публічний https.
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/webhook", ['url' => 'https://127.0.0.1/hook', 'events' => ['app.authorized']])->assertSessionHasErrors('url');
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/webhook", ['url' => 'http://hooks.example.com/gc', 'events' => []])->assertSessionHasErrors('url');

        $this->actingAs($owner)->put("/developers/apps/{$app->id}/webhook", ['url' => 'https://hooks.example.com/gc', 'events' => ['app.authorized', 'post.created']])
            ->assertSessionHas('developer_reveal');
        $secret = session('developer_reveal')['webhook_secret'];
        $this->assertStringStartsWith('whsec_', $secret);
        $app->refresh();
        $this->assertSame($secret, $app->webhook_secret);

        // Чужий застосунок недоступний.
        $this->actingAs(User::factory()->create())->post("/developers/apps/{$app->id}/webhook/test")->assertNotFound();

        $this->actingAs($owner)->post("/developers/apps/{$app->id}/webhook/test")->assertSessionHas('success');
        Http::assertSent(function (HttpRequest $request) use ($secret) {
            $expected = 'sha256='.DeveloperWebhooks::sign($secret, $request->header('X-GameCon-Timestamp')[0], $request->body());

            return $request->url() === 'https://hooks.example.com/gc'
                && $request->header('X-GameCon-Event')[0] === 'webhook.test'
                && hash_equals($expected, $request->header('X-GameCon-Signature')[0]);
        });
        $delivery = DeveloperWebhookDelivery::query()->where('developer_app_id', $app->id)->sole();
        $this->assertSame(DeveloperWebhookDelivery::STATUS_OK, $delivery->status);
        $this->assertSame(200, $delivery->response_code);
    }

    public function test_events_reach_only_subscribed_apps_and_failures_are_logged(): void
    {
        Http::fake(['hooks.example.com/*' => Http::response('nope', 500)]);
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $app->forceFill(['webhook_url' => 'https://hooks.example.com/gc', 'webhook_secret' => 'whsec_test', 'webhook_events' => ['post.created']])->save();
        $fan = User::factory()->create();
        app(OAuthServer::class)->personalToken($app, $fan, ['profile', 'posts:read']);

        // Публічний допис на своїй стіні → post.created; підписки на app.revoked немає.
        Post::query()->create(['author_id' => $fan->id, 'wall_type' => $fan->getMorphClass(), 'wall_id' => $fan->id, 'body' => 'Привіт, світе', 'visibility' => Post::VISIBILITY_PUBLIC]);
        Post::query()->create(['author_id' => $fan->id, 'wall_type' => $fan->getMorphClass(), 'wall_id' => $fan->id, 'body' => 'Лише друзям', 'visibility' => Post::VISIBILITY_FRIENDS]);
        app(OAuthServer::class)->disconnect($fan, $app->id);

        $deliveries = DeveloperWebhookDelivery::query()->where('developer_app_id', $app->id)->get();
        $this->assertSame(['post.created'], $deliveries->pluck('event')->all());
        $this->assertSame('Привіт, світе', $deliveries[0]->payload['data']['post']['body']);
        $this->assertSame(DeveloperWebhookDelivery::STATUS_FAILED, $deliveries[0]->status);
        $this->assertSame(500, $deliveries[0]->response_code);
    }

    public function test_log_keeps_response_and_owner_can_redeliver(): void
    {
        Http::fake(['hooks.example.com/*' => Http::sequence()->push('down', 503)->push('{"ok":true}', 200)]);
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $app->forceFill(['webhook_url' => 'https://hooks.example.com/gc', 'webhook_secret' => 'whsec_test', 'webhook_events' => ['post.created']])->save();

        $this->actingAs($owner)->post("/developers/apps/{$app->id}/webhook/test");
        $delivery = DeveloperWebhookDelivery::query()->where('developer_app_id', $app->id)->sole();
        $this->assertSame(DeveloperWebhookDelivery::STATUS_FAILED, $delivery->status);
        $this->assertSame('down', $delivery->response_body);
        $this->assertNotNull($delivery->duration_ms);

        // Чужий не повторить; свій — так.
        $this->actingAs(User::factory()->create())->post("/developers/apps/{$app->id}/webhook/deliveries/{$delivery->id}/redeliver")->assertNotFound();
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/webhook/deliveries/{$delivery->id}/redeliver")->assertSessionHas('success');

        $delivery->refresh();
        $this->assertSame(DeveloperWebhookDelivery::STATUS_OK, $delivery->status);
        $this->assertSame('{"ok":true}', $delivery->response_body);
        $this->assertSame('{"ok":true}', $delivery->toLog()['response']);
    }

    public function test_admin_sets_rate_limit_used_by_api(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $token = app(OAuthServer::class)->personalToken($app, $owner, ['profile'])['access_token'];

        $this->actingAs($owner)->put("/admin/developer-apps/{$app->id}/limit", ['rate_limit' => 900])->assertForbidden();
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->put("/admin/developer-apps/{$app->id}/limit", ['rate_limit' => 900])->assertSessionHas('success');
        $this->assertSame(900, $app->fresh()->rate_limit);

        $this->withToken($token)->getJson('/api/developer/v1/me')->assertOk()->assertHeader('X-GameCon-RateLimit-Limit', '900');

        $this->actingAs($admin)->put("/admin/developer-apps/{$app->id}/limit", ['rate_limit' => null])->assertSessionHas('success');
        $this->withToken($token)->getJson('/api/developer/v1/me')->assertOk()->assertHeader('X-GameCon-RateLimit-Limit', '120');
    }
}
