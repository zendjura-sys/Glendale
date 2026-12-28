<?php

namespace Tests\Feature;

use App\Models\DeveloperApp;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class Developer2faTest extends TestCase
{
    use RefreshDatabase;

    private function app(User $owner, bool $listed): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => $owner->id, 'name' => 'Бот', 'client_id' => Str::random(24), 'client_secret' => hash('sha256', 'x'),
            'public_key' => Str::random(32), 'confidential' => true, 'redirect_uris' => ['https://example.com/cb'], 'scopes' => ['profile'],
            'bot_enabled' => true, 'bot_token' => Str::random(40), 'bot_listed' => $listed,
        ]);
    }

    public function test_live_app_keys_need_second_factor(): void
    {
        $owner = User::factory()->create();
        $draft = $this->app($owner, listed: false);
        $live = $this->app($owner, listed: true);

        // Чернетка — без змін; бойовий застосунок — стоп і підказка в порталі.
        $this->actingAs($owner)->post("/developers/apps/{$draft->id}/rotate", ['what' => 'secret'])->assertSessionHas('developer_reveal');
        $this->actingAs($owner)->post("/developers/apps/{$live->id}/rotate", ['what' => 'secret'])->assertSessionHasErrors('two_factor');
        $this->actingAs($owner)->delete("/developers/apps/{$live->id}")->assertSessionHasErrors('two_factor');
        $this->assertNotNull($live->fresh());
        $this->actingAs($owner)->get('/developers')->assertInertia(fn ($page) => $page
            ->where('apps', fn ($apps) => collect($apps)->firstWhere('id', $live->id)['needs_2fa'] === true
                && collect($apps)->firstWhere('id', $draft->id)['needs_2fa'] === false));

        // З 2FA — можна.
        $owner->forceFill(['two_factor_secret' => encrypt('x'), 'two_factor_confirmed_at' => now()])->save();
        $this->actingAs($owner)->post("/developers/apps/{$live->id}/rotate", ['what' => 'secret'])->assertSessionHas('developer_reveal');
    }
}
