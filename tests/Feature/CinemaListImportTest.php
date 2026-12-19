<?php

namespace Tests\Feature;

use App\Models\Movie;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Імпорт кіносписків: Letterboxd (CSV і ZIP), IMDb (CSV), Trakt (JSON) — сайт, міст застосунку й ПК. */
class CinemaListImportTest extends TestCase
{
    use RefreshDatabase;

    /** Запит від застосунку чи ПК: токен замість сесії. */
    private function app(User $user, array $data, string $device = 'android')
    {
        return $this->withToken(app(ApiTokens::class)->issue($user, $device))->post('/api/v1/site/cinema/import/preview', $data, ['Accept' => 'application/json']);
    }

    private function catalog(): array
    {
        return [
            'matrix' => Movie::query()->create(['slug' => 'matrix', 'type' => 'movie', 'title' => 'Матриця', 'title_original' => 'The Matrix', 'year' => 1999, 'imdb_id' => 'tt0133093', 'is_published' => true]),
            'dune' => Movie::query()->create(['slug' => 'dune', 'type' => 'movie', 'title' => 'Дюна', 'title_original' => 'Dune', 'year' => 2021, 'tmdb_id' => '438631', 'is_published' => true]),
            'dune84' => Movie::query()->create(['slug' => 'dune-1984', 'type' => 'movie', 'title' => 'Дюна', 'title_original' => 'Dune', 'year' => 1984, 'is_published' => true]),
        ];
    }

    public function test_letterboxd_csv_matches_by_title_and_year_and_imports(): void
    {
        $m = $this->catalog();
        $user = User::factory()->create();
        $csv = "Date,Name,Year,Letterboxd URI,Rating\n2024-01-02,Dune,1984,https://boxd.it/a,4.5\n2024-01-03,Unknown Film,2001,https://boxd.it/b,3\n";

        $res = $this->app($user, ['source' => 'letterboxd', 'file' => UploadedFile::fake()->createWithContent('ratings.csv', $csv)]);
        $res->assertOk()->assertJsonPath('preview.total', 2)->assertJsonPath('preview.matched.0.movie_id', $m['dune84']->id)
            ->assertJsonPath('preview.matched.0.rating', 9)->assertJsonPath('preview.missing.0', 'Unknown Film');

        $this->actingAs($user)->post('/cinema/import', ['movies' => [$m['dune84']->id]])->assertRedirect('/cinema');
        $this->assertSame('watched', DB::table('movie_user')->where('user_id', $user->id)->where('movie_id', $m['dune84']->id)->value('status'));
    }

    public function test_letterboxd_watchlist_and_zip_export(): void
    {
        $m = $this->catalog();
        $user = User::factory()->create();
        $this->app($user, ['source' => 'letterboxd',
            'file' => UploadedFile::fake()->createWithContent('watchlist.csv', "Date,Name,Year,Letterboxd URI\n2024-01-02,The Matrix,1999,https://boxd.it/c\n")])
            ->assertJsonPath('preview.matched.0.status', 'planned');

        $zipPath = tempnam(sys_get_temp_dir(), 'lbz');
        $zip = new \ZipArchive;
        $zip->open($zipPath, \ZipArchive::OVERWRITE);
        $zip->addFromString('ratings.csv', "Date,Name,Year,Letterboxd URI,Rating\n2024-01-02,The Matrix,1999,https://boxd.it/c,5\n");
        $zip->addFromString('watched.csv', "Date,Name,Year,Letterboxd URI\n2024-01-02,The Matrix,1999,https://boxd.it/c\n2024-01-03,Dune,2021,https://boxd.it/d\n");
        $zip->close();
        $this->app($user, ['source' => 'letterboxd', 'file' => new UploadedFile($zipPath, 'letterboxd.zip', null, null, true)])
            ->assertJsonPath('preview.total', 2)->assertJsonPath('preview.matched.0.rating', 10)->assertJsonPath('preview.matched.1.movie_id', $m['dune']->id);
    }

    public function test_imdb_csv_matches_by_imdb_id(): void
    {
        $m = $this->catalog();
        $csv = "Const,Your Rating,Date Rated,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year\ntt0133093,8,2024-01-01,Матриця,The Matrix,https://imdb.com,movie,8.7,136,1999\n";
        $this->app(User::factory()->create(), ['source' => 'imdb', 'file' => UploadedFile::fake()->createWithContent('ratings.csv', $csv)])
            ->assertOk()->assertJsonPath('preview.matched.0.movie_id', $m['matrix']->id)->assertJsonPath('preview.matched.0.status', 'watched')->assertJsonPath('preview.matched.0.rating', 8);
        $this->app(User::factory()->create(), ['source' => 'imdb', 'file' => UploadedFile::fake()->createWithContent('x.csv', "a,b\n1,2\n")])
            ->assertJsonValidationErrors('file');
    }

    public function test_trakt_json_from_pc_as_text_content(): void
    {
        $m = $this->catalog();
        $json = json_encode([
            ['plays' => 2, 'movie' => ['title' => 'Dune', 'year' => 2021, 'ids' => ['tmdb' => 438631, 'imdb' => null]]],
            ['listed_at' => '2024-01-01', 'type' => 'movie', 'movie' => ['title' => 'The Matrix', 'year' => 1999, 'ids' => ['imdb' => 'tt0133093']]],
        ]);
        $this->app(User::factory()->create(), ['source' => 'trakt', 'content' => $json, 'filename' => 'watched-movies.json'])
            ->assertOk()->assertJsonPath('preview.matched.0.movie_id', $m['dune']->id)->assertJsonPath('preview.matched.0.status', 'watched')
            ->assertJsonPath('preview.matched.1.status', 'planned');
        $this->app(User::factory()->create(), ['source' => 'trakt'])->assertJsonValidationErrors('file');
    }
}
