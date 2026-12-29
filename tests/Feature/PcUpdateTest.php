<?php

namespace Tests\Feature;

use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PcUpdateTest extends TestCase
{
    use RefreshDatabase;

    public function test_pc_update_uses_the_same_download_link(): void
    {
        $this->getJson('/api/v1/pc/update')->assertOk()->assertJsonPath('available', false);

        app(SiteSettings::class)->put(['app_links' => ['windows' => 'https://cdn.example.com/pc/GameCon-Setup-1.2611.2.exe']]);

        $this->getJson('/api/v1/pc/update')->assertOk()
            ->assertJsonPath('available', true)
            ->assertJsonPath('url', 'https://cdn.example.com/pc/GameCon-Setup-1.2611.2.exe')
            ->assertJsonPath('version', '1.2611.2');
    }

    public function test_speed_test_counts_uploaded_bytes_and_rejects_huge_bodies(): void
    {
        $body = str_repeat('x', 256 * 1024);
        $this->call('POST', '/api/v1/pc/speedtest', [], [], [], ['CONTENT_TYPE' => 'application/octet-stream', 'HTTP_ACCEPT' => 'application/json'], $body)
            ->assertOk()->assertJsonPath('bytes', 256 * 1024);

        $this->call('POST', '/api/v1/pc/speedtest', [], [], [], ['CONTENT_TYPE' => 'application/octet-stream', 'HTTP_ACCEPT' => 'application/json', 'CONTENT_LENGTH' => (string) (64 * 1024 * 1024)], 'x')
            ->assertStatus(413);
    }
}
