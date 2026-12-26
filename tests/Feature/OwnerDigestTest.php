<?php

namespace Tests\Feature;

use App\Models\PlusPayment;
use App\Models\SupportTicket;
use App\Models\User;
use App\Models\UserReport;
use App\Services\System\OwnerDigest;
use Carbon\CarbonImmutable;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class OwnerDigestTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->travelTo(CarbonImmutable::parse('2026-12-23 08:41', 'Europe/Kyiv')->utc());
        $this->admin = User::factory()->admin()->create(['created_at' => now()->subDays(30)]);
    }

    /** Мить за Києвом у часовому поясі бази. */
    private function kyiv(string $at): CarbonImmutable
    {
        return CarbonImmutable::parse($at, 'Europe/Kyiv')->utc();
    }

    public function test_page_counts_the_kyiv_day_against_the_previous_one(): void
    {
        // 00:30 за Києвом 22-го — це ще 21-ше за UTC, але рахується у 22-ге.
        [$a, $b] = [User::factory()->create(['created_at' => $this->kyiv('2026-12-22 00:30')]), User::factory()->create(['created_at' => $this->kyiv('2026-12-22 23:59')])];
        User::factory()->create(['created_at' => $this->kyiv('2026-12-21 23:59')]);
        User::factory()->create(['created_at' => $this->kyiv('2026-12-23 00:01')]);
        foreach (['web', 'app'] as $platform) {
            DB::table('user_active_days')->insert(['user_id' => $a->id, 'day' => '2026-12-22', 'platform' => $platform]);
        }
        $report = new UserReport(['user_id' => $a->id, 'reporter_id' => $b->id, 'reason' => 'child_safety', 'status' => UserReport::PENDING]);
        $report->created_at = $this->kyiv('2026-12-22 12:00');
        $report->save();
        SupportTicket::query()->create(['user_id' => $a->id, 'category' => 'bug', 'subject' => 'Не працює', 'status' => 'open', 'priority' => 'normal', 'last_reply_at' => now()]);
        DB::table('health_hours')->insert(['hour' => $this->kyiv('2026-12-22 10:00'), 'requests' => 100, 'errors' => 12, 'slow' => 0, 'total_ms' => 0]);
        foreach ([['a', 'UAH', 12500], ['b', 'USD', 499]] as [$id, $currency, $amount]) {
            $payment = new PlusPayment(['provider' => 'monobank', 'provider_id' => $id, 'user_id' => $a->id, 'product' => 'plus_1m', 'amount' => $amount, 'currency' => $currency, 'status' => PlusPayment::PAID]);
            $payment->created_at = $this->kyiv('2026-12-22 15:00');
            $payment->save();
        }

        $this->actingAs($this->admin)->get('/admin/digest')->assertInertia(fn (Assert $page) => $page
            ->component('admin/digest')
            ->where('report.day', '2026-12-22')
            ->where('report.people.signups', ['now' => 2, 'before' => 1])
            ->where('report.people.active', ['now' => 1, 'before' => 0])
            ->where('report.reports.new', ['now' => 1, 'before' => 0])
            ->where('report.reports.waiting', 1)
            ->where('report.support.waiting', 1)
            ->where('report.errors.failures', ['now' => 12, 'before' => 0])
            ->where('report.money.count', ['now' => 2, 'before' => 0])
            ->where('report.money.sums', [['currency' => 'UAH', 'now' => 12500, 'before' => 0], ['currency' => 'USD', 'now' => 499, 'before' => 0]])
            ->where('report.backup.ok', false)
            ->where('report.attention.0.key', 'child_safety')
            ->where('next', null)->where('previous', '2026-12-21')->where('notify', true));

        // Майбутній чи зламаний день — останній завершений.
        $this->actingAs($this->admin)->get('/admin/digest?day=2027-01-01')->assertInertia(fn (Assert $page) => $page->where('report.day', '2026-12-22'));
        $this->actingAs($this->admin)->get('/admin/digest?day=2026-12-21')->assertInertia(fn (Assert $page) => $page->where('report.people.signups.now', 1));
    }

    public function test_only_administrators_see_the_digest(): void
    {
        $moderator = User::factory()->create(['role' => 'moderator', 'staff_sections' => ['moderation', 'digest']]);
        $this->actingAs($moderator)->get('/admin/digest')->assertForbidden();
        $this->actingAs(User::factory()->create())->get('/admin/digest')->assertForbidden();
    }

    public function test_daily_notification_goes_once_to_admins_who_keep_it_on(): void
    {
        $muted = User::factory()->admin()->create();
        $muted->mergePref(['notify' => ['admin_digest' => false]]);
        $moderator = User::factory()->create(['role' => 'moderator']);
        $payment = new PlusPayment(['provider' => 'monobank', 'provider_id' => 'x', 'user_id' => $moderator->id, 'product' => 'plus_1m', 'amount' => 98765, 'currency' => 'UAH', 'status' => PlusPayment::PAID]);
        $payment->created_at = $this->kyiv('2026-12-22 15:00');
        $payment->save();

        $this->artisan('admin:digest')->assertSuccessful();
        $this->artisan('admin:digest')->assertSuccessful();

        $this->assertSame(1, $this->admin->notifications()->count());
        $data = $this->admin->notifications()->firstOrFail()->data;
        $this->assertSame('Зведення за 22 грудня', $data['text']);
        $this->assertSame('/admin/digest?day=2026-12-22', $data['url']);
        $this->assertStringContainsString('оплат 1 (+1)', $data['excerpt']);
        $this->assertStringNotContainsString('987', $data['excerpt']);
        $this->assertSame(0, $muted->notifications()->count());
        $this->assertSame(0, $moderator->notifications()->count());
    }

    public function test_schedule_and_settings_switch(): void
    {
        $event = collect(app(Schedule::class)->events())->first(fn ($e) => str_contains((string) $e->command, 'admin:digest'));
        $this->assertNotNull($event);
        $this->assertSame('41 8 * * *', $event->expression);
        $this->assertSame('Europe/Kyiv', (string) $event->timezone);

        $this->actingAs($this->admin)->get('/settings/notifications')->assertInertia(fn (Assert $page) => $page->where('notify.admin_digest', true));
        $this->actingAs($this->admin)->put('/settings/appearance', ['palette' => 'ocean', 'quiet_enabled' => false, 'quiet_from' => '23:00', 'quiet_to' => '08:00', 'looking_for_group' => false, 'notify' => ['admin_digest' => false, 'deals' => false]])->assertSessionHasNoErrors();
        $this->assertFalse($this->admin->fresh()?->pref('notify')['deals']);
        $this->assertSame(0, app(OwnerDigest::class)->send());
        $this->actingAs(User::factory()->create())->get('/settings/notifications')->assertInertia(fn (Assert $page) => $page->missing('notify.admin_digest'));
    }
}
