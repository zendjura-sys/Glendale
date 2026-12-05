<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\PlayedPlace;
use App\Models\ServerBugReport;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Games\GameCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ServerCommunityTest extends TestCase
{
    use RefreshDatabase;

    private function server(?User $owner = null, string $slug = 'nova-rp'): GtaServer
    {
        $server = GtaServer::query()->create([
            'slug' => $slug, 'name' => ucfirst($slug), 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $server->forceFill(['owner_id' => $owner?->id])->save();

        return $server;
    }

    private function plays(User $user, GtaServer $server): void
    {
        PlayedPlace::query()->create(['user_id' => $user->id, 'kind' => PlayedPlace::SERVER, 'subject_id' => $server->id]);
    }

    public function test_petitions_bugs_chronicle_and_admin_rating(): void
    {
        Storage::fake('public');
        $owner = User::factory()->create();
        $player = User::factory()->create();
        $fan = User::factory()->create();
        $server = $this->server($owner);

        // Петиція: автор голосує автоматично, інший гравець підтримує, власник відповідає — обоє дізнаються.
        $this->actingAs($player)->postJson(route('servers.petitions.store', $server), ['title' => 'Більше бізнесів', 'body' => 'Мало точок на півночі'])->assertCreated();
        $petition = $this->actingAs($fan)->getJson(route('servers.community', $server))->assertOk()->json('petitions.items.0');
        $this->assertSame(1, $petition['votes']);
        $this->actingAs($fan)->postJson(route('servers.petitions.vote', [$server, $petition['id']]))->assertJsonPath('voted', true);
        $this->actingAs($player)->postJson(route('servers.petitions.answer', [$server, $petition['id']]), ['status' => 'accepted', 'answer' => 'Додамо'])->assertForbidden();
        $this->actingAs($owner)->postJson(route('servers.petitions.answer', [$server, $petition['id']]), ['status' => 'accepted', 'answer' => 'Додамо в наступному оновленні'])->assertOk();
        $this->assertSame(1, $fan->notifications()->count());
        $this->actingAs($fan)->postJson(route('servers.petitions.vote', [$server, $petition['id']]))->assertInvalid(['server']);
        $this->actingAs($player)->getJson(route('lobby.now'))->assertOk()->assertJsonPath('server_hub.0.kind', 'answer');

        // Баг-репорт зі скріном: власник бачить чергу, гравець — лише свої; статус → сповіщення.
        $this->actingAs($player)->post(route('servers.bugs.store', $server), [
            'title' => 'Провалююсь під текстури', 'body' => 'Біля банку', 'coords' => '120, -45, 30',
            'image' => UploadedFile::fake()->image('bug.png'),
        ], ['Accept' => 'application/json'])->assertCreated();
        $bug = ServerBugReport::query()->sole();
        Storage::disk('public')->assertExists((string) $bug->image_path);
        $this->actingAs($fan)->getJson(route('servers.community', $server))->assertJsonCount(0, 'bugs.items');
        $this->actingAs($owner)->getJson(route('servers.community', $server))->assertJsonPath('bugs.counts.new', 1)->assertJsonPath('bugs.items.0.coords', '120, -45, 30');
        $this->actingAs($owner)->getJson(route('lobby.now'))->assertJsonPath('server_hub.0.kind', 'owner')->assertJsonPath('server_hub.0.bugs', 1);
        $before = $player->notifications()->count();
        $this->actingAs($owner)->postJson(route('servers.bugs.status', [$server, $bug->id]), ['status' => 'fixed', 'note' => 'Полагоджено'])->assertOk();
        $this->assertSame($before + 1, $player->notifications()->count());

        // Хроніка: запис гравця чекає перевірки, власника — одразу; сезон фіксує топ сімей.
        $this->actingAs($fan)->postJson(route('servers.chronicle.store', $server), ['kind' => 'wipe', 'title' => 'Перший вайп', 'happened_on' => '2025-06-01'])->assertJsonPath('status', 'pending');
        $this->actingAs($player)->getJson(route('servers.community', $server))->assertJsonCount(0, 'chronicle.items');
        $entry = $this->actingAs($owner)->getJson(route('servers.community', $server))->json('chronicle.items.0.id');
        $this->actingAs($owner)->postJson(route('servers.chronicle.decide', [$server, $entry]), ['approve' => true])->assertOk();
        $this->actingAs($owner)->postJson(route('servers.chronicle.store', $server), ['kind' => 'opening', 'title' => 'Відкриття', 'happened_on' => '2025-01-10'])->assertJsonPath('status', 'approved');
        $this->actingAs($player)->getJson(route('servers.community', $server))->assertJsonCount(2, 'chronicle.items')->assertJsonPath('chronicle.items.0.title', 'Перший вайп');

        // Оцінка адміністрації: лише ті, хто грає; повтор у тому ж місяці оновлює.
        $this->actingAs($fan)->postJson(route('servers.admin-rating', $server), ['score' => 2])->assertForbidden();
        $this->plays($fan, $server);
        $this->actingAs($fan)->postJson(route('servers.admin-rating', $server), ['score' => 2])->assertOk();
        $this->actingAs($fan)->postJson(route('servers.admin-rating', $server), ['score' => 4, 'comment' => 'Швидко відповідають'])->assertOk();
        $token = app(ApiTokens::class)->issue($fan, 'android');
        $this->withToken($token)->getJson("/api/v1/site/servers/{$server->slug}/community")->assertOk()
            ->assertJsonPath('admin_rating.months.5.avg', 4)->assertJsonPath('admin_rating.mine.score', 4);

        // Відгук за категоріями.
        $this->actingAs($fan)->post(route('servers.reviews.store', $server), ['stars' => 4, 'body' => 'Добре', 'rating_admin' => 5, 'rating_economy' => 3])->assertRedirect();
        $this->actingAs($player)->getJson(route('servers.community', $server))->assertJsonPath('categories.items.admin.avg', 5)->assertJsonPath('categories.items.optimization.avg', null);
    }

    public function test_seek_board_family_or_clan_posts_and_server_owners_reply(): void
    {
        $this->withoutVite();
        app(GameCatalog::class)->seed();
        $leader = User::factory()->create();
        $owner = User::factory()->create();
        $stranger = User::factory()->create();
        $server = $this->server($owner);
        $this->actingAs($leader)->post(route('clans.store'), [
            'type' => 'clan', 'name' => 'Північ', 'tag' => 'pn', 'game_id' => Game::query()->where('slug', 'counter-strike-2')->value('id'),
            'features' => ['news'], 'join_mode' => 'request',
        ])->assertRedirect();
        $clan = Clan::query()->sole();

        $post = ['owner_type' => 'clan', 'owner_id' => $clan->id, 'kind' => 'server', 'title' => 'Шукаємо сервер', 'body' => '30 людей, вечірній онлайн'];
        $this->actingAs($stranger)->postJson(route('servers.seek.store'), $post)->assertForbidden();
        $id = $this->actingAs($leader)->postJson(route('servers.seek.store'), $post)->assertCreated()->json('id');

        // Відгукуються лише власники серверів, один раз від сервера.
        $this->actingAs($stranger)->postJson(route('servers.seek.reply', $id), ['server_id' => $server->id, 'body' => 'До нас'])->assertForbidden();
        $this->actingAs($owner)->postJson(route('servers.seek.reply', $id), ['server_id' => $server->id, 'body' => 'Чекаємо на Nova'])->assertOk();
        $this->actingAs($owner)->postJson(route('servers.seek.reply', $id), ['server_id' => $server->id, 'body' => 'Ще раз'])->assertInvalid(['seek']);
        $this->assertSame(1, $leader->notifications()->count());

        $this->actingAs($leader)->get(route('servers.seek'))->assertInertia(fn (Assert $page) => $page->component('servers/seek')
            ->where('posts.0.author.name', 'Північ')->where('posts.0.replies.0.server.slug', 'nova-rp')->has('authors', 1));
        $token = app(ApiTokens::class)->issue($owner, 'android');
        $this->withToken($token)->getJson('/api/v1/site/servers/seek')->assertOk()->assertJsonPath('servers.0.slug', 'nova-rp')->assertJsonPath('posts.0.id', $id);
        $this->actingAs($leader)->postJson(route('servers.seek.close', $id))->assertOk();
        $this->actingAs($owner)->get(route('servers.seek'))->assertInertia(fn (Assert $page) => $page->has('posts', 0));
    }
}
