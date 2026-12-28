<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Friendship;
use App\Models\Game;
use App\Models\Movie;
use App\Models\Post;
use App\Models\ProfileQuestion;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Clans\ClanService;
use App\Services\Profile\PlayerCards;
use App\Services\Profile\StatusBadge;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Група 10 «Профіль і соціальне». */
class ProfileSocialGroupTenTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $friend;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Storage::fake('public');
        $this->owner = User::factory()->create();
        $this->friend = User::factory()->create();
        Friendship::query()->create(['requester_id' => $this->owner->id, 'addressee_id' => $this->friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
    }

    public function test_voice_status_is_limited_to_ten_seconds_and_shown_on_profile(): void
    {
        $file = UploadedFile::fake()->create('v.webm', 40, 'audio/webm');
        $this->actingAs($this->owner)->post('/profile/voice-status', ['audio' => $file, 'seconds' => 14], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->actingAs($this->owner)->post('/profile/voice-status', ['audio' => $file, 'seconds' => 8.4], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('seconds', 8);

        $this->actingAs($this->friend)->getJson("/u/{$this->owner->username}/social")->assertOk()->assertJsonPath('voice.seconds', 8);
        $this->actingAs($this->owner)->deleteJson('/profile/voice-status')->assertOk();
        $this->assertNull($this->owner->fresh()->voice_status_path);
    }

    public function test_status_line_puts_playing_before_watching_and_offers_watch_together(): void
    {
        $movie = Movie::query()->create(['slug' => 'dune', 'type' => 'movie', 'title' => 'Дюна']);
        $this->actingAs($this->owner)->postJson('/profile/watching', ['movie_id' => $movie->id])->assertOk()
            ->assertJsonPath('status.primary.kind', 'watching');

        $this->owner->forceFill(['playing_kind' => 'game', 'playing_label' => 'CS2', 'playing_until' => now()->addHour()])->save();
        $status = $this->actingAs($this->friend)->getJson("/u/{$this->owner->username}/social")->assertOk()->json('status');
        $this->assertSame('playing', $status['primary']['kind']);
        $this->assertSame(['playing', 'watching'], array_column($status['items'], 'kind'));
        $this->assertSame('Дивитися разом', $status['items'][1]['action']['label']);
    }

    public function test_anonymous_questions_are_opt_in_moderated_and_answer_becomes_feed_card(): void
    {
        $this->actingAs($this->friend)->postJson("/u/{$this->owner->username}/questions", ['body' => 'Яка твоя улюблена гра?'])->assertUnprocessable();

        $this->actingAs($this->owner)->putJson('/profile/questions/settings', ['open' => true])->assertOk();
        $this->actingAs($this->friend)->postJson("/u/{$this->owner->username}/questions", ['body' => 'ти дебіл, іди нахуй'])->assertUnprocessable();
        $this->actingAs($this->friend)->postJson("/u/{$this->owner->username}/questions", ['body' => 'Яка твоя улюблена гра?'])->assertCreated();

        $inbox = $this->actingAs($this->owner)->getJson('/profile/questions')->assertOk()->json('questions');
        $this->assertCount(1, $inbox);
        $this->assertArrayNotHasKey('asker_id', $inbox[0]);

        $this->actingAs($this->owner)->postJson("/profile/questions/{$inbox[0]['id']}/answer", ['answer' => 'Звісно CS2'])->assertOk();
        $post = Post::query()->where('author_id', $this->owner->id)->latest('id')->firstOrFail();
        $this->assertSame('question', $post->card['kind']);
        $this->assertSame('Яка твоя улюблена гра?', $post->card['title']);
        $this->assertSame(ProfileQuestion::ANSWERED, ProfileQuestion::query()->firstOrFail()->status);
    }

    public function test_player_cards_are_earned_only_by_activity_and_can_be_traded(): void
    {
        $this->actingAs($this->owner)->postJson('/player-cards/pull')->assertUnprocessable();
        foreach (range(1, 2) as $i) {
            Post::query()->create(['author_id' => $this->owner->id, 'wall_type' => $this->owner->getMorphClass(), 'wall_id' => $this->owner->id, 'body' => "пост {$i}", 'visibility' => Post::VISIBILITY_PUBLIC]);
        }
        $card = $this->actingAs($this->owner)->postJson('/player-cards/pull')->assertOk()->json('card');
        $this->assertSame($this->friend->id, $card['player']['id']);
        $this->actingAs($this->owner)->postJson('/player-cards/pull')->assertUnprocessable();

        // Друг теж заробив картку власника — міняються.
        foreach (range(1, 2) as $i) {
            Post::query()->create(['author_id' => $this->friend->id, 'wall_type' => $this->friend->getMorphClass(), 'wall_id' => $this->friend->id, 'body' => "пост {$i}", 'visibility' => Post::VISIBILITY_PUBLIC]);
        }
        $theirs = $this->actingAs($this->friend)->postJson('/player-cards/pull')->assertOk()->json('card');
        $this->actingAs($this->owner)->postJson('/player-cards/trades', ['give' => $card['id'], 'want' => $theirs['id']])->assertCreated();
        $album = $this->actingAs($this->friend)->getJson('/player-cards')->assertOk()->json();
        $this->assertCount(1, $album['trades']);
        $after = $this->actingAs($this->friend)->postJson("/player-cards/trades/{$album['trades'][0]['id']}", ['accept' => true])->assertOk()->json();
        $this->assertSame($this->friend->id, $after['seasons'][0]['cards'][0]['player']['id']);
        $this->assertSame(PlayerCards::DAILY_MAX, app(PlayerCards::class)->quota($this->owner)['earned'] + 2);
    }

    public function test_showcase_privacy_hides_blocks_from_non_friends(): void
    {
        $stranger = User::factory()->create();
        $this->actingAs($this->owner)->putJson('/profile/showcase', ['blocks' => ['status', 'timeline'], 'privacy' => []])->assertUnprocessable();
        $this->actingAs($this->owner)->putJson('/profile/showcase', ['blocks' => ['status', 'timeline', 'cards', 'questions'], 'privacy' => ['timeline' => 'friends', 'cards' => 'close']])->assertOk();

        $this->assertSame(['status', 'timeline', 'questions'], $this->actingAs($this->friend)->getJson("/u/{$this->owner->username}/social")->json('showcase'));
        $this->assertSame(['status', 'questions'], $this->actingAs($stranger)->getJson("/u/{$this->owner->username}/social")->json('showcase'));
        $this->actingAs($stranger)->getJson("/u/{$this->owner->username}/timeline")->assertNotFound();
        $years = $this->actingAs($this->friend)->getJson("/u/{$this->owner->username}/timeline")->assertOk()->json('years');
        $this->assertSame('joined', $years[0]['events'][0]['kind']);
    }

    public function test_badge_svg_and_founder_flag(): void
    {
        $this->assertTrue(StatusBadge::founder($this->owner));
        $svg = $this->get("/u/{$this->owner->username}/badge.svg")->assertOk()->assertHeader('Content-Type', 'image/svg+xml; charset=utf-8')->getContent();
        $this->assertStringContainsString('Засновник', (string) $svg);
        $this->getJson("/u/{$this->owner->username}/badge.json")->assertOk()->assertJsonPath('founder', true);
    }

    public function test_game_avatar_from_description_and_apply(): void
    {
        $result = $this->actingAs($this->owner)->postJson('/profile/game-avatar', ['style' => 'neon', 'description' => 'кібер-ніндзя'])->assertOk()->json();
        Storage::disk('public')->assertExists($result['path']);
        $this->actingAs($this->friend)->postJson('/profile/game-avatar/apply', ['path' => $result['path']])->assertUnprocessable();
        $this->actingAs($this->owner)->postJson('/profile/game-avatar/apply', ['path' => $result['path']])->assertOk();
        $this->assertSame($result['path'], $this->owner->fresh()->avatar_path);
    }

    public function test_clan_set_offers_avatars_to_members(): void
    {
        $clan = $this->clan('Вовки', 'WLF');
        $img = UploadedFile::fake()->image('a.png', 200, 200);
        $this->friend->forceFill(['avatar_path' => $img->store('avatars', 'public')])->save();
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $this->friend->id, 'status' => ClanMember::STATUS_ACTIVE, 'rank' => 1]);

        $this->actingAs($this->friend)->postJson("/clans/{$clan->slug}/game-avatars", ['style' => 'pixel'])->assertForbidden();
        $this->actingAs($this->owner)->postJson("/clans/{$clan->slug}/game-avatars", ['style' => 'pixel'])->assertOk()->assertJsonPath('made', 1);
        $this->assertSame('Вовки', $this->friend->fresh()->pref('game_avatar_offer')['clan']);
    }

    public function test_shared_collections_are_for_members_only_and_work_through_bridge(): void
    {
        $clan = $this->clan('Рейд', 'RD');
        $this->actingAs($this->friend)->postJson('/shared-collections', ['scope' => 'clan', 'scope_id' => $clan->id, 'title' => 'Гайди'])->assertForbidden();

        $token = app(ApiTokens::class)->issue($this->owner, 'android');
        $id = $this->withToken($token)->postJson('/api/v1/site/shared-collections', ['scope' => 'clan', 'scope_id' => $clan->id, 'title' => 'Гайди'])->assertCreated()->json('collection.id');
        $this->withToken($token)->postJson("/api/v1/site/shared-collections/{$id}/items", ['kind' => 'video', 'title' => 'Рейд за 5 хвилин', 'topic' => 'Рейди', 'url' => 'https://youtu.be/x'])->assertCreated()
            ->assertJsonPath('collection.topics', ['Рейди']);
        $this->withToken($token)->getJson("/api/v1/site/shared-collections/clan/{$clan->id}")->assertOk()->assertJsonCount(1, 'collections');
        $this->withToken($token)->getJson("/api/v1/site/u/{$this->friend->username}/social")->assertOk()->assertJsonStructure(['status', 'showcase', 'founder']);
    }

    private function clan(string $name, string $tag): Clan
    {
        $game = Game::query()->firstOrCreate(['slug' => 'cs2'], ['name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);

        return app(ClanService::class)->create($this->owner, ['type' => 'clan', 'name' => $name, 'tag' => $tag, 'game_id' => $game->id, 'features' => [], 'join_mode' => 'open'], null);
    }
}
