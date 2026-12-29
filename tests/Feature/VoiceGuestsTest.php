<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\User;
use App\Models\VoiceGuest;
use App\Models\VoiceGuestLink;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Services\Antispam\IpBans;
use App\Services\CommunityService;
use App\Services\Families\FamilyService;
use App\Services\Voice\VoiceGuests;
use App\Services\Voice\VoiceRooms;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Гість у голосовій (T118): лише голос, дві години, троє, і господар завжди може прибрати. */
class VoiceGuestsTest extends TestCase
{
    use RefreshDatabase;

    private User $host;

    private VoiceRoom $room;

    protected function setUp(): void
    {
        parent::setUp();
        Http::fake(['*' => Http::response([])]);
        config(['antifraud.human_check' => false]);
        $settings = app(SiteSettings::class);
        $settings->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        $settings->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
        app(Plugins::class)->set(VoiceGuests::PLUGIN, true);
        $this->host = User::factory()->create();
        $community = app(CommunityService::class)->create($this->host, ['name' => 'Нічна зміна', 'type' => Community::TYPE_PUBLIC]);
        $this->room = VoiceRoom::query()->create(['owner_type' => VoiceRoom::OWNER_COMMUNITY, 'owner_id' => $community->id, 'name' => 'Загальна', 'position' => 0]);
    }

    private function enter(User $user): void
    {
        $this->event('participant_joined', 'u'.$user->id);
    }

    private function event(string $event, string $identity): void
    {
        app(VoiceRooms::class)->webhook(['event' => $event, 'room' => ['name' => $this->room->livekitName()], 'participant' => ['identity' => $identity]]);
    }

    private function token(): string
    {
        $url = (string) $this->actingAs($this->host)->postJson("/voice/rooms/{$this->room->id}/guest-link")->assertOk()->json('url');
        $this->app['auth']->forgetGuards();

        return substr($url, (int) strrpos($url, '/') + 1);
    }

    /** @return array<string, mixed> */
    private function claims(string $jwt): array
    {
        return (array) json_decode((string) base64_decode(strtr(explode('.', $jwt)[1], '-_', '+/')), true);
    }

    public function test_guest_may_only_talk(): void
    {
        $token = $this->token();
        // Нікого в кімнаті — гостя самого не пускаємо.
        $this->postJson("/voice-guest/{$token}", ['name' => 'Тарас'])->assertForbidden();
        $this->enter($this->host);
        $this->get("/voice-guest/{$token}")->assertOk()->assertHeader('X-Robots-Tag', 'noindex, nofollow')
            ->assertInertia(fn (Assert $p) => $p->component('join/voice-guest', false)->where('refusal', null)->where('room.name', 'Загальна'));

        $access = $this->postJson("/voice-guest/{$token}", ['name' => ' Тарас  К '])->assertOk()->json();
        $claims = $this->claims($access['token']);
        $this->assertSame('Тарас К (гість)', $claims['name']);
        $this->assertSame(['microphone'], $claims['video']['canPublishSources']);
        $this->assertFalse($claims['video']['canPublishData']);
        $this->assertLessThanOrEqual(time() + 120, $claims['exp']);
        $this->assertSame($this->room->livekitName(), $claims['video']['room']);

        $this->event('participant_joined', $access['identity']);
        $state = $this->actingAs($this->host)->getJson("/voice/community/{$this->room->owner_id}")->assertOk();
        $this->assertSame('Тарас К', $state->json('rooms.0.guests.0.name'));
        $this->assertSame(1, $state->json('rooms.0.count'));
        $this->assertNotNull($state->json('rooms.0.guest_link.url'));
        // Чат і профілі гостю як були закриті, так і лишаються.
        $this->app['auth']->forgetGuards();
        $this->getJson("/voice/community/{$this->room->owner_id}")->assertUnauthorized();
        $this->postJson("/voice/rooms/{$this->room->id}/join")->assertUnauthorized();
    }

    public function test_old_foreign_and_closed_links_do_not_work(): void
    {
        $this->enter($this->host);
        $token = $this->token();
        $this->assertSame($token, $this->token());
        $this->postJson('/voice-guest/'.str_repeat('x', 40), ['name' => 'Тарас'])->assertForbidden();
        $access = $this->postJson("/voice-guest/{$token}", ['name' => 'Тарас'])->assertOk()->json();
        $this->event('participant_joined', $access['identity']);

        $this->travel(121)->minutes();
        $this->get("/voice-guest/{$token}")->assertOk()->assertInertia(fn (Assert $p) => $p->component('join/voice-guest', false)->where('room', null));
        $this->postJson("/voice-guest/{$token}", ['name' => 'Тарас'])->assertForbidden();
        // Дві години минули — розмова гостя завершується.
        $this->assertSame(1, app(VoiceGuests::class)->sweep());
        $this->assertNotNull(VoiceGuest::query()->sole()->left_at);

        $new = $this->token();
        $this->assertNotSame($token, $new);
        $this->actingAs($this->host)->deleteJson("/voice/rooms/{$this->room->id}/guest-link")->assertOk()->assertJsonPath('rooms.0.guest_link', null);
        $this->postJson("/voice-guest/{$new}", ['name' => 'Тарас'])->assertForbidden();
    }

    public function test_three_guests_at_most_and_removed_one_does_not_return(): void
    {
        $this->enter($this->host);
        $token = $this->token();
        foreach (['Один', 'Другий', 'Третій'] as $i => $name) {
            $id = $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.'.($i + 1)])->postJson("/voice-guest/{$token}", ['name' => $name])->assertOk()->json('identity');
            $this->event('participant_joined', $id);
        }
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.9'])->postJson("/voice-guest/{$token}", ['name' => 'Четвертий'])->assertForbidden();

        $guest = VoiceGuest::query()->where('name', 'Другий')->sole();
        $stranger = User::factory()->create();
        $this->actingAs($stranger)->deleteJson("/voice/rooms/{$this->room->id}/guests/{$guest->id}")->assertForbidden();
        $this->actingAs($this->host)->deleteJson("/voice/rooms/{$this->room->id}/guests/{$guest->id}")->assertOk()->assertJsonCount(2, 'rooms.0.guests');
        $this->app['auth']->forgetGuards();
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.2'])->postJson("/voice-guest/{$token}", ['name' => 'Інше'])->assertForbidden();
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.9'])->postJson("/voice-guest/{$token}", ['name' => 'Четвертий'])->assertOk();
        // Старий токен після прибирання: сервер голосу впустив — одразу виводимо.
        $this->event('participant_joined', $guest->identity());
        $this->assertNotNull($guest->refresh()->left_at);
    }

    public function test_banned_address_cannot_enter(): void
    {
        $this->enter($this->host);
        $token = $this->token();
        app(IpBans::class)->banIp(User::factory()->create(['role' => User::ROLE_ADMIN]), '10.1.1.1', null, null);
        $this->withServerVariables(['REMOTE_ADDR' => '10.1.1.1'])->postJson("/voice-guest/{$token}", ['name' => 'Тарас'])->assertForbidden();
        $this->assertSame(0, VoiceGuest::query()->count());
    }

    public function test_guests_leave_with_the_last_member_and_never_meet_teens(): void
    {
        $this->enter($this->host);
        $token = $this->token();
        $first = $this->postJson("/voice-guest/{$token}", ['name' => 'Тарас'])->assertOk()->json('identity');
        $this->event('participant_joined', $first);
        $this->event('participant_left', 'u'.$this->host->id);
        $this->assertNotNull(VoiceGuest::query()->sole()->left_at);

        $this->enter($this->host);
        $second = $this->postJson("/voice-guest/{$token}", ['name' => 'Тарас'])->assertOk()->json('identity');
        $this->event('participant_joined', $second);
        $teen = User::factory()->create(['birthday' => now()->subYears(15)]);
        $this->enter($teen);
        $this->assertSame(0, VoiceGuest::query()->here()->count());
        $this->postJson("/voice-guest/{$token}", ['name' => 'Тарас'])->assertForbidden();
        $this->event('participant_left', 'u'.$teen->id);
        // Господар-підліток гостей не кличе.
        $this->host->forceFill(['birthday' => now()->subYears(16)])->save();
        $this->actingAs($this->host->refresh())->postJson("/voice/rooms/{$this->room->id}/guest-link")->assertForbidden();
    }

    public function test_family_needs_the_right_and_link_dies_with_it(): void
    {
        $server = GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $family = app(FamilyService::class)->create($this->host, ['server_id' => $server->id, 'name' => 'Scaletta', 'tag' => 'SCL', 'rp_nickname' => 'Marco_S', 'static_id' => '1']);
        $member = User::factory()->create();
        $family->members()->create(['user_id' => $member->id, 'rp_nickname' => 'Tony_M', 'static_id' => '2', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
        app(VoiceRooms::class)->list($family);
        $this->room = VoiceRoom::query()->where('owner_type', VoiceRoom::OWNER_FAMILY)->firstOrFail();
        $this->actingAs($member)->postJson("/voice/rooms/{$this->room->id}/guest-link")->assertForbidden();

        $link = app(VoiceGuests::class)->open($this->room, $this->host);
        $this->enter($member);
        Family::query()->whereKey($family->id)->update(['owner_id' => $member->id]);
        FamilyMember::query()->where('user_id', $this->host->id)->update(['rank' => 1]);
        $this->app->forgetScopedInstances();
        $this->app['auth']->forgetGuards();
        $this->postJson("/voice-guest/{$link->token}", ['name' => 'Тарас'])->assertForbidden();
    }

    public function test_human_check_is_required(): void
    {
        config(['antifraud.human_check' => true]);
        $this->enter($this->host);
        $this->postJson("/voice-guest/{$this->token()}", ['name' => 'Тарас'])->assertStatus(422)->assertJsonValidationErrors('human');
    }

    public function test_plugin_is_off_until_the_owner_turns_it_on(): void
    {
        $this->assertFalse(array_column((array) config('plugins'), 'default', 'key')[VoiceGuests::PLUGIN]);
        $token = $this->token();
        app(Plugins::class)->set(VoiceGuests::PLUGIN, false);
        $this->assertNotSame(200, $this->get("/voice-guest/{$token}")->getStatusCode());
        $this->actingAs($this->host)->postJson("/voice/rooms/{$this->room->id}/guest-link")->assertStatus(404);
        $this->assertSame(1, VoiceGuestLink::query()->count());
        $this->assertSame(0, VoiceParticipant::query()->count());
    }
}
