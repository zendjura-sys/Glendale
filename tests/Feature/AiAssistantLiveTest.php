<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\PartyPost;
use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** ШІ-помічник GameCon: живі дані (друзі, паті) і дії лише з розділів режиму. */
class AiAssistantLiveTest extends TestCase
{
    use RefreshDatabase;

    public function test_assistant_sees_friends_posts_and_open_parties_and_leads_to_sections(): void
    {
        $user = User::factory()->create();
        $friend = User::factory()->create(['name' => 'Олена Друг']);
        Friendship::query()->create(['requester_id' => $user->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        Post::query()->create(['author_id' => $friend->id, 'wall_type' => $friend->getMorphClass(), 'wall_id' => $friend->id, 'body' => 'Взяла глобала в CS2!', 'visibility' => 'public']);
        Post::query()->create(['author_id' => $friend->id, 'wall_type' => $friend->getMorphClass(), 'wall_id' => $friend->id, 'body' => 'Чернетка-секрет', 'visibility' => 'public', 'is_draft' => true]);
        PartyPost::query()->create(['user_id' => $friend->id, 'title' => 'Вечірній ранкед', 'slots' => 3, 'starts_at' => now()->addHours(2), 'expires_at' => now()->addHours(5)]);
        PartyPost::query()->create(['user_id' => $friend->id, 'title' => 'Закрите паті', 'slots' => 3, 'expires_at' => now()->addHours(5), 'closed_at' => now()]);

        app(SiteSettings::class)->putSecret('ai_key', 'sk-ant-test-key');
        Http::fake(['api.anthropic.com/*' => fn () => Http::response(['content' => [['type' => 'text', 'text' => 'Є паті «Вечірній ранкед» — [Знайти паті](/party).']], 'stop_reason' => 'end_turn'])]);

        $this->actingAs($user)->postJson('/help-assistant', ['question' => 'знайди паті на вечір'])
            ->assertOk()->assertJsonPath('ai', true)
            ->assertJsonPath('actions.0.href', '/party');

        Http::assertSent(function (HttpRequest $request) {
            $prompt = json_encode($request->data(), JSON_UNESCAPED_UNICODE) ?: '';

            return str_contains($prompt, 'Взяла глобала в CS2!') && str_contains($prompt, 'Вечірній ранкед')
                && ! str_contains($prompt, 'Чернетка-секрет') && ! str_contains($prompt, 'Закрите паті');
        });
    }

    public function test_assistant_actions_follow_the_mode_through_bridge(): void
    {
        $user = User::factory()->create();
        $user->mergePref(['network_mode' => 'classic']);
        $user->save();
        $token = app(ApiTokens::class)->issue($user->refresh(), 'android');

        $actions = (array) $this->withToken($token)->postJson('/api/v1/site/help-assistant', ['question' => 'знайди паті'])
            ->assertOk()->assertJsonStructure(['answer', 'sources', 'ai', 'actions'])->json('actions');
        $this->assertNotContains('/party', array_column($actions, 'href'));
    }
}
