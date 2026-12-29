<?php

namespace Tests\Feature;

use App\Models\Track;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MobileApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_feed_and_post(): void
    {
        $user = User::factory()->create(['email' => 'player@gamecon.test']);

        $this->getJson('/api/v1/me')->assertUnauthorized();

        $token = $this->postJson('/api/v1/auth/login', [
            'email' => 'player@gamecon.test',
            'password' => 'password',
            'device' => 'GameCon',
        ])->assertOk()->json('token');

        $this->assertIsString($token);

        $this->withToken($token)->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('user.email', 'player@gamecon.test');

        $this->withToken($token)->getJson('/api/v1/feed')
            ->assertOk()
            ->assertJsonStructure(['tab', 'posts' => ['data', 'current_page']]);

        $this->withToken($token)->postJson('/api/v1/posts', [
            'body' => 'Перший запис із застосунку',
            'visibility' => 'public',
        ])->assertCreated()->assertJsonPath('post.body', 'Перший запис із застосунку');

        $this->withToken($token)->getJson('/api/v1/friends')->assertOk()->assertJsonPath('counts.all', 0);
        $this->withToken($token)->getJson('/api/v1/messages')->assertOk()->assertJsonStructure(['conversations', 'unread']);
        $this->withToken($token)->getJson('/api/v1/communities')->assertOk();
        $this->withToken($token)->getJson('/api/v1/music')->assertOk();
        $this->withToken($token)->getJson('/api/v1/cinema')->assertOk();
        $this->withToken($token)->getJson('/api/v1/families')->assertOk();
        $this->withToken($token)->getJson('/api/v1/servers')->assertOk();
        $this->withToken($token)->getJson('/api/v1/notifications')->assertOk();

        $this->withToken($token)->postJson('/api/v1/logout')->assertOk();
        $this->withToken($token)->getJson('/api/v1/me')->assertUnauthorized();
    }

    public function test_register_and_discord_start(): void
    {
        $this->postJson('/api/v1/auth/register', [
            'first_name' => 'Марко',
            'last_name' => 'Скалетта',
            'email' => 'marco@gamecon.test',
            'password' => 'password-123',
            'password_confirmation' => 'password-123', 'birthday' => '2000-01-01', 'terms' => '1',
        ])->assertCreated()->assertJsonPath('user.first_name', 'Марко');

        app(SiteSettings::class)->put([
            'discord_client_id' => '123456789012345678',
        ]);
        app(SiteSettings::class)->putSecret('discord_client_secret', 'discord-secret-value-123456');

        $this->postJson('/api/v1/auth/discord')
            ->assertOk()
            ->assertJsonStructure(['url']);
    }

    public function test_app_registration_with_email_verification_sends_letter_and_explains_block(): void
    {
        Notification::fake();
        app(SiteSettings::class)->put(['email_verification' => true]);

        // Те саме, що надсилає застосунок: terms як true, без ніка.
        $response = $this->postJson('/api/v1/auth/register', [
            'first_name' => 'Оля',
            'last_name' => '',
            'email' => 'olya@gamecon.test',
            'password' => 'password-123',
            'password_confirmation' => 'password-123',
            'birthday' => '2001-05-04',
            'terms' => true,
            'device' => 'GameCon Flutter',
        ])->assertCreated()
            ->assertJsonPath('user.email_verified', false)
            ->assertJsonPath('user.email_verification_required', true);

        $user = User::query()->where('email', 'olya@gamecon.test')->firstOrFail();
        Notification::assertSentTo($user, VerifyEmail::class);

        $token = $response->json('token');
        // Профіль і повторний лист доступні й без підтвердження.
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.email_verified', false);
        $this->withToken($token)->postJson('/api/v1/email/verification-notification')->assertOk()->assertJsonPath('sent', true);
        Notification::assertSentToTimes($user, VerifyEmail::class, 2);
        // Решта — зрозуміла відмова з кодом, а не англійське «not verified».
        $this->withToken($token)->getJson('/api/v1/user/subscription-status')
            ->assertForbidden()->assertJsonPath('code', 'email_unverified');

        $user->markEmailAsVerified();
        $this->withToken($token)->getJson('/api/v1/user/subscription-status')->assertOk();
        $this->withToken($token)->postJson('/api/v1/email/verification-notification')->assertOk()->assertJsonPath('verified', true);
    }

    public function test_album_playlist_and_friend_request_state(): void
    {
        Storage::fake('public');
        $user = User::factory()->create(['email' => 'player@gamecon.test']);
        $other = User::factory()->create();
        $token = $this->postJson('/api/v1/auth/login', [
            'email' => 'player@gamecon.test',
            'password' => 'password',
        ])->assertOk()->json('token');

        $album = $this->withToken($token)->postJson('/api/v1/albums', [
            'title' => 'Літо',
            'privacy' => 'friends',
        ])->assertCreated()->assertJsonPath('album.title', 'Літо')->json('album.id');

        $this->withToken($token)->post('/api/v1/albums/'.$album.'/photos', [
            'photos' => [UploadedFile::fake()->image('shot.jpg')],
        ])->assertCreated()->assertJsonPath('count', 1);

        $this->withToken($token)->postJson('/api/v1/music/playlists', [
            'title' => 'Ніч',
            'is_public' => false,
        ])->assertCreated()->assertJsonPath('playlist.title', 'Ніч');

        $this->withToken($token)->postJson('/api/v1/friends/'.$other->username)
            ->assertOk()
            ->assertJsonPath('relation', 'outgoing');

        $this->withToken($token)->getJson('/api/v1/people?q='.urlencode($other->username))
            ->assertOk()
            ->assertJsonPath('users.data.0.relation', 'outgoing');

        $this->withToken($token)->deleteJson('/api/v1/friends/'.$other->username)
            ->assertOk()
            ->assertJsonPath('relation', 'none');
    }

    public function test_app_uploads_a_track_with_token(): void
    {
        Storage::fake('public');
        $user = User::factory()->create();
        $token = app(ApiTokens::class)->issue($user, 'android');

        // Раніше застосунок отримував 500 (ArgumentCountError): міст не передавав AudioProbe у TrackController::store.
        $this->withToken($token)->post('/api/v1/music/tracks', [
            'audio' => UploadedFile::fake()->create('song.mp3', 800, 'audio/mpeg'),
            'title' => 'Респаун',
            'artist' => 'Lag Spike',
            'duration' => 201,
        ], ['Accept' => 'application/json'])->assertCreated()
            ->assertJsonPath('track.title', 'Респаун')
            ->assertJsonPath('track.in_library', true);

        $track = Track::query()->sole();
        $this->assertSame($user->id, $track->user_id);
        Storage::disk('public')->assertExists($track->path);
    }

    public function test_wrong_password(): void
    {
        User::factory()->create(['email' => 'player@gamecon.test']);

        $this->postJson('/api/v1/auth/login', [
            'email' => 'player@gamecon.test',
            'password' => 'nope-nope',
        ])->assertUnprocessable()->assertJsonValidationErrors('email');
    }

    /** Швидкий старт застосунку: /me легкий, а прапорці плагінів ті самі, що й поштучна перевірка. */
    public function test_me_is_light_and_plugin_flags_match_single_checks(): void
    {
        $user = User::factory()->create();
        $token = app(ApiTokens::class)->issue($user, 'android');

        $response = $this->withToken($token)->getJson('/api/v1/me')->assertOk();
        $this->assertArrayNotHasKey('lobby_catalog', $response->json('user'));
        $this->assertLessThan(40_000, strlen((string) $response->getContent()));

        $this->actingAs($user);
        $plugins = app(Plugins::class);
        $flags = $plugins->flags();
        $this->assertNotEmpty($flags);
        foreach ($flags as $key => $on) {
            $this->assertSame($plugins->on($key), $on, $key);
        }
        $this->assertSame($flags, $response->json('user.plugins'));
    }

    /** Лобі застосунку бере з /me/now лише «Паті» (?only=party) — інші розділи не рахуються. */
    public function test_lobby_now_returns_only_requested_sections(): void
    {
        $user = User::factory()->create();
        $token = app(ApiTokens::class)->issue($user, 'android');

        $full = $this->withToken($token)->getJson('/api/v1/site/me/now')->assertOk()->json();
        $this->assertArrayHasKey('shifts', $full);
        $this->assertArrayHasKey('party', $full);

        $only = $this->withToken($token)->getJson('/api/v1/site/me/now?only=party')->assertOk()->json();
        $this->assertSame(['party'], array_keys($only));
        $this->assertSame($full['party'], $only['party']);
    }
}
