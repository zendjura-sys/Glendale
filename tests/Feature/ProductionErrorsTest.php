<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\User;
use App\Services\Spotify\SpotifyClient;
use App\Services\System\ErrorJournal;
use App\Support\TrustLevel;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use ReflectionMethod;
use RuntimeException;
use Tests\TestCase;

/** Збої з журналу помилок робочого сайту, 23.12.2026. */
class ProductionErrorsTest extends TestCase
{
    use RefreshDatabase;

    public function test_spotify_requests_pass_real_guzzle_checks(): void
    {
        // Http::fake() оминає перевірку опцій cURL, тому тут справжній запит — на закритий порт.
        $http = (new ReflectionMethod(SpotifyClient::class, 'http'))->invoke(app(SpotifyClient::class));
        $this->expectException(ConnectionException::class);
        $http->withOptions(['proxy' => ''])->get('http://127.0.0.1:1/');
    }

    public function test_trust_level_counts_own_posts(): void
    {
        $user = User::factory()->create(['created_at' => now()->subDays(5)]);
        $this->assertSame(TrustLevel::NEWCOMER, TrustLevel::of($user));
        foreach (range(1, 5) as $i) {
            Post::query()->create(['author_id' => $user->id, 'wall_type' => 'user', 'wall_id' => $user->id, 'body' => "Запис {$i}"]);
        }
        cache()->forget("trust:{$user->id}");
        $this->assertSame(TrustLevel::MEMBER, TrustLevel::of($user));
    }

    public function test_tests_reject_unknown_columns_like_mariadb(): void
    {
        $this->expectException(QueryException::class);
        DB::table('posts')->where('user_id', 6)->count();
    }

    public function test_unwritable_log_does_not_break_the_site(): void
    {
        config(['logging.channels.daily-file.path' => '/proc/немає/laravel.log']);
        Log::forgetChannel('daily');
        Log::channel('daily')->error('Журнал недоступний');
        $this->assertTrue(true);
    }

    public function test_journal_remembers_where_an_error_happened_last(): void
    {
        $fail = fn () => app(ErrorJournal::class)->record(new RuntimeException('Збій'));
        $fail();
        DB::table('error_logs')->update(['url' => 'https://gamecon.online/стара']);
        $fail();
        $this->assertStringStartsWith('console', (string) DB::table('error_logs')->value('url'));
        $this->assertSame(2, (int) DB::table('error_logs')->value('count'));
    }
}
