<?php

namespace App\Services\Feed;

use App\Models\Post;
use App\Models\User;
use App\Services\Moderation\ContentFilter;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Підписки на теми (хештеги): вкладка «Теми», записи в «Цікавому» з підписом «Ви стежите за #rp» і сторінка теми. */
class Topics
{
    public const MAX = 50;

    /** Скільки хештегів беремо з одного запису. */
    private const PER_POST = 20;

    public static function normalize(string $tag): string
    {
        return mb_strtolower(trim(ltrim(trim($tag), '#')));
    }

    public static function valid(string $tag): bool
    {
        return (bool) preg_match('/^[\p{L}\p{N}][\p{L}\p{N}_-]{1,39}$/u', $tag);
    }

    /**
     * Хештеги тексту: малими літерами, без повторів.
     *
     * @return list<string>
     */
    public static function extract(?string $text): array
    {
        if ($text === null || preg_match_all('/#([\p{L}\p{N}][\p{L}\p{N}_-]{1,39})(?![\p{L}\p{N}_-])/u', $text, $m) < 1) {
            return [];
        }

        return array_slice(array_values(array_unique(array_map(self::normalize(...), $m[1]))), 0, self::PER_POST);
    }

    /** Оновити хештеги запису після збереження. */
    public function sync(Post $post): void
    {
        DB::table('post_topics')->where('post_id', $post->id)->delete();
        $tags = self::extract($post->body);
        if ($tags !== []) {
            DB::table('post_topics')->insertOrIgnore(array_map(fn (string $tag) => ['post_id' => $post->id, 'tag' => $tag], $tags));
        }
    }

    /**
     * За якою з тем людини з’явився запис: id запису → тема.
     *
     * @param  array<int, int>  $ids
     * @return array<int, string>
     */
    public function followed(User $user, array $ids): array
    {
        $tags = $ids !== [] && app(Plugins::class)->on('topic_follows') ? $this->of($user) : [];

        return $tags === [] ? [] : DB::table('post_topics')->whereIn('post_id', $ids)->whereIn('tag', $tags)
            ->orderByDesc('tag')->pluck('tag', 'post_id')->map(fn ($tag) => (string) $tag)->all();
    }

    /**
     * Підпис «Ви стежите за #rp» у картках чужих записів.
     *
     * @param  list<array<string, mixed>>  $items
     * @param  list<int>|null  $only  лише ці записи (null — усі)
     * @return list<array<string, mixed>>
     */
    public function label(array $items, User $user, ?array $only = null): array
    {
        $tags = $this->followed($user, $only ?? array_column($items, 'id'));

        return $tags === [] ? $items : array_map(fn (array $item) => isset($tags[$item['id']]) && ! $item['locked'] && $item['author']['id'] !== $user->id
            ? [...$item, 'followed_topic' => $tags[$item['id']]] : $item, $items);
    }

    /**
     * @return list<string>
     */
    public function of(User $user): array
    {
        $topics = $user->pref('topics');

        return is_array($topics) ? array_values(array_filter($topics, fn ($t) => is_string($t) && self::valid($t))) : [];
    }

    /** Підписатися або відписатися; повертає новий стан. */
    public function toggle(User $user, string $tag): bool
    {
        $tag = self::normalize($tag);
        if (! self::valid($tag)) {
            throw ValidationException::withMessages(['tag' => 'Така тема не підходить.']);
        }
        $topics = $this->of($user);
        $following = in_array($tag, $topics, true);
        if (! $following && app(ContentFilter::class)->hasProfanity($tag)) {
            throw ValidationException::withMessages(['tag' => 'Така тема не підходить.']);
        }
        if (! $following && count($topics) >= self::MAX) {
            throw ValidationException::withMessages(['tag' => 'Можна стежити щонайбільше за '.self::MAX.' темами.']);
        }
        $user->mergePref(['topics' => $following ? array_values(array_diff($topics, [$tag])) : [...$topics, $tag]]);

        return ! $following;
    }

    /**
     * Записи з будь-яким із хештегів.
     *
     * @param  Builder<Post>  $query
     * @param  list<string>  $tags
     */
    public function apply(Builder $query, array $tags): void
    {
        $query->whereIn('id', DB::table('post_topics')->whereIn('tag', $tags)->select('post_id'));
    }
}
