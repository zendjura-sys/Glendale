<?php

namespace Tests\Feature;

use App\Models\Movie;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class MediaMonthTest extends TestCase
{
    use RefreshDatabase;

    public function test_my_week_shows_month_of_cinema_and_music(): void
    {
        $user = User::factory()->create();
        $movie = Movie::query()->create(['slug' => 'dune', 'type' => 'movie', 'title' => 'Dune', 'is_published' => true, 'duration' => 150, 'genres' => ['фантастика', 'драма']]);
        DB::table('movie_user')->insert(['user_id' => $user->id, 'movie_id' => $movie->id, 'status' => 'watched', 'watched_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        foreach (range(1, 20) as $i) {
            DB::table('music_plays')->insert(['user_id' => $user->id, 'title' => 'Song '.$i, 'artist' => 'Okean Elzy', 'played_at' => now()]);
        }

        $this->actingAs($user)->getJson('/my-week')->assertOk()
            ->assertJsonPath('month.cinema.watched', 1)
            ->assertJsonPath('month.cinema.hours', 3)
            ->assertJsonPath('month.cinema.genres.0.name', 'фантастика')
            ->assertJsonPath('month.music.plays', 20)
            ->assertJsonPath('month.music.hours', 1)
            ->assertJsonPath('month.music.top_artist', 'Okean Elzy');
    }

    public function test_empty_month_is_null(): void
    {
        $this->actingAs(User::factory()->create())->getJson('/my-week')->assertOk()->assertJsonPath('month', null);
    }
}
