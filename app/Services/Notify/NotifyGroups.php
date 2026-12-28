<?php

namespace App\Services\Notify;

use App\Models\User;
use App\Services\ReactionDigest;
use App\Support\Plural;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Str;

/**
 * Менше однакових сповіщень: схожі зливаються в одне («3 людини поділилися вашим записом»), нове про те саме
 * («Олена зараз грає…») замінює попереднє. Старий рядок не видаляється, а ховається прочитаним.
 */
class NotifyGroups
{
    /** Скільки годин непрочитане ще можна доповнити; пізніше — окреме сповіщення. */
    private const HOURS = 24;

    /** Кілька людей зробили те саме з тим самим: вид → поле, що визначає «те саме». */
    private const PEOPLE = [
        'post_share' => 'post_id', 'post_quote' => 'post_id', 'comment_reply' => 'post_id', 'photo_comment' => 'photo_id',
        'wall_post' => null, 'mention' => 'url', 'party_join' => 'url', 'friend_accepted' => null, 'community_request' => 'community_id', 'community_post_pending' => 'community_id',
    ];

    /** Важить лише останнє: вид → поле. */
    private const LATEST = [
        'friend_playing' => 'actor_id', 'stream_live' => 'actor_id', 'listen_room' => 'actor_id', 'come_back' => 'url', 'server_up' => 'url', 'server_wipe' => 'url', 'server_slot' => 'url',
        'price_drop' => 'url', 'episode_new' => 'url', 'chat_streak' => 'url', 'event_reminder' => 'url', 'level_up' => null, 'card_earned' => null,
        'plus_charge' => 'url', 'plus_soon' => 'url', 'movie_rating' => 'url',
    ];

    /**
     * Мітка для шторки: наступне сповіщення з тією самою міткою замінює попереднє на телефоні й у браузері.
     *
     * @param  array<string, mixed>  $data
     */
    public static function tag(array $data, string $id): string
    {
        $kind = (string) ($data['kind'] ?? '');
        $field = match (true) {
            array_key_exists($kind, self::PEOPLE) => self::PEOPLE[$kind] ?? '',
            array_key_exists($kind, self::LATEST) => self::LATEST[$kind] ?? '',
            in_array($kind, ['post_like', 'post_comment'], true) => 'post_id',
            $kind === 'photo_like' => 'photo_id',
            default => null,
        };

        return 'n-'.($field === null ? $id : substr(hash('sha256', $kind.':'.($field === '' ? '' : (string) json_encode($data[$field] ?? null))), 0, 20));
    }

    /** Група в шторці телефону: спільноти (разом із сім’ями й кланами), ігри або решта. Чати й тривога — окремо. */
    public static function shade(string $kind): string
    {
        $starts = fn (array $prefixes) => Str::startsWith($kind, $prefixes);

        return match (true) {
            $starts(['community_', 'family_', 'clan_', 'guild_', 'group_', 'discussion_']) => 'communities',
            $starts(['party_', 'game_', 'server_', 'price_', 'friend_playing', 'join_game', 'tournament', 'giveaway', 'stream_live', 'card_']) => 'games',
            default => 'system',
        };
    }

    /**
     * Злити нове сповіщення з попереднім непрочитаним. Повертає, чи варто ще раз турбувати push-ом.
     */
    public static function merge(User $user, DatabaseNotification $new): bool
    {
        $data = $new->data;
        $kind = (string) ($data['kind'] ?? '');
        if ($kind === '' || str_starts_with($kind, 'air_alert')) {
            return true;
        }
        $tag = self::tag($data, '');
        $same = $user->unreadNotifications()->whereKeyNot($new->id)
            ->where('data->kind', $kind)->where('created_at', '>=', now()->subHours(self::HOURS))
            ->latest()->limit(20)->get()
            // Від близьких — окремо: воно не губиться серед решти.
            ->reject(fn (DatabaseNotification $old) => (bool) ($old->data['hidden'] ?? false) || (bool) ($old->data['priority'] ?? false) !== (bool) ($data['priority'] ?? false))
            ->filter(fn (DatabaseNotification $old) => $tag !== 'n-'
                ? self::tag($old->data, '') === $tag
                // Решта видів — лише точний повтор: той самий текст, людина й посилання.
                : ($old->data['text'] ?? null) === ($data['text'] ?? null) && ($old->data['excerpt'] ?? null) === ($data['excerpt'] ?? null)
                    && ($old->data['url'] ?? null) === ($data['url'] ?? null) && ($old->data['actor_id'] ?? null) === ($data['actor_id'] ?? null));
        $old = $same->first();
        if (! $old instanceof DatabaseNotification) {
            return true;
        }
        $user->notifications()->whereIn('id', $same->pluck('id'))->update(['read_at' => now(), 'data->hidden' => true]);
        if (! array_key_exists($kind, self::PEOPLE)) {
            return true;
        }

        $before = array_values(array_filter(array_map('intval', (array) ($old->data['actor_ids'] ?? [$old->data['actor_id'] ?? 0]))));
        $actor = (int) ($data['actor_id'] ?? 0);
        $repeat = in_array($actor, $before, true);
        $count = max(1, (int) ($old->data['count'] ?? 1)) + ($repeat || $actor === 0 ? 0 : 1);
        if ($count > 1) {
            $new->forceFill(['data' => [
                ...$data, 'count' => $count,
                'actor_ids' => array_slice(array_values(array_unique([$actor, ...$before])), 0, 3),
                'text' => self::text($kind, $count) ?? $data['text'],
            ]])->save();
        }

        // Нове повідомлення з текстом (відповідь, згадка) варте уваги завжди; решта — на круглих числах.
        return isset($data['excerpt']) || (! $repeat && in_array($count, ReactionDigest::MILESTONES, true));
    }

    private static function text(string $kind, int $n): ?string
    {
        return match ($kind) {
            'post_share' => Plural::of($n, "{$n} людина поділилася вашим записом", "{$n} людини поділилися вашим записом", "{$n} людей поділилися вашим записом"),
            'post_quote' => Plural::of($n, "{$n} людина процитувала ваш запис", "{$n} людини процитували ваш запис", "{$n} людей процитували ваш запис"),
            'comment_reply' => Plural::of($n, "{$n} людина відповіла на ваш коментар", "{$n} людини відповіли на ваш коментар", "{$n} людей відповіли на ваш коментар"),
            'photo_comment' => Plural::of($n, "{$n} людина прокоментувала ваше фото", "{$n} людини прокоментували ваше фото", "{$n} людей прокоментували ваше фото"),
            'wall_post' => Plural::of($n, "{$n} людина написала на вашій стіні", "{$n} людини написали на вашій стіні", "{$n} людей написали на вашій стіні"),
            'mention' => Plural::of($n, "{$n} людина згадала вас", "{$n} людини згадали вас", "{$n} людей згадали вас"),
            'party_join' => Plural::of($n, "{$n} людина приєдналася до вашого паті", "{$n} людини приєдналися до вашого паті", "{$n} людей приєдналися до вашого паті"),
            'friend_accepted' => Plural::of($n, "{$n} людина прийняла вашу заявку в друзі", "{$n} людини прийняли ваші заявки в друзі", "{$n} людей прийняли ваші заявки в друзі"),
            'community_request' => Plural::of($n, "{$n} людина хоче вступити до спільноти", "{$n} людини хочуть вступити до спільноти", "{$n} людей хочуть вступити до спільноти"),
            'community_post_pending' => Plural::of($n, "{$n} людина надіслала запис на перевірку", "{$n} людини надіслали записи на перевірку", "{$n} людей надіслали записи на перевірку"),
            default => null,
        };
    }
}
