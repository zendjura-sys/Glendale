<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyEvent;
use App\Models\FamilyMap;
use App\Models\FamilyMapMark;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** T48: мапа сім’ї — своя картинка, мітки за видами, права рангів, історія, подія й чат. */
class FamilyMapTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Family $family;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::fake('local');
        Storage::fake('public');
        $server = GtaServer::query()->create(['slug' => 'map-rp', 'name' => 'Map RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
        $this->url = '/f/'.$this->family->slug.'/map';
    }

    private function mate(int $rank = 1): User
    {
        $user = User::factory()->create();
        FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => $user->id, 'rp_nickname' => 'Rocco_'.$user->id, 'static_id' => (string) random_int(100, 99999), 'rank' => $rank, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);

        return $user;
    }

    private function map(): FamilyMap
    {
        $this->actingAs($this->owner)->post($this->url, ['name' => 'Місто', 'image' => UploadedFile::fake()->image('map.png', 1200, 800)])->assertRedirect();

        return FamilyMap::query()->latest('id')->firstOrFail();
    }

    /** @return array<string, mixed> */
    private function data(string $title = 'Збір біля банку'): array
    {
        return ['kind' => 'meet', 'title' => $title, 'note' => 'О 20:00', 'x' => 0.25, 'y' => 0.5];
    }

    public function test_leader_adds_a_private_map_that_only_members_can_open(): void
    {
        $mate = $this->mate();
        $this->actingAs($mate)->post($this->url, ['name' => 'Чужа', 'image' => UploadedFile::fake()->image('m.png')])->assertForbidden();
        $map = $this->map();
        $this->assertSame([1200, 800], [$map->width, $map->height]);
        Storage::disk('local')->assertExists($map->image_path);
        $this->assertSame([], Storage::disk('public')->allFiles('family-maps-tmp'));

        $this->actingAs($mate)->get("{$this->url}/{$map->id}/image")->assertOk();
        $this->actingAs(User::factory()->create())->get("{$this->url}/{$map->id}/image")->assertForbidden();

        // Нова картинка не чіпає міток, стара зникає з диска.
        $this->actingAs($this->owner)->post("{$this->url}/{$map->id}/marks", $this->data())->assertRedirect();
        $old = $map->image_path;
        $this->actingAs($this->owner)->post("{$this->url}/{$map->id}", ['name' => 'Місто 2', 'image' => UploadedFile::fake()->image('n.png', 900, 900)])->assertRedirect();
        Storage::disk('local')->assertMissing($old);
        $this->assertSame(1, $map->marks()->count());

        $this->actingAs($this->owner)->delete("{$this->url}/{$map->id}")->assertRedirect();
        $this->assertSame([], Storage::disk('local')->allFiles('family-maps'));
        foreach (['MAP_CREATE', 'MAP_UPDATE', 'MAP_DELETE'] as $action) {
            $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => $action]);
        }
    }

    public function test_marks_follow_ranks_and_keep_their_history(): void
    {
        $map = $this->map();
        [$author, $other] = [$this->mate(), $this->mate()];
        $this->actingAs($author)->post("{$this->url}/{$map->id}/marks", $this->data())->assertRedirect();
        $mark = FamilyMapMark::query()->firstOrFail();

        // Чужу мітку рядовий не чіпає, свою — змінює й пересуває.
        $this->actingAs($other)->patch("{$this->url}/marks/{$mark->id}", $this->data('Моє'))->assertForbidden();
        $this->actingAs($other)->delete("{$this->url}/marks/{$mark->id}")->assertForbidden();
        $this->actingAs($author)->patch("{$this->url}/marks/{$mark->id}", ['x' => 0.75] + $this->data('Збір біля порту'))->assertRedirect();
        $this->assertSame(0.75, $mark->fresh()?->x);

        // Прибрана мітка зникає з мапи, але керівництво її повертає.
        $this->actingAs($author)->delete("{$this->url}/marks/{$mark->id}")->assertRedirect();
        $this->actingAs($author)->get($this->url)->assertInertia(fn ($page) => $page->has('maps.0.marks', 0)->has('maps.0.removed', 0));
        $this->actingAs($author)->post("{$this->url}/marks/{$mark->id}/restore")->assertForbidden();
        $this->actingAs($this->owner)->post("{$this->url}/marks/{$mark->id}/restore")->assertRedirect();
        $this->actingAs($this->owner)->get($this->url)->assertInertia(fn ($page) => $page
            ->where('maps.0.marks.0.title', 'Збір біля порту')
            ->where('maps.0.marks.0.history.0.label', 'Повернуто')
            ->has('maps.0.marks.0.history', 5));

        // Ранг без права міток не ставить; вийти за край мапи не можна.
        $this->family->update(['permissions' => ['map.marks' => [5, 6, 7, 8, 9]]]);
        $this->actingAs($author)->post("{$this->url}/{$map->id}/marks", $this->data())->assertForbidden();
        $this->actingAs($this->owner)->post("{$this->url}/{$map->id}/marks", ['x' => 1.2] + $this->data())->assertSessionHasErrors('x');
    }

    public function test_mark_becomes_event_place_and_goes_to_family_chat(): void
    {
        $map = $this->map();
        $member = $this->family->activeMembers()->firstOrFail();
        $event = FamilyEvent::query()->create(['family_id' => $this->family->id, 'created_by' => $member->id, 'title' => 'Бізвар', 'type' => 'bizwar', 'starts_at' => now()->addDay(), 'status' => FamilyEvent::STATUS_PLANNED]);
        $this->actingAs($this->owner)->post("{$this->url}/{$map->id}/marks", $this->data());
        $mark = FamilyMapMark::query()->firstOrFail();

        $this->actingAs($this->mate())->post("{$this->url}/marks/{$mark->id}/event", ['event' => $event->id])->assertForbidden();
        $this->actingAs($this->owner)->post("{$this->url}/marks/{$mark->id}/event", ['event' => $event->id])->assertRedirect();
        $this->actingAs($this->owner)->get('/f/'.$this->family->slug.'/events')
            ->assertInertia(fn ($page) => $page->where('events.0.place.title', 'Збір біля банку')->where('events.0.place.href', "{$this->url}?mark={$mark->id}"));

        $this->actingAs($this->owner)->post("{$this->url}/marks/{$mark->id}/chat")->assertRedirect();
        $message = Message::query()->where('user_id', $this->owner->id)->latest('id')->firstOrFail();
        $this->assertSame("{$this->url}?mark={$mark->id}", $message->meta['card']['href']);

        // Свою мітку в лобі не показуємо, чужу — так.
        $this->actingAs($this->owner)->getJson('/me/now')->assertJsonCount(0, 'map_marks');
        $this->actingAs($this->mate())->getJson('/me/now')->assertJsonPath('map_marks.0.title', 'Збір біля банку');

        // Прибрали мітку — подія лишається без місця.
        $this->actingAs($this->owner)->delete("{$this->url}/marks/{$mark->id}");
        $this->assertNull($event->fresh()?->map_mark_id);
    }

    public function test_app_uses_the_same_routes_and_other_family_is_out_of_reach(): void
    {
        $map = $this->map();
        $token = app(ApiTokens::class)->issue($this->owner, 'android');
        $this->withToken($token)->postJson("/api/v1/site{$this->url}/{$map->id}/marks", $this->data())->assertSuccessful();
        $this->withToken($token)->getJson("/api/v1/site{$this->url}")->assertOk()
            ->assertJsonPath('maps.0.marks.0.title', 'Збір біля банку')->assertJsonPath('family.sections.map', true);

        $foreign = User::factory()->create();
        $family = app(FamilyService::class)->create($foreign, ['server_id' => $this->family->server_id, 'name' => 'Tattaglia', 'tag' => 'TAT', 'rp_nickname' => 'Bruno_T', 'static_id' => '8']);
        $this->app['auth']->forgetGuards();
        $this->actingAs($foreign)->get("/f/{$family->slug}/map/{$map->id}/image")->assertNotFound();
    }
}
