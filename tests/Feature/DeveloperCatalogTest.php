<?php

namespace Tests\Feature;

use App\Models\DeveloperApp;
use App\Models\User;
use App\Services\Developer\OAuthServer;
use App\Services\Messenger;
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

    private function token(array $scopes, ?User $user = null): string
    {
        $user ??= User::factory()->create();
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
            $oauth = $row['access'] === 'Bearer' || isset($catalog['scopes'][$row['access']]);
            $this->assertSame($oauth, is_string($row['sdk_method']), $row['method'].' '.$row['path']);
            $this->assertNotEmpty($row['description'], $row['method'].' '.$row['path']);
        }
        $access = array_column($catalog['operations'], 'access', 'path');
        $this->assertSame('chat', $access['/chat/conversations/{conversation}/search']);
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
                $this->assertStringContainsString('/chat/conversations/{conversation}/search', $zip->getFromName('GAMECON-API.md', 0, ZipArchive::FL_NODIR));
                $zip->close();
            }
        } finally {
            $this->app->useStoragePath($old);
            File::deleteDirectory($tmp);
        }
    }

    public function test_sdk_and_oauth_read_endpoints_match_the_published_contract(): void
    {
        $this->get('/sdk/v1/gamecon-sdk.js')->assertOk()->assertSee(ApiCatalog::VERSION, false)->assertSee('chat/conversations/', false);
        $token = $this->token(['profile', 'posts:read', 'friends', 'notifications', 'achievements']);
        $this->withToken($token)->getJson(self::BASE.'me')->assertOk()->assertJsonStructure(['data' => ['id', 'scopes']]);
        foreach (['me/friends', 'me/posts'] as $path) {
            $this->getJson(self::BASE.$path.'?per_page=5')->assertOk()->assertJsonStructure(['data', 'next_cursor']);
        }
        $this->getJson(self::BASE.'me/notifications')->assertOk()->assertJsonPath('data.unread', 0);
        $this->getJson(self::BASE.'overlay/prefs')->assertOk()->assertJsonStructure(['data' => ['enabled', 'prefs', 'allowed']]);
        $this->getJson(self::BASE.'achievements')->assertOk()->assertJsonPath('data', []);
        $this->getJson(self::BASE.'leaderboards/time?order=asc&friends=0')->assertOk()->assertJsonPath('data', []);
        $this->postJson(self::BASE.'me/posts', ['body' => 'Без дозволу'])->assertForbidden();
    }

    public function test_chat_search_requires_consent_and_active_membership_and_hides_threads(): void
    {
        [$user, $peer] = User::factory()->count(2)->create();
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($user, $peer);
        $url = self::BASE."chat/conversations/{$chat->id}/search";
        $message = $messenger->send($chat, $peer, 'Розклад');
        $message->attachments()->create(['type' => 'file', 'disk' => 'local', 'path' => 'plan.pdf', 'name' => 'plan.pdf', 'position' => 0]);
        $messenger->send($chat, $peer, 'Розклад')->forceFill(['thread_root_id' => $message->id])->save();
        $this->getJson("$url?type=file")->assertUnauthorized();
        $this->withToken($this->token(['profile'], $user))->getJson("$url?type=file")->assertForbidden();
        $this->withToken($this->token(['chat']))->getJson("$url?type=file")->assertNotFound();
        $this->withToken($this->token(['chat'], $user))->getJson("$url?q=Розклад")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $message->id);
        $this->getJson("$url?type=file&q=plan")->assertOk()->assertJsonPath('data.0.attachments.0.name', 'plan.pdf');
        $this->getJson("$url?type=image")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$url?type=other")->assertUnprocessable();
        app(ModuleManager::class)->set('messages', false);
        $this->getJson("$url?type=file")->assertNotFound();
        app(ModuleManager::class)->set('messages', true);
        $chat->participants()->where('user_id', $user->id)->update(['left_at' => now()]);
        $this->getJson("$url?type=file")->assertNotFound();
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
