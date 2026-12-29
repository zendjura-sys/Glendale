<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\Family;
use App\Models\FamilyAuditLog;
use App\Models\FamilyMap;
use App\Models\FamilyMember;
use App\Models\FamilyRally;
use App\Models\GroupAbsence;
use App\Models\GtaServer;
use App\Models\User;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Models\WebPushSubscription;
use App\Notifications\FamilyActivity;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyService;
use App\Services\Notify\NotifyActions;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

/** Терміновий збір сім’ї: кличе лише той, кому можна, і лише тих, хто в грі чи в голосовій. */
class FamilyRallyTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Family $family;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $server = GtaServer::query()->create(['slug' => 'rally-rp', 'name' => 'Rally RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
        $this->url = '/f/'.$this->family->slug.'/rally';
    }

    /** @param  array<string, mixed>  $prefs */
    private function mate(int $rank = 1, bool $playing = true, array $prefs = []): User
    {
        $user = User::factory()->create(['preferences' => $prefs]);
        if ($playing) {
            $user->forceFill(['playing_kind' => 'game', 'playing_label' => 'GTA V', 'playing_until' => now()->addHour()])->save();
        }
        FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => $user->id, 'rp_nickname' => 'Rocco_'.$user->id, 'static_id' => (string) (1000 + $user->id), 'rank' => $rank, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);

        return $user;
    }

    /** Застосунок чи програма для ПК: вхід за ключем. */
    private function client(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken(app(ApiTokens::class)->issue($user, 'test'));
    }

    public function test_only_people_in_game_or_voice_are_called(): void
    {
        Notification::fake();
        $playing = $this->mate();
        $focus = $this->mate(playing: false, prefs: ['game_focus' => ['since' => now()->toIso8601String(), 'game' => 'GTA V']]);
        $voice = $this->mate(playing: false);
        $room = VoiceRoom::query()->create(['owner_type' => 'family', 'owner_id' => $this->family->id, 'name' => 'Рація', 'created_by' => $this->owner->id]);
        VoiceParticipant::query()->create(['voice_room_id' => $room->id, 'user_id' => $voice->id, 'joined_at' => now()]);
        $offline = $this->mate(playing: false);
        $dnd = $this->mate(prefs: ['presence' => 'dnd']);
        $quiet = $this->mate(prefs: ['quiet_enabled' => true, 'quiet_from' => '00:00', 'quiet_to' => '00:00']);
        $away = $this->mate();
        GroupAbsence::query()->create(['group_kind' => 'family', 'group_id' => $this->family->id, 'user_id' => $away->id, 'starts_on' => now()->subDay()->toDateString(), 'ends_on' => now()->addDays(3)->toDateString()]);

        $this->actingAs($this->owner)->postJson($this->url, ['place' => 'Банк на Легіоні', 'note' => 'Троє на авто'])
            ->assertOk()->assertJsonPath('called', 3)->assertJsonPath('rally.place', 'Банк на Легіоні')->assertJsonPath('rally.my', 'going');

        foreach ([$playing, $focus, $voice] as $user) {
            Notification::assertSentTo($user, FamilyActivity::class, fn (FamilyActivity $n) => $n->kind === 'rally' && str_contains($n->text, 'Банк на Легіоні — Троє на авто'));
        }
        foreach ([$offline, $dnd, $quiet, $away, $this->owner] as $user) {
            Notification::assertNotSentTo($user, FamilyActivity::class);
        }
        $this->assertSame('RALLY_CALL', FamilyAuditLog::query()->latest('id')->value('action'));
    }

    public function test_rank_right_pause_and_a_single_rally_at_a_time(): void
    {
        $novice = $this->mate(1);
        $officer = $this->mate(5);
        $this->actingAs($novice)->postJson($this->url, ['place' => 'Порт'])->assertForbidden();
        $this->actingAs($novice)->getJson($this->url)->assertOk()->assertJsonPath('can_call', false)->assertJsonPath('rally', null);
        $this->actingAs(User::factory()->create())->getJson($this->url)->assertForbidden();

        $this->actingAs($officer)->postJson($this->url, ['place' => ' '])->assertStatus(422);
        $this->actingAs($officer)->postJson($this->url, ['place' => 'Порт'])->assertOk();
        $this->actingAs($this->owner)->postJson($this->url, ['place' => 'Банк'])->assertStatus(422)->assertJsonPath('message', 'Збір уже триває — натисніть «Їду».');

        $rally = FamilyRally::query()->firstOrFail();
        $this->actingAs($novice)->postJson("{$this->url}/{$rally->id}/close")->assertForbidden();
        $this->actingAs($officer)->postJson("{$this->url}/{$rally->id}/close")->assertOk()->assertJsonPath('rally', null);
        $this->actingAs($officer)->postJson($this->url, ['place' => 'Банк'])->assertStatus(422);
        $this->travel(6)->minutes();
        $this->actingAs($officer)->postJson($this->url, ['place' => 'Банк'])->assertOk();
        // Закривається само.
        $this->travel(16)->minutes();
        $this->actingAs($novice)->getJson($this->url)->assertJsonPath('rally', null);
        $late = FamilyRally::query()->latest('id')->firstOrFail();
        $this->actingAs($novice)->postJson("{$this->url}/{$late->id}/reply", ['going' => true])->assertStatus(422);
    }

    public function test_replies_show_who_is_coming_and_can_be_changed(): void
    {
        $mate = $this->mate();
        $this->actingAs($this->owner)->postJson($this->url, ['place' => 'Порт'])->assertOk();
        $rally = FamilyRally::query()->firstOrFail();
        $this->actingAs($mate)->getJson('/me/now?only=rallies')->assertOk()->assertJsonPath('rallies.0.place', 'Порт')->assertJsonPath('rallies.0.my', null);
        $this->actingAs($mate)->postJson("{$this->url}/{$rally->id}/reply", ['going' => true])->assertOk()->assertJsonCount(2, 'rally.going')->assertJsonPath('rally.my', 'going');
        $this->actingAs($mate)->postJson("{$this->url}/{$rally->id}/reply", ['going' => false])->assertOk()->assertJsonCount(1, 'rally.going')->assertJsonPath('rally.cant', 1);
        $this->actingAs($mate)->getJson('/me/now?only=rallies')->assertJsonPath('rallies', []);
    }

    public function test_mark_from_the_map_gives_place_and_link_but_only_own_family_marks(): void
    {
        $map = FamilyMap::query()->create(['family_id' => $this->family->id, 'name' => 'Місто', 'image_path' => 'x.png', 'width' => 10, 'height' => 10]);
        $mark = $map->marks()->create(['kind' => 'territory', 'title' => 'Склад', 'x' => .1, 'y' => .2]);
        $this->actingAs($this->owner)->getJson($this->url)->assertJsonPath('places.0.title', 'Склад');
        $this->actingAs($this->owner)->postJson($this->url, ['mark' => $mark->id + 5])->assertStatus(422);
        $this->actingAs($this->owner)->postJson($this->url, ['mark' => $mark->id])->assertOk()
            ->assertJsonPath('rally.place', 'Склад')->assertJsonPath('rally.href', "/f/{$this->family->slug}/map?mark={$mark->id}");
    }

    public function test_push_passes_game_focus_and_carries_both_answers(): void
    {
        Queue::fake([SendPushNotification::class]);
        $focus = $this->mate(playing: false, prefs: ['game_focus' => ['since' => now()->toIso8601String(), 'game' => 'GTA V']]);
        WebPushSubscription::query()->create(['user_id' => $focus->id, 'endpoint' => 'https://push.example/1', 'endpoint_hash' => hash('sha256', '1'), 'p256dh' => 'a', 'auth' => 'b']);
        $this->actingAs($this->owner)->postJson($this->url, ['place' => 'Порт'])->assertOk()->assertJsonPath('called', 1);
        Queue::assertPushed(SendPushNotification::class, fn (SendPushNotification $job) => $job->userId === $focus->id && $job->ttl === 900);

        $rally = FamilyRally::query()->firstOrFail();
        $actions = NotifyActions::for(['kind' => 'family_rally', 'family_id' => $this->family->id, 'rally_id' => $rally->id]);
        $this->assertSame(['Їду', 'Не можу'], array_column($actions, 'label'));
        $this->actingAs($focus)->postJson($actions[1]['path'], $actions[1]['body'])->assertOk()->assertJsonPath('rally.my', 'cant');
    }

    public function test_overlay_shows_the_rally_in_game_until_answered(): void
    {
        $mate = $this->mate(prefs: ['game_focus' => ['since' => now()->toIso8601String(), 'game' => 'GTA V']]);
        $this->client($this->owner)->postJson('/api/v1/site'.$this->url, ['place' => 'Порт'])->assertOk();
        $overlay = '/api/v1/site/pc/chat-overlay?kinds[]=direct';
        $this->client($mate)->getJson($overlay)->assertOk()->assertJsonPath('quiet', 'focus')->assertJsonPath('rally.place', 'Порт');
        $this->client($this->owner)->getJson($overlay)->assertJsonPath('rally', null);
        $rally = FamilyRally::query()->firstOrFail();
        $this->client($mate)->postJson("/api/v1/site{$this->url}/{$rally->id}/reply", ['going' => true])->assertOk();
        $this->client($mate)->getJson($overlay)->assertJsonPath('rally', null);
    }

    public function test_switched_off_plugin_or_section_hides_everything(): void
    {
        $chat = app(FamilyChat::class)->ensure($this->family);
        $this->client($this->owner)->getJson('/api/v1/messages/'.$chat?->id)->assertOk()->assertJsonPath('conversation.rally_family.slug', $this->family->slug);
        app(Plugins::class)->set('family_rally', false);
        $this->client($this->owner)->getJson('/api/v1/site'.$this->url)->assertNotFound();
        $this->client($this->owner)->getJson('/api/v1/site/me/now?only=rallies')->assertJsonPath('rallies', []);
        $this->client($this->owner)->getJson('/api/v1/messages/'.$chat?->id)->assertJsonPath('conversation.rally_family', null);
    }
}
