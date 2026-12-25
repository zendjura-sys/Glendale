<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Quality\AppErrors;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** Звіти про помилки з застосунку: прийом без акаунта, очищення особистого, групи й «виправлено» в адмінці. */
class AppErrorsTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, string> */
    private function report(array $extra = []): array
    {
        return [
            'platform' => 'android',
            'app_version' => '1.2612.6.5',
            'kind' => 'crash',
            'message' => 'Null check operator used on a null value',
            'stack' => "#0 _FeedState.build (package:gamecon/feed.dart:120:5)\n#1 StatefulElement.build (package:flutter/src/widgets/framework.dart:5800:27)",
            'route' => '/feed',
            'os' => 'Android 15',
            'device' => 'Pixel 8',
            ...$extra,
        ];
    }

    public function test_app_sends_reports_without_account_and_duplicates_are_grouped(): void
    {
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report(), $this->report()]])->assertNoContent();
        // Інший рядок стека (номер рядка змінився) — та сама група.
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report(['stack' => '#0 _FeedState.build (package:gamecon/feed.dart:131:9)'])]])->assertNoContent();

        $this->assertSame(1, DB::table('app_errors')->count());
        $this->assertSame(3, (int) DB::table('app_errors')->value('count'));

        // Нова версія — окремий рядок тієї ж групи (видно, чи помилка повернулася).
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report(['app_version' => '1.2612.6.6'])]])->assertNoContent();
        $groups = app(AppErrors::class)->groups();
        $this->assertCount(1, $groups);
        $this->assertSame(4, $groups[0]['count']);
        $this->assertCount(2, $groups[0]['versions']);
    }

    public function test_personal_data_is_scrubbed(): void
    {
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report([
            'message' => 'Failed for player@gamecon.test with token 12|abcdefghijklmnopqrstuvwxyz0123456789ABCD at https://gamecon.online/api/v1/me?token=secret call +380 67 123 45 67',
        ])]])->assertNoContent();

        $message = (string) DB::table('app_errors')->value('message');
        $this->assertStringNotContainsString('player@gamecon.test', $message);
        $this->assertStringNotContainsString('abcdefghijklmnopqrstuvwxyz', $message);
        $this->assertStringNotContainsString('secret', $message);
        $this->assertStringNotContainsString('123 45 67', $message);
        $this->assertStringContainsString('https://gamecon.online/api/v1/me', $message);
    }

    public function test_invalid_reports_are_rejected(): void
    {
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report(['platform' => 'ios'])]])->assertUnprocessable();
        $this->postJson('/api/v1/app/errors', ['reports' => array_fill(0, 11, $this->report())])->assertUnprocessable();
        $this->assertSame(0, DB::table('app_errors')->count());
    }

    public function test_admin_sees_groups_and_marks_them_resolved(): void
    {
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report()]])->assertNoContent();
        $fingerprint = (string) DB::table('app_errors')->value('fingerprint');
        $admin = User::factory()->admin()->create();

        $this->actingAs($admin)->get('/admin/app-errors')->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->component('admin/app-errors')->has('groups', 1)->where('summary.crashes', 1));

        $this->actingAs($admin)->put("/admin/app-errors/{$fingerprint}", ['resolved' => true])->assertRedirect();
        $this->assertNotNull(DB::table('app_errors')->value('resolved_at'));
        $this->actingAs($admin)->get('/admin/app-errors')->assertInertia(fn (AssertableInertia $page) => $page->has('groups', 0));
        $this->actingAs($admin)->get('/admin/app-errors?status=resolved')->assertInertia(fn (AssertableInertia $page) => $page->has('groups', 1));

        $this->actingAs($admin)->put("/admin/app-errors/{$fingerprint}", ['resolved' => false])->assertRedirect();
        $this->assertNull(DB::table('app_errors')->value('resolved_at'));
    }

    public function test_regular_user_has_no_access(): void
    {
        $this->actingAs(User::factory()->create())->get('/admin/app-errors')->assertForbidden();
    }

    public function test_report_for_the_developer_has_no_personal_data(): void
    {
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report(['message' => 'Не вийшло для anna@example.com, телефон +380 67 123 45 67'])]])->assertNoContent();
        $text = app(AppErrors::class)->groups()[0]['report'];
        $this->assertStringContainsString('feed.dart:120', $text);
        $this->assertStringContainsString('1.2612.6.5', $text);
        $this->assertStringNotContainsString('anna@example.com', $text);
        $this->assertStringNotContainsString('123 45 67', $text);
    }

    public function test_quiet_groups_close_and_a_new_report_opens_them_again(): void
    {
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report()]])->assertNoContent();
        $this->assertSame(0, app(AppErrors::class)->closeStale());
        DB::table('app_errors')->update(['last_seen_at' => now()->subDays(8), 'first_seen_at' => now()->subDays(9)]);
        $this->assertSame(1, app(AppErrors::class)->closeStale());
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report()]])->assertNoContent();
        $this->assertCount(1, app(AppErrors::class)->groups());
    }

    public function test_error_fixed_in_the_newest_version_closes_despite_old_phones(): void
    {
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report()]])->assertNoContent();
        $other = ['app_version' => '1.2612.10.0', 'message' => 'Інша помилка', 'stack' => '#0 Other.run (package:gamecon/other.dart:1:1)'];
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report($other)]])->assertNoContent();
        $this->assertSame(0, app(AppErrors::class)->closeStale(), 'нова версія щойно вийшла');
        DB::table('app_errors')->update(['first_seen_at' => now()->subDays(8)]);
        $this->assertSame(1, app(AppErrors::class)->closeStale());
        $this->assertSame('Інша помилка', app(AppErrors::class)->groups()[0]['message']);
    }

    public function test_old_groups_are_pruned(): void
    {
        $this->postJson('/api/v1/app/errors', ['reports' => [$this->report()]])->assertNoContent();
        DB::table('app_errors')->update(['last_seen_at' => now()->subDays(AppErrors::KEEP_DAYS + 1)]);
        $this->assertSame(1, app(AppErrors::class)->prune());
    }
}
