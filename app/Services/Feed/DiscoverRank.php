<?php

namespace App\Services\Feed;

use App\Models\Follow;
use App\Models\Post;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Порядок записів у «Цікавому»: свіже й обговорюване вище, ігри й теми людини — ще вище, той самий автор
 * не йде поспіль, уже вподобане опускається. Порядок запам’ятовується на час гортання, щоб сторінки не повторювались.
 */
class DiscoverRank
{
    private const DAYS = 30;

    private const FRESH = 400;

    private const LOVED = 200;

    /**
     * @param  Builder<Post>  $query  Видимі глядачеві записи (з усіма його фільтрами), без сортування.
     * @return LengthAwarePaginator<int, Post>
     */
    public function page(Builder $query, User $viewer, int $page, int $per, string $key = ''): LengthAwarePaginator
    {
        $page = max(1, $page);
        $cache = 'discover-order:'.$viewer->id.':'.$key;
        $ids = $page > 1 ? Cache::get($cache) : null;
        if (! is_array($ids)) {
            $ids = $this->order(clone $query, $viewer);
            Cache::put($cache, $ids, now()->addMinutes(30));
        }
        $slice = array_slice($ids, ($page - 1) * $per, $per);
        $place = array_flip($slice);
        $posts = $slice === [] ? new Collection : (clone $query)->whereIn('id', $slice)->get()
            ->sortBy(fn (Post $post) => $place[$post->id])->values();

        return new LengthAwarePaginator($posts, count($ids), $per, $page, ['path' => LengthAwarePaginator::resolveCurrentPath()]);
    }

    /**
     * @param  Builder<Post>  $query
     * @return list<int>
     */
    private function order(Builder $query, User $viewer): array
    {
        $query->where('created_at', '>=', now()->subDays(self::DAYS));
        $columns = ['id', 'author_id', 'body', 'lang', 'likes_count', 'comments_count', 'views_count', 'created_at'];
        $posts = (clone $query)->orderByDesc('id')->limit(self::FRESH)->get($columns)
            ->merge((clone $query)->orderByDesc('likes_count')->limit(self::LOVED)->get($columns));
        if ($posts->isEmpty()) {
            return [];
        }

        $ids = $posts->modelKeys();
        $games = Follow::query()->where('user_id', $viewer->id)->where('kind', Follow::GAME)->pluck('subject_id')->all();
        $mine = $games === [] ? [] : DB::table('post_game')->whereIn('post_id', $ids)->whereIn('game_id', $games)->pluck('post_id')->flip()->all();
        $liked = $this->liked($viewer, $ids);
        $topics = app(Topics::class)->of($viewer);

        $scores = [];
        $authors = [];
        foreach ($posts as $post) {
            $body = mb_strtolower((string) $post->body);
            $warmth = 0.6 + log(1 + $post->likes_count + 2 * $post->comments_count + 0.02 * $post->views_count);
            $warmth += isset($mine[$post->id]) ? 1.2 : 0;
            foreach ($topics as $topic) {
                if (str_contains($body, '#'.$topic)) {
                    $warmth += 1;
                    break;
                }
            }
            $hours = max(0, (float) $post->created_at?->diffInHours(now()));
            $score = $warmth / (1 + $hours / 24) ** 0.8;
            if (isset($liked[$post->id]) || $post->author_id === $viewer->id) {
                $score *= 0.4;
            }
            $scores[$post->id] = $score;
            $authors[$post->id] = $post->author_id;
        }
        // Кожен наступний запис того самого автора важить менше — стрічка різноманітніша.
        arsort($scores);
        $seen = [];
        foreach ($scores as $id => $score) {
            $times = $seen[$authors[$id]] ?? 0;
            $scores[$id] = $score * 0.6 ** $times;
            $seen[$authors[$id]] = $times + 1;
        }
        uksort($scores, fn (int $a, int $b) => $scores[$b] <=> $scores[$a] ?: $b <=> $a);

        return array_keys($scores);
    }

    /**
     * @param  array<int, int>  $ids
     * @return array<int, int>
     */
    private function liked(User $viewer, array $ids): array
    {
        return DB::table('likes')->where('user_id', $viewer->id)->where('likeable_type', (new Post)->getMorphClass())
            ->whereIn('likeable_id', $ids)->pluck('likeable_id')->flip()->all();
    }
}
