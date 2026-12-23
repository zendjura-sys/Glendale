<?php

namespace Tests\Feature;

use App\Models\GtaServer;
use App\Models\ServerClaim;
use App\Models\ServerEvent;
use App\Models\ServerNews;
use App\Models\ServerPartnership;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ServerPartnershipTest extends TestCase
{
    use RefreshDatabase;

    private const TEXT = 'Ми тримаємо сервер третій рік і хочемо ділитися новинами.';

    private User $owner;

    private User $admin;

    private GtaServer $server;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->owner = User::factory()->create();
        $this->admin = User::factory()->admin()->create();
        $this->server = GtaServer::query()->create(['slug' => 'nova-rp', 'name' => 'Nova RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->server->forceFill(['owner_id' => $this->owner->id, 'verified_at' => now()])->save();
    }

    private function approved(): ServerPartnership
    {
        $this->actingAs($this->owner)->post(route('servers.partnership.store', $this->server), ['message' => self::TEXT])->assertSessionHasNoErrors();
        $row = ServerPartnership::query()->sole();
        $this->actingAs($this->admin)->post(route('admin.server-partners.approve', $row))->assertSessionHasNoErrors();

        return $row->refresh();
    }

    public function test_verified_owner_applies_and_staff_decides_with_a_reason(): void
    {
        $url = route('servers.partnership.store', $this->server);
        $this->actingAs(User::factory()->create())->post($url, ['message' => self::TEXT])->assertForbidden();
        $this->server->update(['verified_at' => null]);
        $this->actingAs($this->owner)->post($url, ['message' => self::TEXT])->assertSessionHasErrors('message');
        $this->server->update(['verified_at' => now()]);
        $this->post($url, ['message' => self::TEXT])->assertSessionHasNoErrors();
        $this->post($url, ['message' => self::TEXT])->assertSessionHasErrors('message');

        $row = ServerPartnership::query()->sole();
        $this->post(route('admin.server-partners.approve', $row))->assertForbidden();
        $this->actingAs($this->admin)->post(route('admin.server-partners.reject', $row))->assertSessionHasErrors('note');
        $this->post(route('admin.server-partners.reject', $row), ['note' => 'Додайте опис сервера'])->assertSessionHasNoErrors();
        $this->assertSame(['requested', 'rejected'], array_column($row->refresh()->history, 'action'));
        $this->assertSame('Додайте опис сервера', $row->review_note);
        $this->assertSame(1, $this->owner->notifications()->count());
        $this->get(route('admin.server-partners.index', ['status' => 'rejected']))->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('admin/server-partners')->has('items.data', 1)->where('items.data.0.history.1.by', $this->admin->name));

        // Після відмови можна подати знову.
        $this->actingAs($this->owner)->post($url, ['message' => self::TEXT])->assertSessionHasNoErrors();
    }

    public function test_partner_has_badge_official_news_and_server_events(): void
    {
        $this->approved();
        $viewer = User::factory()->create();
        $this->actingAs($this->owner)->post(route('servers.news.store', $this->server), ['title' => 'Оновлення 2.0', 'body' => 'Нова мапа'])->assertSessionHasNoErrors();
        $event = ['title' => 'Гонка', 'type' => array_key_first(ServerEvent::TYPES), 'starts_at' => now()->addDays(2)->toIso8601String(), 'family_id' => 0, 'weekly' => true];
        $this->post(route('events.server.store', $this->server), $event)->assertSessionHasNoErrors();
        $this->actingAs($viewer)->post(route('events.server.store', $this->server), $event)->assertForbidden();

        $this->get(route('servers.show', $this->server))->assertInertia(fn (Assert $page) => $page
            ->where('server.is_partner', true)->where('partnership', null)
            ->where('ownership.news.0.title', 'Оновлення 2.0')->where('ownership.news.0.official', true)
            ->where('events.0.host', 'Адміністрація сервера')->where('events.0.is_official', false)->where('events.0.can_delete', false));
        // Партнерство не є просуванням.
        $this->assertDatabaseCount('server_promotions', 0);

        // Модерація: чужа людина не прибере, персонал прибере.
        $news = ServerNews::query()->sole();
        $this->delete(route('servers.news.destroy', [$this->server, $news]))->assertForbidden();
        $this->actingAs($this->admin)->delete(route('servers.news.destroy', [$this->server, $news]))->assertRedirect();
        $this->assertDatabaseCount('server_news', 0);
    }

    public function test_badge_ends_on_revoke_lost_verification_new_owner_or_disabled_plugin(): void
    {
        $row = $this->approved();
        $this->assertTrue($this->server->refresh()->isPartner());
        $this->server->update(['verified_at' => null]);
        $this->assertFalse($this->server->isPartner());
        $this->server->update(['verified_at' => now()]);
        app(Plugins::class)->set('server_partners', false);
        $this->assertFalse($this->server->isPartner());
        $this->actingAs($this->owner)->post(route('servers.partnership.store', $this->server), ['message' => self::TEXT])->assertNotFound();
        app(Plugins::class)->set('server_partners', true);

        // Новий власник не успадковує знак.
        $next = User::factory()->create();
        $claim = ServerClaim::query()->create(['user_id' => $next->id, 'gta_server_id' => $this->server->id, 'status' => ServerClaim::PENDING]);
        $this->actingAs($this->admin)->post(route('servers.claims.decide', [$this->server, $claim]), ['status' => ServerClaim::APPROVED])->assertRedirect();
        $this->assertFalse($this->server->refresh()->isPartner());
        $this->assertSame(ServerPartnership::REVOKED, $row->refresh()->status);
        // Звичайна новина власника без партнерства не офіційна.
        $this->actingAs($next)->post(route('servers.news.store', $this->server), ['title' => 'Х', 'body' => 'Текст'])->assertSessionHasNoErrors();
        $this->assertFalse(ServerNews::query()->sole()->is_official);
    }

    public function test_bridge_for_the_app(): void
    {
        $token = app(ApiTokens::class)->issue($this->owner, 'phone');
        $url = '/api/v1/site/servers/nova-rp';
        $this->withToken($token)->postJson("{$url}/partnership", ['message' => self::TEXT])->assertOk();
        $this->deleteJson("{$url}/partnership")->assertOk();
        $this->assertSame(ServerPartnership::WITHDRAWN, ServerPartnership::query()->sole()->status);
        $this->postJson("{$url}/news", ['body' => 'Привіт'])->assertOk();
        $this->deleteJson("{$url}/news/".ServerNews::query()->sole()->id)->assertOk();
    }
}
