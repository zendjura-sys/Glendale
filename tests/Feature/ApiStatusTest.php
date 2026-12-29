<?php

namespace Tests\Feature;

use App\Services\Status\ApiMetrics;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ApiStatusTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_status_counts_api_calls_without_key(): void
    {
        $this->getJson('/api/developer/v1/catalog')->assertOk();
        $this->getJson('/api/developer/v1/status')
            ->assertOk()
            ->assertJsonPath('api.status', 'operational')
            ->assertJsonPath('webhooks.status', 'operational')
            ->assertJsonStructure(['status', 'api' => ['requests_last_hour', 'error_rate', 'avg_ms'], 'incident', 'page']);

        $hour = app(ApiMetrics::class)->lastHour();
        $this->assertGreaterThanOrEqual(1, $hour['requests']);
        $this->assertSame(0, $hour['errors']);
    }

    public function test_many_server_errors_mark_api_down_on_status_page(): void
    {
        $metrics = app(ApiMetrics::class);
        for ($i = 0; $i < ApiMetrics::MIN_SAMPLE; $i++) {
            $metrics->record($i % 2 === 0 ? 500 : 200, 40);
        }
        $this->assertSame('down', $metrics->apiComponent()['status']);

        $this->get('/status')->assertOk()->assertInertia(fn ($page) => $page
            ->where('overall', 'down')
            ->where('components', fn ($list) => collect($list)->firstWhere('key', 'api')['status'] === 'down'));
    }
}
