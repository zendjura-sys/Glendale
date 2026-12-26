<?php

namespace Tests\Feature;

use App\Models\StatusIncident;
use App\Models\User;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ConnectionCheckTest extends TestCase
{
    use RefreshDatabase;

    public function test_tells_what_is_alive_without_sign_in(): void
    {
        config([
            'broadcasting.default' => 'reverb',
            'broadcasting.connections.reverb.key' => 'public-key',
            'broadcasting.connections.reverb.secret' => 'reverb-hush',
            'broadcasting.connections.reverb.options' => ['host' => 'live.test', 'port' => 443, 'scheme' => 'https'],
            'services.livekit' => ['url' => 'wss://voice.test', 'key' => 'k', 'secret' => 'voice-hush'],
        ]);
        // Reverb на головну відповідає 404 — він живий; 502 від проксі — ні.
        Http::fake(['live.test/*' => Http::response('', 404), 'live.test' => Http::response('', 404), 'voice.test*' => Http::response('', 502)]);

        $response = $this->getJson('/api/v1/connection')->assertOk()
            ->assertJsonPath('trouble', false)
            ->assertJsonPath('socket.ok', true)
            ->assertJsonPath('voice', ['url' => 'https://voice.test', 'ok' => false])
            ->assertJsonPath('support', true);
        $this->assertStringStartsWith('wss://live.test/app/public-key?', $response->json('socket.url'));
        $this->assertStringNotContainsString('hush', (string) $response->getContent());
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));

        // Друга відповідь за ту саму хвилину наші сервери вже не смикає.
        $this->getJson('/api/v1/connection')->assertOk();
        Http::assertSentCount(2);
    }

    public function test_known_trouble_and_missing_services(): void
    {
        config(['broadcasting.default' => 'null', 'services.livekit' => ['url' => null, 'key' => null, 'secret' => null]]);
        StatusIncident::query()->create(['title' => 'Повільно відкриваються фото', 'severity' => 'minor', 'status' => 'investigating', 'started_at' => now()]);
        app(Plugins::class)->set('support_tickets', false);

        $this->getJson('/api/v1/connection')->assertOk()
            ->assertJsonPath('trouble', true)
            ->assertJsonPath('incident', 'Повільно відкриваються фото')
            ->assertJsonPath('socket', null)
            ->assertJsonPath('voice', null)
            ->assertJsonPath('support', false);
    }

    public function test_voice_server_that_does_not_answer(): void
    {
        config(['services.livekit' => ['url' => 'wss://voice.test', 'key' => 'k', 'secret' => 's']]);
        Http::fake(fn () => throw new ConnectionException('timeout'));

        $this->getJson('/api/v1/connection')->assertOk()->assertJsonPath('voice.ok', false);
    }

    public function test_report_becomes_a_ticket(): void
    {
        $this->actingAs(User::factory()->create())
            ->postJson('/support', ['category' => 'bug', 'subject' => 'Перевірка зв’язку', 'body' => "Проблема у вашому інтернеті\n\nІнтернет: Повільно · 900 мс"])
            ->assertCreated();
    }
}
