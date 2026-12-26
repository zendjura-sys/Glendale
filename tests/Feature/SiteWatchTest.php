<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\AccountNotice;
use App\Notifications\SiteWatchMail;
use App\Services\System\Backups;
use App\Services\System\SiteWatch;
use App\Services\Voice\LiveKit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia;
use Mockery\MockInterface;
use Tests\TestCase;

/** Попередження до біди: пишемо, коли проблема з’явилась і коли зникла, а не щогодини. */
class SiteWatchTest extends TestCase
{
    use RefreshDatabase;

    private float $free = 50.0;

    /** @var array<string, int|null> */
    private array $days = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->mock(Backups::class, fn (MockInterface $m) => $m->shouldReceive('list')->andReturnUsing(fn () => [['created_at' => now()->subHours(3)->toIso8601String()]]));
    }

    private function check(): void
    {
        $watch = new class(app(Backups::class), $this->free, $this->days) extends SiteWatch
        {
            public function __construct(Backups $backups, private readonly float $free, private readonly array $days)
            {
                parent::__construct($backups, app(LiveKit::class));
            }

            protected function disk(): array
            {
                return [$this->free, 100.0];
            }

            protected function certificates(): array
            {
                return $this->days;
            }
        };
        $watch->run();
    }

    public function test_healthy_site_is_silent(): void
    {
        $admin = User::factory()->admin()->create();
        $this->check();
        $this->assertSame(0, $admin->notifications()->count());
    }

    public function test_problem_is_reported_once_and_again_when_solved(): void
    {
        $admin = User::factory()->admin()->create();
        $person = User::factory()->create();
        $this->free = 2.0;
        $this->check();
        $this->check();
        $this->assertSame(1, $admin->notifications()->count());
        $this->assertSame(0, $person->notifications()->count());
        $this->actingAs($admin)->get('/admin/health')->assertInertia(fn (AssertableInertia $page) => $page->has('problems', 1)->where('problems.0.title', 'На сервері закінчується місце'));

        // Трохи вище межі — ще не «гаразд», інакше сповіщення миготіли б.
        $this->free = 9.0;
        $this->check();
        $this->assertSame(1, $admin->notifications()->count());
        $this->free = 50.0;
        $this->check();
        $this->assertSame(2, $admin->notifications()->count());
        $this->assertSame([], app(SiteWatch::class)->current());
    }

    public function test_stuck_queue_expiring_certificate_and_error_spike(): void
    {
        $job = ['queue' => 'default', 'payload' => '{}', 'attempts' => 0, 'reserved_at' => null, 'created_at' => now()->subHours(2)->getTimestamp()];
        // Відкладена задача чекає свого часу — це не затор.
        DB::table('jobs')->insert([...$job, 'available_at' => now()->addHour()->getTimestamp()]);
        $this->check();
        $this->assertSame([], app(SiteWatch::class)->current());

        DB::table('jobs')->insert([...$job, 'available_at' => now()->subHour()->getTimestamp()]);
        DB::table('health_hours')->insert(['hour' => now()->subHour()->startOfHour(), 'errors' => 60]);
        DB::table('health_hours')->insert(['hour' => now()->subHours(5)->startOfHour(), 'errors' => 2]);
        $this->days = ['gamecon.test' => 5];
        $this->check();
        $this->assertSame(['Черга задач стоїть', 'Скоро закінчиться сертифікат сайту', 'Збоїв більше, ніж зазвичай'], array_column(app(SiteWatch::class)->current(), 'title'));
    }

    public function test_certificate_reminds_at_ten_five_three_and_one_day_and_mails_only_when_urgent(): void
    {
        Notification::fake();
        $admin = User::factory()->admin()->create();
        $person = User::factory()->create();
        for ($hour = 12 * 24; $hour >= 0; $hour--) {
            $this->days = ['gamecon.test' => 60, 'mail.gamecon.test' => intdiv($hour, 24)];
            $this->check();
            $this->travel(1)->hours();
        }
        Notification::assertSentToTimes($admin, AccountNotice::class, 4);
        Notification::assertSentToTimes($admin, SiteWatchMail::class, 2);
        Notification::assertNothingSentTo($person);
        $this->assertStringContainsString('mail.gamecon.test', app(SiteWatch::class)->current()[0]['text']);

        $this->days = ['gamecon.test' => -1];
        $this->check();
        $this->check();
        Notification::assertSentToTimes($admin, SiteWatchMail::class, 3);
        $this->days = ['gamecon.test' => 90];
        $this->check();
        $this->check();
        Notification::assertSentToTimes($admin, AccountNotice::class, 6);
        Notification::assertSentToTimes($admin, SiteWatchMail::class, 3);
    }

    public function test_unseen_certificate_is_not_taken_for_a_healthy_one(): void
    {
        $admin = User::factory()->admin()->create();
        $this->days = ['gamecon.test' => 4];
        $this->check();
        $this->days = ['gamecon.test' => null, 'mail.gamecon.test' => null];
        $this->check();
        $this->check();
        $this->assertCount(1, app(SiteWatch::class)->current());
        $this->check();
        $this->assertSame(['Не вдається перевірити сертифікат сайту', 'Скоро закінчиться сертифікат сайту'], array_column(app(SiteWatch::class)->current(), 'title'));
        $this->assertSame(2, $admin->notifications()->count());
        // Пошти на сервері може й не бути — це не проблема.
        $this->days = ['gamecon.test' => 80, 'mail.gamecon.test' => null];
        $this->check();
        $this->assertSame([], app(SiteWatch::class)->current());
    }

    public function test_urgent_problem_repeats_daily_and_shows_a_bar_that_can_only_be_put_off(): void
    {
        Notification::fake();
        $admin = User::factory()->admin()->create();
        $this->free = 1.0;
        for ($i = 0; $i < 48; $i++) {
            $this->check();
            $this->travel(1)->hours();
        }
        Notification::assertSentToTimes($admin, SiteWatchMail::class, 2);

        $bar = fn (?string $title) => $this->actingAs($admin)->get('/admin/health')->assertInertia(fn (AssertableInertia $page) => $title === null ? $page->where('siteWatch', null) : $page->where('siteWatch.title', $title));
        $bar('На сервері закінчується місце');
        $this->actingAs(User::factory()->create())->post('/admin/health/snooze')->assertForbidden();
        $this->actingAs($admin)->from('/admin/health')->post('/admin/health/snooze')->assertRedirect('/admin/health');
        $bar(null);
        // Інша термінова проблема не чекає до завтра.
        $this->days = ['gamecon.test' => 3];
        $this->check();
        $bar('Скоро закінчиться сертифікат сайту');
        $this->days = [];
        $this->check();
        $this->travel(25)->hours();
        $bar('На сервері закінчується місце');
    }
}
