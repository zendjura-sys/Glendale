<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\System\Backups;
use App\Services\System\SiteWatch;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Mockery\MockInterface;
use Tests\TestCase;

/** Попередження до біди: пишемо, коли проблема з’явилась і коли зникла, а не щогодини. */
class SiteWatchTest extends TestCase
{
    use RefreshDatabase;

    private float $free = 50.0;

    private ?int $days = null;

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
            public function __construct(Backups $backups, private readonly float $free, private readonly ?int $days)
            {
                parent::__construct($backups);
            }

            protected function disk(): array
            {
                return [$this->free, 100.0];
            }

            protected function certificateDays(): ?int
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
        $this->days = 5;
        $this->check();
        $this->assertSame(['Черга задач стоїть', 'Скоро закінчиться сертифікат сайту', 'Збоїв більше, ніж зазвичай'], array_column(app(SiteWatch::class)->current(), 'title'));
    }
}
