<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\GtaServer;
use App\Models\InviteLink;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use App\Services\Families\FamilyTemplates;
use App\Services\InviteLinks;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** Вітальний шлях сім’ї: створення за 3 кроки — сервер і назва, шаблон, запрошення з текстом оголошення. */
class FamilyWelcomeTest extends TestCase
{
    use RefreshDatabase;

    private function server(string $slug = 'w-rp'): GtaServer
    {
        return GtaServer::query()->create(['slug' => $slug, 'name' => 'Welcome RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
    }

    public function test_create_page_offers_builtin_and_server_templates(): void
    {
        $server = $this->server();
        $other = app(FamilyService::class)->create(User::factory()->create(), ['server_id' => $server->id, 'name' => 'Donors', 'tag' => 'DNR', 'rp_nickname' => 'Don_Or', 'static_id' => '1']);
        app(FamilyTemplates::class)->share($other, true);

        $this->actingAs(User::factory()->create())->get('/families/create')->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('templates.builtin', count(FamilyTemplates::BUILTIN))
                ->where("templates.servers.{$server->id}.0.key", 'family:'.$other->id));
    }

    public function test_leader_creates_family_with_template_and_gets_invite_and_announcement(): void
    {
        $server = $this->server();
        $leader = User::factory()->create();

        $response = $this->actingAs($leader)->post('/families', [
            'server_id' => $server->id, 'name' => 'Scaletta', 'tag' => 'SCL', 'description' => 'Бізвари щовечора.',
            'rp_nickname' => 'Marco_Scaletta', 'static_id' => '12345', 'template' => 'crime',
        ]);
        $family = Family::query()->where('tag', 'SCL')->firstOrFail();
        $response->assertRedirect('/f/'.$family->slug.'?welcome=1');

        // Шаблон застосовано одразу: ранги «Кримінальної сім’ї».
        $this->assertSame('Дон', $family->fresh()->rankTitles()[10]);

        $this->actingAs($leader)->get('/f/'.$family->slug.'?welcome=1')->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('welcome.invite', fn (string $url) => str_contains($url, '/join/'))
                ->where('welcome.announcement', fn (string $text) => str_contains($text, '[SCL] Scaletta') && str_contains($text, 'Welcome RP') && str_contains($text, '/join/')));
        // Повторне відкриття — те саме посилання, без нових записів.
        $this->actingAs($leader)->get('/f/'.$family->slug.'?welcome=1')->assertOk();
        $this->assertSame(1, InviteLink::query()->where('subject_id', $family->id)->where('kind', InviteLink::FAMILY)->count());

        // Без ?welcome — картки немає.
        $this->actingAs($leader)->get('/f/'.$family->slug)->assertInertia(fn (AssertableInertia $page) => $page->where('welcome', null));
    }

    public function test_invited_player_joins_right_away(): void
    {
        $server = $this->server();
        $leader = User::factory()->create();
        $family = app(FamilyService::class)->create($leader, ['server_id' => $server->id, 'name' => 'Fresh', 'tag' => 'FRS', 'rp_nickname' => 'Lead_Er', 'static_id' => '2']);
        $invite = app(InviteLinks::class)->familyWelcome($leader, $family)['invite'];
        $token = basename(parse_url($invite, PHP_URL_PATH) ?: '');

        $player = User::factory()->create();
        $this->actingAs($player)->post('/join/'.$token, ['rp_nickname' => 'New_Bie', 'static_id' => '3'])->assertRedirect();
        $this->assertTrue($family->members()->where('user_id', $player->id)->where('status', 'active')->exists());
    }

    public function test_app_gets_invite_and_announcement_through_bridge(): void
    {
        $server = $this->server();
        $leader = User::factory()->create();
        $family = app(FamilyService::class)->create($leader, ['server_id' => $server->id, 'name' => 'Bridge', 'tag' => 'BRG', 'rp_nickname' => 'Bri_Dge', 'static_id' => '4']);
        $token = app(ApiTokens::class)->issue($leader, 'android');

        $this->withToken($token)->postJson("/api/v1/site/f/{$family->slug}/invite-link")->assertOk()
            ->assertJson(fn ($json) => $json->where('url', fn (string $url) => str_contains($url, '/join/'))
                ->where('announcement', fn (string $text) => str_contains($text, '[BRG] Bridge'))->etc());

        $stranger = app(ApiTokens::class)->issue(User::factory()->create(), 'android');
        $this->withToken($stranger)->postJson("/api/v1/site/f/{$family->slug}/invite-link")->assertForbidden();
    }
}
