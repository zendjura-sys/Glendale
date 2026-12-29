<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\Conversation;
use App\Models\Game;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Clans\ClanService;
use App\Services\CommunityService;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** «Хаб»: рейка сімей, кланів, гільдій і спільнот із кімнатами та ЛС в одному місці. */
class ChatHubTest extends TestCase
{
    use RefreshDatabase;

    public function test_rail_tree_and_direct_messages(): void
    {
        [$owner, $friend, $stranger] = User::factory()->count(3)->create();
        $game = Game::query()->firstOrCreate(['slug' => 'cs2'], ['name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $guild = app(ClanService::class)->create($owner, ['type' => 'guild', 'name' => 'Срібні круки', 'tag' => 'RVN', 'game_id' => $game->id, 'features' => ['chat'], 'join_mode' => 'open'], null);
        $community = app(CommunityService::class)->create($owner, ['name' => 'Нічні рейди', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
        $dm = app(Messenger::class)->direct($owner, $friend);
        app(Messenger::class)->send($dm, $friend, 'Привіт!');
        if ($guildChat = $guild->fresh()->conversation_id) {
            app(Messenger::class)->send(Conversation::query()->findOrFail($guildChat), $owner, 'Збір о 20:00');
        }

        $data = $this->actingAs($owner)->getJson('/hub/data')->assertOk();
        $keys = collect($data->json('rail'))->pluck('key');
        $this->assertContains("guild-{$guild->id}", $keys);
        $this->assertContains("community-{$community->id}", $keys);
        foreach (['/messages', "/messages/{$dm->id}"] as $url) {
            $this->actingAs($owner)->get($url)->assertOk()->assertInertia(fn ($page) => $page
                ->component('messages/index', false)
                ->where('rail', fn ($rail) => collect($rail)->pluck('key')->all() === $keys->all()));
        }

        $ids = collect($data->json('conversations'))->pluck('id');
        $this->assertContains($dm->id, $ids);
        if ($guild->fresh()->conversation_id) {
            $this->assertNotContains($guild->fresh()->conversation_id, $ids);
        }

        $tree = $this->actingAs($owner)->getJson("/hub/spaces/community-{$community->id}")->assertOk();
        $tree->assertJsonPath('space.name', 'Нічні рейди');
        $rooms = collect($tree->json('space.categories'))->flatMap(fn ($c) => $c['rooms']);
        $this->assertNotEmpty($rooms);

        $this->actingAs($owner)->getJson("/hub/spaces/guild-{$guild->id}")->assertOk()->assertJsonStructure(['space' => ['categories']]);
        $this->actingAs($stranger)->getJson("/hub/spaces/guild-{$guild->id}")->assertNotFound();
        $this->actingAs($owner)->getJson('/hub/spaces/nope-1')->assertNotFound();
    }

    public function test_hub_page_and_bridge(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->get('/hub')->assertOk()->assertInertia(fn ($page) => $page->component('hub/index', false)->has('rail')->has('conversations'));
        $this->actingAs($user)->get('/hub/family-999')->assertRedirect('/hub');

        $token = app(ApiTokens::class)->issue($user, 'android');
        $this->withToken($token)->getJson('/api/v1/site/hub/data')->assertOk()->assertJsonStructure(['rail', 'conversations', 'friends']);
    }

    public function test_chat_mentions_notify_only_participants(): void
    {
        [$alice, $bob, $outsider] = User::factory()->count(3)->create();
        $bob->forceFill(['username' => 'bob_gamer'])->save();
        $outsider->forceFill(['username' => 'outsider'])->save();
        $dm = app(Messenger::class)->direct($alice, $bob);

        app(Messenger::class)->send($dm, $alice, 'Привіт @bob_gamer і @outsider');

        $this->assertDatabaseHas('notifications', ['notifiable_id' => $bob->id]);
        $note = $bob->notifications()->latest()->first();
        $this->assertSame('mention', $note?->data['kind'] ?? null);
        $this->assertStringContainsString("/messages/{$dm->id}", (string) $note?->data['url']);
        $this->assertSame(0, $outsider->notifications()->count());
    }

    public function test_internal_links_become_cards_and_sections_list(): void
    {
        [$alice, $bob] = User::factory()->count(2)->create();
        Game::query()->firstOrCreate(['slug' => 'cs2'], ['name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true, 'genres' => ['Шутер', 'Тактика']]);
        $dm = app(Messenger::class)->direct($alice, $bob);
        $this->actingAs($alice);

        $message = app(Messenger::class)->send($dm, $alice, 'Го в https://gamecon.online/games/cs2 сьогодні');
        $this->assertSame('game', $message->meta['card']['kind'] ?? null);
        $this->assertSame('/games/cs2', $message->meta['card']['href']);
        $this->assertSame(['Шутер', 'Тактика'], $message->meta['card']['tags']);
        // Посилання не дублюється текстом — лишається тільки блок.
        $this->assertSame('Го в сьогодні', $message->body);
        $only = app(Messenger::class)->send($dm, $alice, '/games/cs2');
        $this->assertNull($only->body);
        $this->assertSame('game', $only->meta['card']['kind'] ?? null);

        $sections = $this->getJson('/hub/sections')->assertOk()->json('sections');
        $this->assertNotEmpty($sections);
        $first = $sections[0];
        $tag = preg_replace('/\s+/u', '-', mb_strtolower($first['name']));
        $section = app(Messenger::class)->send($dm, $alice, "Глянь #{$tag}");
        $this->assertSame('section', $section->meta['card']['kind'] ?? null);
        $this->assertSame($first['href'], $section->meta['card']['href']);

        $plain = app(Messenger::class)->send($dm, $alice, 'Без посилань 1/2');
        $this->assertArrayNotHasKey('card', $plain->meta ?? []);
    }
}
