<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\System\SiteHealth;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SiteHealthTest extends TestCase
{
    use RefreshDatabase;

    public function test_records_errors_and_slow_requests_and_builds_report(): void
    {
        $health = app(SiteHealth::class);
        $health->record('GET', '/feed', 200, 50);
        $health->record('GET', '/feed', 200, 1500);
        $health->record('POST', '/posts', 500, 120);

        $this->assertSame(1, DB::table('health_events')->where('kind', 'slow')->count());
        $this->assertSame(1, DB::table('health_events')->where('kind', 'error')->count());

        $report = $health->report();
        $this->assertSame(3, $report['day']['requests']);
        $this->assertSame(1, $report['day']['errors']);
        $this->assertSame(1, $report['day']['slow']);
        $this->assertCount(48, $report['hours']);
        $this->assertSame(config('release.version'), $report['releases'][0]['version']);
    }

    public function test_admin_sees_panel_and_sets_threshold(): void
    {
        $admin = User::factory()->admin()->create();

        $this->actingAs($admin)->get('/admin/health')->assertOk()
            ->assertInertia(fn ($page) => $page->component('admin/health')->has('report.hours', 48));
        $this->actingAs($admin)->put('/admin/health/threshold', ['threshold' => 50])->assertRedirect();
        $this->assertSame(50, app(SiteHealth::class)->spikeThreshold());

        $this->actingAs(User::factory()->create())->get('/admin/health')->assertForbidden();
    }
}
