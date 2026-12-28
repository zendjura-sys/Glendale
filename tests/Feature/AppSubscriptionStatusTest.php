<?php

namespace Tests\Feature;

use App\Models\PartnerGrant;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Billing\Wallet;
use App\Services\Partners\Partners;
use App\Services\Plus\Plus;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * GameCon+ у застосунку: лише статус доступу. Жодних цін, сум, способів оплати чи посилань на сайт —
 * інакше застосунок порушить Google Play Payments policy (anti-steering).
 */
class AppSubscriptionStatusTest extends TestCase
{
    use RefreshDatabase;

    private function token(User $user): string
    {
        return app(ApiTokens::class)->issue($user, 'android');
    }

    public function test_status_returns_clean_flags_only(): void
    {
        app(SiteSettings::class)->put(['plus_methods' => ['donatello' => ['enabled' => true, 'url' => 'https://donatello.to/gamecon']]]);
        $user = User::factory()->create();
        $token = $this->token($user);
        $this->getJson('/api/v1/user/subscription-status')->assertUnauthorized();

        $this->withToken($token)->getJson('/api/v1/user/subscription-status')
            ->assertOk()->assertExactJson(['is_pro' => false, 'expires_at' => null, 'by_partner' => false, 'plan_name' => null, 'style' => null, 'store' => null, 'auto_renew' => null, 'manage_url' => null]);

        app(Plus::class)->grant($user, 30, 'admin');
        app(Wallet::class)->credit($user, 50000, 'topup', 'Тест');
        $response = $this->withToken($token)->getJson('/api/v1/user/subscription-status')->assertOk()
            ->assertJsonPath('is_pro', true)
            ->assertJsonPath('plan_name', 'GameCon+')
            ->assertJsonPath('expires_at', $user->fresh()->plus_until->utc()->toIso8601ZuluString());

        $this->assertNoPaymentData($response->getContent());
        $this->assertNoPaymentData($this->withToken($token)->getJson('/api/v1/me')->getContent());
    }

    public function test_partner_gets_plus_even_when_old_purchase_has_expired(): void
    {
        $user = User::factory()->create(['plus_until' => now()->subMonth()]);
        $status = function () use ($user) {
            Partners::forget();
            $this->app['auth']->forgetGuards();

            return $this->withToken($this->token($user))->getJson('/api/v1/user/subscription-status')->assertOk();
        };
        $status()->assertJsonPath('is_pro', false)->assertJsonPath('expires_at', null);
        $grant = PartnerGrant::query()->create(['user_id' => $user->id, 'program' => 'ambassador', 'status' => PartnerGrant::ACTIVE]);
        $status()->assertJsonPath('is_pro', true)->assertJsonPath('expires_at', null)->assertJsonPath('by_partner', true);
        $this->app['auth']->forgetGuards();
        $this->flushHeaders()->actingAs($user, 'web')->get('/plus')->assertOk()->assertInertia(fn ($page) => $page->where('state.active', true)->where('state.until', null)->where('state.by_partner', true));

        // Програма до дати, а покупка довша — діє до пізнішої.
        $grant->update(['until' => now()->addDays(5)]);
        $user->forceFill(['plus_until' => now()->addDays(40)->startOfSecond()])->save();
        $status()->assertJsonPath('expires_at', $user->plus_until->utc()->toIso8601ZuluString());
        $grant->update(['until' => now()->subDay()]);
        $user->forceFill(['plus_until' => now()->subDay()])->save();
        $status()->assertJsonPath('is_pro', false)->assertJsonPath('by_partner', false);
    }

    private function assertNoPaymentData(string $json): void
    {
        foreach (['http', 'billing', 'balance', 'price', '₴', 'donatello', 'checkout', 'paddle', 'topup'] as $needle) {
            if ($needle === 'http' && preg_match('#https?://[^"]*(billing|plus|pricing|donat|checkout)#i', $json)) {
                $this->fail('Посилання на оплату у відповіді для застосунку: '.$json);
            }
            if ($needle === 'balance') {
                // «play_balance» — «Баланс гри й життя», не гроші; шукаємо лише окреме слово.
                $this->assertDoesNotMatchRegularExpression('/(?<![a-z_.])balance/i', $json, '«balance» у відповіді для застосунку');
            } elseif ($needle !== 'http') {
                $this->assertStringNotContainsStringIgnoringCase($needle, $json, "«{$needle}» у відповіді для застосунку");
            }
        }
    }

    public function test_review_account_command_gives_active_plus(): void
    {
        $this->artisan('plus:review-account')->assertSuccessful();
        $user = User::query()->where('email', 'play-review@gamecon.online')->firstOrFail();
        $this->assertTrue($user->isPlus());
        $this->assertTrue($user->plus_until->gt(now()->addDays(360)));
        $this->assertNotNull($user->email_verified_at);

        // Повторний запуск не накопичує зайві періоди.
        $this->artisan('plus:review-account --keep-password')->assertSuccessful();
        $this->assertTrue($user->fresh()->plus_until->lt(now()->addDays(366)));

        $this->withToken(app(ApiTokens::class)->issue($user, 'android'))->getJson('/api/v1/user/subscription-status')
            ->assertJsonPath('is_pro', true);
    }
}
