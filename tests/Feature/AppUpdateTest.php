<?php

namespace Tests\Feature;

use App\Support\AppFiles;
use App\Support\Changelog\Changelog;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AppUpdateTest extends TestCase
{
    use RefreshDatabase;

    public function test_app_learns_about_published_apk_and_what_is_new(): void
    {
        Storage::fake('public');
        $this->getJson('/api/v1/app/update')->assertOk()->assertExactJson(['available' => false]);

        Storage::disk('public')->put('downloads/apk/gamecon_1_2612_11_10.apk', 'PK');
        app(SiteSettings::class)->put([AppFiles::SETTING => ['apk' => ['path' => 'downloads/apk/gamecon_1_2612_11_10.apk', 'name' => 'gamecon_1_2612_11_10.apk', 'size' => 2, 'sha256' => 'x', 'uploaded_at' => now()->toIso8601String()]]]);
        $answer = $this->getJson('/api/v1/app/update')->assertOk()->assertJsonPath('version', '1.2612.11.10')->json();
        $this->assertStringEndsWith('/downloads/apk/gamecon_1_2612_11_10.apk', $answer['url']);
        $news = Changelog::entries('android')[0]['cards'];
        $this->assertNotEmpty($answer['changes']);
        $this->assertCount(min(5, count($news)), $answer['changes']);

        // Версії в назві немає — порівнювати нічого, мовчимо.
        Storage::disk('public')->put('downloads/apk/gamecon.apk', 'PK');
        app(SiteSettings::class)->put([AppFiles::SETTING => ['apk' => ['path' => 'downloads/apk/gamecon.apk', 'name' => 'gamecon.apk']]]);
        $this->getJson('/api/v1/app/update')->assertJsonPath('available', false);
    }
}
