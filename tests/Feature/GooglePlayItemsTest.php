<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\Game;
use App\Models\PlusPayment;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Billing\GooglePlay;
use App\Services\Partners\Packs;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Разові товари в застосунку через Google Play: ID у Play Console = ключ товару; сервер перевіряє покупку,
 * видає товар тим самим Shop, що й після оплати карткою, і списує покупку (consume).
 */
class GooglePlayItemsTest extends TestCase
{
    use RefreshDatabase;

    /** @var array<string, array<string, mixed>> */
    private array $purchases = [];

    /** @var list<string> */
    private array $consumed = [];

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.google_play.url' => 'https://play.test']);
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($key, $pem);
        app(SiteSettings::class)->putSecret('google_play_service_account', (string) json_encode([
            'type' => 'service_account', 'project_id' => 'gamecon-test', 'client_email' => 'play@gamecon-test.iam.gserviceaccount.com',
            'private_key' => $pem, 'token_uri' => 'https://oauth.test/token',
        ]));
        app(SiteSettings::class)->put(['google_play_items_enabled' => true]);

        Http::fake(function (Request $request) {
            if ($request->url() === 'https://oauth.test/token') {
                return Http::response(['access_token' => 'ya29.test', 'expires_in' => 3600]);
            }
            if (preg_match('#/purchases/products/([a-z0-9_]+)/tokens/([^/:]+):consume$#', $request->url(), $m)) {
                $this->consumed[] = rawurldecode($m[2]);

                return Http::response([]);
            }
            if (preg_match('#/purchases/products/([a-z0-9_]+)/tokens/([^/:]+)$#', $request->url(), $m)) {
                $data = $this->purchases[rawurldecode($m[2])] ?? null;

                return $data === null ? Http::response(['error' => ['code' => 404]], 404) : Http::response($data);
            }

            return Http::response([], 500);
        });
    }

    private function clan(User $owner, string $slug): Clan
    {
        $game = Game::query()->create(['name' => 'G '.$slug, 'slug' => 'g-'.$slug, 'letter' => 'G', 'category' => 'pc', 'is_published' => true]);

        return Clan::query()->create(['game_id' => $game->id, 'slug' => $slug, 'type' => 'clan', 'name' => ucfirst($slug), 'tag' => strtoupper(substr($slug, 0, 3)), 'owner_id' => $owner->id, 'features' => [], 'join_mode' => 'open', 'is_recruiting' => true]);
    }

    private function bought(string $token, User $user): void
    {
        $this->purchases[$token] = ['purchaseState' => 0, 'orderId' => 'GPA.1', 'obfuscatedExternalAccountId' => app(GooglePlay::class)->accountId($user)];
    }

    public function test_app_buys_studio_and_clan_packs_through_google_play(): void
    {
        $user = User::factory()->create();
        $bearer = ['Authorization' => 'Bearer '.app(ApiTokens::class)->issue($user, 'android')];

        $config = $this->getJson('/api/v1/google-play', $bearer)->assertOk();
        $this->assertContains('studio_month', $config->json('item_products'));
        $this->assertContains('clan_month', $config->json('item_products'));
        $this->assertNotContains('plus_month', $config->json('item_products'));

        $this->bought('tok-studio-1234', $user);
        $this->postJson('/api/v1/google-play/item/verify', ['purchase_token' => 'tok-studio-1234', 'product_id' => 'studio_month', 'amount_micros' => 99_000_000, 'currency' => 'UAH'], $bearer)
            ->assertOk()->assertJsonPath('product', 'studio_month');
        $this->assertTrue(Packs::studio($user->fresh()));
        $this->assertSame(['tok-studio-1234'], $this->consumed);
        // Повтор того самого токена нічого не дублює.
        $this->postJson('/api/v1/google-play/item/verify', ['purchase_token' => 'tok-studio-1234', 'product_id' => 'studio_month'], $bearer)->assertOk();
        $this->assertSame(1, PlusPayment::query()->where('provider', 'google_play')->count());

        $clan = $this->clan($user, 'raiders');
        $this->bought('tok-clan-12345', $user);
        $this->postJson('/api/v1/google-play/item/verify', ['purchase_token' => 'tok-clan-12345', 'product_id' => 'clan_month', 'clan_id' => $clan->id], $bearer)->assertOk();
        $this->assertTrue(Packs::clan($clan->fresh()));

        // Чужий клан — товар не видано, покупку не списано (Google поверне кошти).
        $foreign = $this->clan(User::factory()->create(), 'others');
        $this->bought('tok-clan-99999', $user);
        $this->postJson('/api/v1/google-play/item/verify', ['purchase_token' => 'tok-clan-99999', 'product_id' => 'clan_month', 'clan_id' => $foreign->id], $bearer)->assertStatus(422);
        $this->assertNotContains('tok-clan-99999', $this->consumed);

        // Покупка з іншого акаунта.
        $other = User::factory()->create();
        $this->bought('tok-other-1234', $other);
        $this->postJson('/api/v1/google-play/item/verify', ['purchase_token' => 'tok-other-1234', 'product_id' => 'studio_month'], $bearer)->assertStatus(403);
    }

    public function test_admin_billing_has_google_play_guide(): void
    {
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->get('/admin/billing')->assertOk()
            ->assertInertia(fn ($page) => $page->where('play.items.0.key', fn ($key) => is_string($key))->has('play.phones', 6));
    }

    public function test_pc_buys_packs_by_card_but_android_app_cannot(): void
    {
        $user = User::factory()->create();
        $android = ['Authorization' => 'Bearer '.app(ApiTokens::class)->issue($user, 'android')];
        $pc = ['Authorization' => 'Bearer '.app(ApiTokens::class)->issue($user, 'GameCon для ПК')];

        $this->postJson('/api/v1/pc/billing/purchase', ['product' => 'studio_month', 'consent' => true], $android)->assertForbidden();
        // ПК доходить до оплати карткою (без налаштованого monobank — зрозуміла помилка, не 403).
        $this->assertNotSame(403, $this->postJson('/api/v1/pc/billing/purchase', ['product' => 'studio_month', 'consent' => true], $pc)->status());
        $this->postJson('/api/v1/pc/billing/purchase', ['product' => 'studio_month'], $pc)->assertJsonValidationErrors('consent');
    }

    public function test_clan_page_has_clan_plus_tab_for_owner_only(): void
    {
        $owner = User::factory()->create();
        $clan = $this->clan($owner, 'raiders');
        $this->actingAs($owner)->get('/clans/raiders')->assertOk()
            ->assertInertia(fn ($page) => $page->where('plus_pack.product', 'clan_month')->where('plus_pack.active', false));
        $this->actingAs(User::factory()->create())->get('/clans/raiders')->assertOk()
            ->assertInertia(fn ($page) => $page->where('plus_pack', null));
        $this->actingAs($owner)->get('/livecast')->assertOk()->assertInertia(fn ($page) => $page->where('studio_plus.product', 'studio_month'));
    }
}
