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
}
