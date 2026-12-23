<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\PaymentCard;
use App\Models\PaymentOrder;
use App\Models\PlusGift;
use App\Models\PlusRenewal;
use App\Models\User;
use App\Notifications\BillingNotice;
use App\Services\Billing\Checkout;
use App\Services\Billing\Subscriptions;
use App\Services\Developer\DeveloperPro;
use App\Services\Partners\Packs;
use App\Services\Plus\Plus;
use App\Services\Plus\PlusGifts;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Незручні випадки оплати: пізні гроші, повернення, повтори, подвійні знижки, подарунки групам і чесні нагадування. */
class BillingReliabilityTest extends TestCase
{
    use RefreshDatabase;

    private int $invoices = 0;

    /** Що відповідає банк на перевірку рахунку. */
    private string $bank = 'created';

    private bool $removable = true;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Notification::fake();
        config(['services.monobank_acquiring.url' => 'https://mono.test', 'app.url' => 'https://gamecon.online']);
        app(SiteSettings::class)->putSecret('monobank_acquiring_token', 'test-token-0123456789abcdef');
        Http::fake(fn (HttpRequest $r) => match (parse_url($r->url(), PHP_URL_PATH)) {
            '/api/merchant/invoice/create' => Http::response(['invoiceId' => 'inv-'.(++$this->invoices), 'pageUrl' => 'https://pay.mbnk.biz/p']),
            '/api/merchant/invoice/status' => Http::response(['invoiceId' => $r['invoiceId'], 'status' => $this->bank]),
            '/api/merchant/invoice/remove' => Http::response([], $this->removable ? 200 : 400),
            '/api/merchant/invoice/cancel' => Http::response(['status' => 'processing']),
            default => Http::response([], 404),
        });
    }

    private function clan(string $slug, string $type, string $name, User $owner): Clan
    {
        return Clan::query()->create(['slug' => $slug, 'type' => $type, 'name' => $name, 'tag' => strtoupper(substr($slug, 0, 3)), 'game_id' => Game::query()->firstOrCreate(['slug' => 'g'], ['name' => 'G', 'letter' => 'g', 'category' => 'other'])->id, 'owner_id' => $owner->id, 'features' => [], 'join_mode' => 'open']);
    }

    /** @param  array<string, mixed>  $body */
    private function order(User $user, array $body): PaymentOrder
    {
        $id = $this->actingAs($user)->postJson('/plus/billing/purchase', ['consent' => true, ...$body])->assertOk()->json('order.id');

        return PaymentOrder::query()->findOrFail($id);
    }

    /** @param  array<string, mixed>  $extra */
    private function bank(PaymentOrder $order, string $status, array $extra = []): PaymentOrder
    {
        app(Checkout::class)->handle(['invoiceId' => $order->invoice_id, 'status' => $status, 'modifiedDate' => now()->toIso8601String().$status, ...$extra], true);

        return $order->refresh();
    }

    public function test_money_that_arrives_after_a_refusal_or_a_cancel_still_turns_the_plan_on(): void
    {
        $user = User::factory()->create();
        $order = $this->order($user, ['product' => 'plus_month']);
        $this->assertSame(PaymentOrder::FAILED, $this->bank($order, 'failure', ['failureReason' => 'Недостатньо коштів'])->status);
        // Друга спроба іншою карткою на тій самій сторінці банку.
        $this->assertSame(PaymentOrder::PAID, $this->bank($order, 'success')->status);
        $this->assertTrue($user->fresh()->isPlus());

        $other = User::factory()->create();
        $late = $this->order($other, ['product' => 'plus_month']);
        $late->update(['status' => PaymentOrder::CANCELLED]);
        $this->assertSame(PaymentOrder::PAID, $this->bank($late, 'success')->status);
        $this->assertTrue($other->fresh()->isPlus());
    }

    public function test_a_payment_whose_invoice_was_lost_is_found_by_the_order_code(): void
    {
        $user = User::factory()->create();
        $order = $this->order($user, ['product' => 'plus_month']);
        $order->update(['invoice_id' => null, 'status' => PaymentOrder::FAILED]);
        app(Checkout::class)->handle(['invoiceId' => 'inv-lost', 'status' => 'success', 'reference' => $order->code], true);
        $this->assertSame(PaymentOrder::PAID, $order->refresh()->status);
        $this->assertSame('inv-lost', $order->invoice_id);
        // Другий рахунок того самого замовлення не дає другого періоду.
        $until = $user->fresh()->plus_until;
        app(Checkout::class)->handle(['invoiceId' => 'inv-second', 'status' => 'success', 'reference' => $order->code], true);
        $this->assertTrue($user->fresh()->plus_until->equalTo($until));
    }

    public function test_money_for_something_that_is_gone_is_returned_automatically(): void
    {
        $owner = User::factory()->create();
        $clan = $this->clan('gone', 'clan', 'Gone', $owner);
        $order = $this->order($owner, ['product' => 'clan_month', 'clan_id' => $clan->id]);
        $clan->delete();
        $this->bank($order, 'success');
        $this->assertSame(PaymentOrder::REFUNDED, $order->status);
        Http::assertSent(fn (HttpRequest $r) => str_ends_with($r->url(), '/invoice/cancel') && $r['amount'] === $order->amount);
        Notification::assertSentTo($owner, BillingNotice::class, fn (BillingNotice $n) => $n->kind === 'payment_refunded');
    }

    public function test_the_same_balance_is_not_counted_into_two_orders(): void
    {
        $user = User::factory()->create();
        $user->forceFill(['balance' => 14800])->save();
        $first = $this->order($user, ['product' => 'plus_month']);
        $this->assertSame(100, $first->amount);
        // Нове замовлення закриває покинуте.
        $second = $this->order($user, ['product' => 'plus_month']);
        $this->assertSame(PaymentOrder::CANCELLED, $first->refresh()->status);
        $this->assertSame(100, $second->amount);
        // Оплата першого вже йде, банк закрити не дає: залишок лишається за ним.
        $this->removable = false;
        $third = $this->order($user, ['product' => 'plus_month']);
        $this->assertSame(PaymentOrder::PENDING, $second->refresh()->status);
        $this->assertSame(0, $third->credit_used);
        $this->assertSame(14900, $third->amount);
    }

    public function test_refund_takes_back_every_kind_of_purchase(): void
    {
        $user = User::factory()->create();
        $clan = $this->clan('wolves', 'clan', 'Wolves', $user);
        $friend = User::factory()->create();
        $refund = fn (PaymentOrder $o) => app(Checkout::class)->refund($o, $user);

        $clanOrder = $this->bank($this->order($user, ['product' => 'clan_month', 'clan_id' => $clan->id]), 'success');
        $this->assertTrue(Packs::clan($clan->fresh()));
        $refund($clanOrder);
        $this->assertFalse(Packs::clan($clan->fresh()));

        $dev = $this->bank($this->order($user, ['product' => 'dev_pro_month']), 'success');
        $this->assertTrue(app(DeveloperPro::class)->until($user->fresh())->isFuture());
        $refund($dev);
        $this->assertFalse(app(DeveloperPro::class)->until($user->fresh())->isFuture());

        // Відкладений подарунок після повернення не вручається.
        $gift = $this->bank($this->order($user, ['product' => 'gift_month', 'username' => $friend->username, 'gift_at' => now()->addDays(5)->toDateString()]), 'success');
        $refund($gift);
        $this->travel(6)->days();
        app(PlusGifts::class)->deliverDue();
        $this->assertSame('cancelled', PlusGift::query()->sole()->status);
        $this->assertFalse($friend->fresh()->isPlus());
    }

    public function test_refund_stops_the_next_charge_and_pulls_the_next_paid_period_closer(): void
    {
        $user = User::factory()->create();
        $first = $this->bank($this->order($user, ['product' => 'plus_month', 'renew' => true]), 'success');
        $this->assertTrue(PlusRenewal::query()->sole()->active);
        app(Plus::class)->grant($user, 10, 'gift');

        // Банк повідомив про повернення раніше, ніж ми закінчили своє, — товар знімається один раз.
        $this->bank($first, 'reversed', ['cancelList' => [['status' => 'success', 'amount' => 14900]]]);
        $this->assertSame(PaymentOrder::REFUNDED, $first->status);
        $this->assertFalse(PlusRenewal::query()->sole()->active);
        $user->refresh();
        $this->assertTrue($user->isPlus());
        $this->assertTrue($user->plus_until->between(now()->addDays(9), now()->addDays(11)));
    }

    public function test_partial_return_keeps_the_plan(): void
    {
        $user = User::factory()->create();
        $order = $this->bank($this->order($user, ['product' => 'plus_month']), 'success');
        $this->bank($order, 'reversed', ['cancelList' => [['status' => 'success', 'amount' => 5000]]]);
        $this->assertSame([PaymentOrder::PAID, 5000], [$order->status, $order->refunded]);
        $this->assertTrue($user->fresh()->isPlus());
    }

    public function test_members_can_gift_a_plan_to_their_family_and_clan(): void
    {
        $leader = User::factory()->create();
        $member = User::factory()->create();
        $clan = $this->clan('g1', 'guild', 'Guild One', $leader);
        $family = Family::query()->create(['name' => 'Родина', 'slug' => 'rodyna', 'tag' => 'ROD', 'server_id' => GtaServer::query()->create(['slug' => 's', 'name' => 'S', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'language' => 'uk', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed', 'description' => 'd'])->id, 'owner_id' => $leader->id, 'description' => 'd', 'status' => Family::WORKING[0]]);
        FamilyMember::query()->create(['family_id' => $family->id, 'user_id' => $member->id, 'status' => FamilyMember::STATUS_ACTIVE, 'rank' => 1, 'rp_nickname' => 'Test_Member', 'static_id' => '1', 'joined_at' => now()]);

        $this->actingAs($member)->postJson('/plus/billing/purchase', ['consent' => true, 'product' => 'clan_month', 'clan_id' => $clan->id, 'as_gift' => true])->assertUnprocessable();
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $member->id, 'rank' => 1, 'status' => ClanMember::STATUS_ACTIVE]);
        $this->actingAs($member)->postJson('/plus/billing/purchase', ['consent' => true, 'product' => 'clan_month', 'clan_id' => $clan->id])->assertUnprocessable();
        $this->bank($this->order($member, ['product' => 'clan_month', 'clan_id' => $clan->id, 'as_gift' => true]), 'success');
        $this->assertTrue(Packs::clan($clan->fresh()));

        $this->bank($this->order($member, ['product' => 'family_month', 'family_id' => $family->id, 'as_gift' => true, 'renew' => true]), 'success');
        $this->assertTrue($family->fresh()->isPlus());
        // Подарунок разовий: автопродовження з дарувальника не вмикається.
        $this->assertSame(0, PlusRenewal::query()->where('active', true)->count());
        Notification::assertSentToTimes($leader, BillingNotice::class, 2);
    }

    public function test_reminders_are_honest_and_sent_once(): void
    {
        $payer = User::factory()->create();
        $card = PaymentCard::query()->create(['user_id' => $payer->id, 'token' => 't', 'token_hash' => hash('sha256', 't'), 'masked_pan' => '5375****1111']);
        app(Plus::class)->grant($payer, 3, 'purchase');
        PlusRenewal::query()->create(['user_id' => $payer->id, 'product' => 'plus_month', 'owner_type' => 'user', 'owner_id' => $payer->id, 'active' => true, 'card_id' => $card->id]);
        $once = User::factory()->create();
        app(Plus::class)->grant($once, 2, 'purchase');
        $far = User::factory()->create();
        app(Plus::class)->grant($far, 20, 'purchase');
        $dev = User::factory()->create();
        app(DeveloperPro::class)->extend($dev, 2);

        $service = app(Subscriptions::class);
        $this->assertSame(3, $service->remind());
        $this->assertSame(0, $service->remind());
        Notification::assertSentTo($payer, BillingNotice::class, fn (BillingNotice $n) => $n->kind === 'plus_charge' && str_contains($n->text, '149') && str_contains($n->text, '5375****1111'));
        Notification::assertSentTo($once, BillingNotice::class, fn (BillingNotice $n) => $n->kind === 'plus_soon' && str_contains($n->text, 'до 10'));
        Notification::assertSentTo($dev, BillingNotice::class, fn (BillingNotice $n) => $n->kind === 'plus_soon' && str_contains($n->text, 'Dev Pro'));
        Notification::assertNotSentTo($far, BillingNotice::class);

        $this->travel(50)->hours();
        $service->remind();
        Notification::assertSentTo($once, BillingNotice::class, fn (BillingNotice $n) => $n->kind === 'plus_ended');

        $this->actingAs($once->fresh())->get('/plus/billing')->assertOk()->assertInertia(fn (Assert $p) => $p
            ->where('subscriptions.0.kind', 'plus')->where('subscriptions.0.active', false)->where('subscriptions.0.after.characters', 10));
    }

    public function test_after_the_last_failed_attempt_the_renewal_is_shown_as_off(): void
    {
        app(SiteSettings::class)->put(['billing_rules' => ['retry_max' => 1]]);
        $user = User::factory()->create();
        $card = PaymentCard::query()->create(['user_id' => $user->id, 'token' => 't', 'token_hash' => hash('sha256', 't'), 'masked_pan' => '5375****1111']);
        app(Plus::class)->grant($user, 1, 'purchase');
        PlusRenewal::query()->create(['user_id' => $user->id, 'product' => 'plus_month', 'owner_type' => 'user', 'owner_id' => $user->id, 'active' => true, 'card_id' => $card->id]);
        Artisan::call('billing:tick');
        $this->assertFalse(PlusRenewal::query()->sole()->active);
    }
}
