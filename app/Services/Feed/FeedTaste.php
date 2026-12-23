<?php

namespace App\Services\Feed;

use App\Models\Game;
use App\Models\Post;
use App\Models\PostHide;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/** «Показувати менше такого»: автори, теми й ігри, які людина прибрала зі стрічки. Усе можна повернути в налаштуваннях. */
class FeedTaste
{
    public const KINDS = ['author', 'topic', 'game'];

    private const MAX = 50;

    /** @return list<string> */
    public function topics(User $user): array
    {
        return $this->list($user, 'topics', fn (mixed $t) => is_string($t) && Topics::valid($t));
    }

    /** @return list<int> */
    public function games(User $user): array
    {
        return $this->list($user, 'games', fn (mixed $id) => is_int($id) && $id > 0);
    }

    /** Менше такого, як у цьому записі. */
    public function less(User $user, Post $post, string $kind, string $value = ''): void
    {
        match ($kind) {
            'author' => PostHide::query()->updateOrCreate(['user_id' => $user->id, 'post_id' => $post->id], ['author_id' => $post->author_id, 'scope' => 'author']),
            'topic' => Topics::valid($tag = Topics::normalize($value)) ? $this->save($user, 'topics', [...array_diff($this->topics($user), [$tag]), $tag]) : null,
            default => ($id = Game::query()->where('slug', $value)->value('id')) ? $this->save($user, 'games', [...array_diff($this->games($user), [(int) $id]), (int) $id]) : null,
        };
    }

    /** Знову показувати: value — id автора, тема або адреса гри. */
    public function restore(User $user, string $kind, string $value): void
    {
        match ($kind) {
            'author' => PostHide::query()->where('user_id', $user->id)->where('author_id', (int) $value)->update(['scope' => 'post']),
            'topic' => $this->save($user, 'topics', array_diff($this->topics($user), [Topics::normalize($value)])),
            default => $this->save($user, 'games', array_diff($this->games($user), [(int) Game::query()->where('slug', $value)->value('id')])),
        };
    }

    /**
     * Усе прибране — для налаштувань.
     *
     * @return list<array{kind: string, value: string, label: string}>
     */
    public function all(User $user): array
    {
        $authors = User::query()->whereIn('id', PostHide::query()->where('user_id', $user->id)->where('scope', 'author')->select('author_id'))->orderBy('name')->limit(100)->get();
        $games = Game::query()->whereIn('id', $this->games($user))->orderBy('name')->get(['id', 'slug', 'name']);

        return [
            ...$authors->map(fn (User $u) => ['kind' => 'author', 'value' => (string) $u->id, 'label' => $u->name])->values()->all(),
            ...array_map(fn (string $t) => ['kind' => 'topic', 'value' => $t, 'label' => '#'.$t], $this->topics($user)),
            ...$games->map(fn (Game $g) => ['kind' => 'game', 'value' => $g->slug, 'label' => $g->name])->values()->all(),
        ];
    }

    /**
     * Прибирає теми й ігри. Записи друзів у вкладці «Друзі» не чіпаємо — лише спільноти.
     *
     * @param  Builder<Post>  $query
     */
    public function apply(Builder $query, User $user, bool $everywhere): void
    {
        $topics = $this->topics($user);
        $games = $this->games($user);
        if ($topics === [] && $games === []) {
            return;
        }
        $query->where(function (Builder $q) use ($topics, $games, $everywhere, $user) {
            $q->where('author_id', $user->id);
            if (! $everywhere) {
                $q->orWhere('wall_type', '!=', 'community');
            }
            $q->orWhere(function (Builder $w) use ($topics, $games) {
                foreach ($topics as $tag) {
                    $w->where(fn (Builder $b) => $b->whereNull('body')->orWhere('body', 'not like', '%#'.str_replace('_', '\_', $tag).'%'));
                }
                if ($games !== []) {
                    $w->whereNotIn('id', fn ($sub) => $sub->select('post_id')->from('post_game')->whereIn('game_id', $games));
                }
            });
        });
    }

    /**
     * @param  callable(mixed): bool  $valid
     * @return ($key is 'games' ? list<int> : list<string>)
     */
    private function list(User $user, string $key, callable $valid): array
    {
        $all = $user->pref('feed_less');
        $values = is_array($all) && is_array($all[$key] ?? null) ? $all[$key] : [];

        return array_values(array_filter($values, $valid));
    }

    /** @param array<int, int|string> $values */
    private function save(User $user, string $key, array $values): void
    {
        $all = $user->pref('feed_less');
        $user->mergePref(['feed_less' => [...(is_array($all) ? $all : []), $key => array_slice(array_values($values), -self::MAX)]]);
    }
}
