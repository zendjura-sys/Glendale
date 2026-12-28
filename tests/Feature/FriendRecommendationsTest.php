<?php

namespace Tests\Feature;

use App\Models\Movie;
use App\Models\User;
use App\Services\Cinema\Recommendations;
use App\Services\FriendshipService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class FriendRecommendationsTest extends TestCase
{
    use RefreshDatabase;

    private function movie(string $slug): Movie
    {
        return Movie::query()->create(['slug' => $slug, 'type' => 'movie', 'title' => ucfirst($slug), 'is_published' => true, 'genres' => ['драма']]);
    }

    private function rate(User $user, Movie $movie, int $rating): void
    {
        DB::table('movie_user')->insert(['user_id' => $user->id, 'movie_id' => $movie->id, 'status' => 'watched', 'rating' => $rating, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_friend_with_similar_ratings_explains_recommendation(): void
    {
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $stranger = User::factory()->create();
        app(FriendshipService::class)->request($me, $friend);
        app(FriendshipService::class)->accept($friend, $me);

        [$a, $b, $c] = [$this->movie('a'), $this->movie('b'), $this->movie('c')];
        $tip = $this->movie('tip');
        $other = $this->movie('other');
        foreach ([$a, $b, $c] as $m) {
            $this->rate($me, $m, 9);
            $this->rate($friend, $m, 8);
        }
        $this->rate($friend, $tip, 10);
        $this->rate($stranger, $other, 10);

        $recs = app(Recommendations::class)->for($me);
        $this->assertSame('tip', $recs[0]['movie']->slug);
        $this->assertSame('Бо '.$friend->name.' дивився — у вас схожі оцінки', $recs[0]['reason']);
    }
}
