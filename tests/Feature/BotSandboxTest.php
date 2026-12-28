<?php

namespace Tests\Feature;

use App\Models\BotInstall;
use App\Models\Community;
use App\Models\DeveloperApp;
use App\Models\User;
use App\Services\Bots\BotSandbox;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class BotSandboxTest extends TestCase
{
    use RefreshDatabase;

    private function app(User $owner, bool $enabled = true): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => $owner->id, 'name' => 'Кубик', 'client_id' => Str::random(24), 'client_secret' => hash('sha256', 'x'),
            'public_key' => Str::random(32), 'confidential' => true, 'redirect_uris' => [], 'scopes' => ['profile'],
            'bot_enabled' => $enabled, 'bot_public' => false, 'bot_token' => Str::random(40),
        ]);
    }

    public function test_owner_gets_hidden_group_with_bot_once(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner);

        $this->actingAs(User::factory()->create())->post("/developers/apps/{$app->id}/bot/sandbox")->assertNotFound();

        $this->actingAs($owner)->post("/developers/apps/{$app->id}/bot/sandbox")->assertRedirectContains('/channels');
        $community = Community::query()->findOrFail($app->refresh()->sandbox_community_id);
        $this->assertFalse((bool) $community->is_listed);
        $this->assertSame(Community::PRIVACY_CLOSED, $community->privacy);
        $this->assertSame($owner->id, $community->owner_id);
        $install = BotInstall::query()->where(['developer_app_id' => $app->id, 'target_type' => 'community', 'target_id' => $community->id])->sole();
        $this->assertSame(BotSandbox::PERMISSIONS, (int) $install->permissions);

        // Повторно — та сама група, нової не створює.
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/bot/sandbox")->assertRedirect('/c/'.$community->slug.'/channels');
        $this->assertSame(1, Community::query()->where('owner_id', $owner->id)->count());
    }

    public function test_disabled_bot_gets_no_group(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner, enabled: false);

        $this->actingAs($owner)->post("/developers/apps/{$app->id}/bot/sandbox")->assertSessionHas('error');
        $this->assertSame(0, Community::query()->count());
    }
}
