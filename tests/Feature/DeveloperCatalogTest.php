<?php

namespace Tests\Feature;

use App\Models\DeveloperApp;
use App\Models\User;
use App\Services\Developer\OAuthServer;
use App\Support\Developer\ApiCatalog;
use App\Support\Developer\CmsPlugins;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Tests\TestCase;
use ZipArchive;

class DeveloperCatalogTest extends TestCase
{
    use RefreshDatabase;

    private const BASE = '/api/developer/v1/';

    private function token(array $scopes): string
    {
        $user = User::factory()->create();
        $app = DeveloperApp::query()->forceCreate([
            'user_id' => $user->id, 'name' => 'Test Game', 'client_id' => Str::random(24), 'public_key' => Str::random(32),
            'confidential' => false, 'redirect_uris' => ['http://127.0.0.1/callback'], 'scopes' => $scopes,
        ]);
        $issue = new \ReflectionMethod(OAuthServer::class, 'issueTokens');

        return $issue->invoke(app(OAuthServer::class), $app, $user->id, $scopes)['access_token'];

    }

    public function test_catalog_and_downloads_match_registered_operations(): void
    {
        $catalog = $this->getJson(self::BASE.'catalog')->assertOk()->assertJsonPath('version', ApiCatalog::VERSION)->json();
        $this->assertArrayNotHasKey('modules', $catalog);
        foreach ($catalog['operations'] as $row) {
            $this->assertNotEmpty($row['description'], $row['method'].' '.$row['path']);
        }
        $access = array_column($catalog['operations'], 'access', 'path');
        $this->assertSame('forum:read', $access['/groups/families/forum']);
        $this->assertSame('capabilities', $access['/me/capabilities']);
        $old = storage_path();
        $tmp = sys_get_temp_dir().'/gc-packages-'.Str::random(16);
        $this->app->useStoragePath($tmp);
        try {
            foreach (CmsPlugins::all() as $key => $plugin) {
                $zip = new ZipArchive;
                $this->assertTrue($zip->open(CmsPlugins::archive($key)), $key);
                $this->assertSame($catalog, json_decode($zip->getFromName('gamecon-api.json', 0, ZipArchive::FL_NODIR), true), $key);
                $this->assertStringContainsString('forum:read', $zip->getFromName('GAMECON-API.md', 0, ZipArchive::FL_NODIR));
                $zip->close();
            }
        } finally {
            $this->app->useStoragePath($old);
            File::deleteDirectory($tmp);
        }
    }

    public function test_new_rights_require_consent(): void
    {
        $token = $this->token(['profile']);
        foreach (['me/capabilities', 'groups/families/forum'] as $path) {
            $this->withoutToken()->getJson(self::BASE.$path)->assertUnauthorized();
            $this->withToken($token)->getJson(self::BASE.$path)->assertForbidden();
        }
    }

    public function test_capabilities_respect_disabled_features(): void
    {
        app(ModuleManager::class)->set('music', false);
        app(Plugins::class)->set('streaks', false);
        $data = $this->withToken($this->token(['capabilities']))->getJson(self::BASE.'me/capabilities')->assertOk()->json('data');
        $this->assertNotEmpty($data['modules']);
        $this->assertNotContains('music', array_column($data['modules'], 'key'));
        $this->assertNotContains('streaks', array_column($data['plugins'], 'key'));
        $this->assertArrayNotHasKey('feature', $data['plugins'][0]);
        $this->assertArrayNotHasKey('rollout', $data['modules'][0]);
    }

    public function test_forum_only_exposes_family_metadata(): void
    {
        $this->actingAs(User::factory()->create());
        foreach (['general', 'family_help'] as $category) {
            $this->postJson('/discussions', ['title' => 'Спільні вечірні зустрічі', 'category' => $category])->assertCreated();
        }
        $url = self::BASE.'groups/families/forum';
        $this->withToken($this->token(['forum:read']))->getJson($url)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.category', 'family_help')->assertJsonMissingPath('data.0.user')->assertJsonMissingPath('data.0.body');
        $this->getJson($url.'?category=general')->assertUnprocessable();
        app(ModuleManager::class)->set('families', false);
        $this->getJson($url)->assertNotFound();
    }
}
