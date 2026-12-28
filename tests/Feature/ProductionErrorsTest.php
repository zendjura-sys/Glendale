<?php

namespace Tests\Feature;

use App\Models\Movie;
use App\Models\Post;
use App\Models\User;
use App\Services\ImageStorage;
use App\Services\Spotify\SpotifyClient;
use App\Services\System\ErrorJournal;
use App\Support\ImageMemory;
use App\Support\TrustLevel;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia;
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

    public function test_ordinary_account_can_sign_in_to_the_app(): void
    {
        // Команду сайту рівень довіри оминає, тому вхід перевіряємо саме звичайною людиною.
        $user = User::factory()->create(['password' => 'secret-pass-1']);
        $login = fn (string $agent) => $this->withHeader('User-Agent', $agent)
            ->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'secret-pass-1', 'device' => 'GameCon Flutter']);
        $login('GameCon/1.0 (Flutter)')->assertOk()->assertJsonPath('user.trust.level', TrustLevel::NEWCOMER);

        // Пошта не працює, а пристрій новий: лист не дійде, але вхід відкритий.
        config(['mail.default' => 'smtp', 'mail.mailers.smtp.host' => '127.0.0.1', 'mail.mailers.smtp.port' => 1]);
        app('mail.manager')->forgetMailers();
        $this->serverVariables = ['REMOTE_ADDR' => '203.0.113.9'];
        $login('Mozilla/5.0 (Windows NT 10.0) Firefox/140.0')->assertOk();
        $this->assertDatabaseHas('notifications', ['notifiable_id' => $user->id]);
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

    public function test_journal_report_shows_the_path_without_secrets_and_closes_quiet_errors(): void
    {
        $journal = app(ErrorJournal::class);
        $journal->record(new RuntimeException('Лист для anna@example.com не пішов'));
        $row = DB::table('error_logs')->first();
        $text = ErrorJournal::forDeveloper($row);
        $this->assertStringContainsString('ProductionErrorsTest.php', $text);
        $this->assertStringContainsString((string) config('release.version'), $text);
        $this->assertStringNotContainsString('anna@example.com', $text);

        $this->assertSame(0, $journal->closeStale());
        DB::table('error_logs')->update(['last_seen_at' => now()->subDays(8)]);
        $this->assertSame(1, $journal->closeStale());
    }

    public function test_cinema_schedule_is_capped_and_genres_are_counted_by_the_database(): void
    {
        $rows = $sources = [];
        foreach (range(1, 70) as $i) {
            $rows[] = ['id' => $i, 'slug' => "s{$i}", 'title' => "Серіал {$i}", 'type' => 'serial', 'is_published' => true, 'genres' => json_encode($i % 2 ? ['Драма', 'Комедія'] : ['Драма'], JSON_UNESCAPED_UNICODE), 'created_at' => now(), 'updated_at' => now()];
            $sources[] = ['movie_id' => $i, 'provider' => 'custom', 'translation' => 'Оригінал', 'external_id' => (string) $i, 'link' => "https://example.test/{$i}", 'created_at' => now(), 'updated_at' => now()->startOfDay()->addMinutes($i)];
        }
        DB::table('movies')->insert($rows);
        DB::table('movie_sources')->insert($sources);

        $this->assertSame(['Драма' => 70, 'Комедія' => 35], Movie::tally('genres', 5));
        $this->actingAs(User::factory()->create())->get('/cinema/schedule')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->has('days', 1)->has('days.0.movies', 60)->where('days.0.movies.0.title', 'Серіал 70'));
    }

    public function test_huge_photo_is_refused_instead_of_exhausting_memory(): void
    {
        // Заголовок PNG 20000×20000: розпакувати — 1,6 ГБ.
        $png = "\x89PNG\r\n\x1a\n".pack('N', 13).'IHDR'.pack('NNC5', 20000, 20000, 8, 6, 0, 0, 0).pack('N', 0);
        $before = ini_get('memory_limit');
        ini_set('memory_limit', '1G');
        try {
            $this->assertFalse(ImageMemory::fitsBytes($png));
            $this->assertFalse(ImageMemory::decode($png));
            $this->assertTrue(ImageMemory::fitsFile(UploadedFile::fake()->image('a.jpg', 4000, 3000)->getRealPath()));
            $this->expectException(ValidationException::class);
            app(ImageStorage::class)->store(UploadedFile::fake()->createWithContent('b.png', $png), 'posts');
        } finally {
            ini_set('memory_limit', (string) $before);
        }
    }
}
