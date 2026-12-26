<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Quality\AppStarts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** T47: заміри запуску застосунку — без особи; у звіті видно, що нова версія повільніша. */
class AppStartsTest extends TestCase
{
    use RefreshDatabase;

    /** @param array<string, mixed> $extra */
    private function send(array $extra = []): TestResponse
    {
        return $this->postJson('/api/v1/app/start', ['platform' => 'android', 'version' => '1.2612.12.0', 'device' => 'low', 'first_ms' => 900, 'fresh_ms' => 1800, ...$extra]);
    }

    public function test_sample_is_stored_without_a_person(): void
    {
        $this->send()->assertNoContent();
        $this->send(['fresh_ms' => null])->assertNoContent();
        $this->assertDatabaseCount('app_starts', 2);
        $this->assertSame(['id', 'platform', 'version', 'device', 'first_ms', 'fresh_ms', 'created_at'], Schema::getColumnListing('app_starts'));

        $this->send(['device' => 'Pixel 9'])->assertUnprocessable();
        $this->send(['version' => 'x'])->assertUnprocessable();
        $this->send(['first_ms' => 999999])->assertUnprocessable();
    }

    public function test_slower_version_is_marked(): void
    {
        $add = function (string $version, int $first, int $n, string $device = 'low') {
            DB::table('app_starts')->insert(array_fill(0, $n, ['platform' => 'android', 'version' => $version, 'device' => $device, 'first_ms' => $first, 'fresh_ms' => $first * 2, 'created_at' => now()]));
        };
        $add('1.2612.9.0', 1000, 25);
        $add('1.2612.12.0', 1500, 25);
        // Замало замірів — ще не судимо.
        $add('1.2612.12.1', 5000, 3);
        // Інший клас телефонів порівнюється окремо.
        $add('1.2612.12.0', 600, 25, 'high');

        $rows = app(AppStarts::class)->report(7);
        $this->assertSame(['1.2612.12.1', '1.2612.12.0', '1.2612.9.0', '1.2612.12.0'], array_column($rows, 'version'));
        $this->assertSame([null, 50, null, null], array_column($rows, 'first_slower'));
        $this->assertSame([null, 50, null, null], array_column($rows, 'fresh_slower'));

        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $this->actingAs($admin)->get('/admin/vitals')->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->component('admin/vitals')->has('starts', 4));
    }
}
