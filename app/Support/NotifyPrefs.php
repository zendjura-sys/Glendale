<?php

namespace App\Support;

use App\Models\User;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Notifications\DatabaseNotification;

/**
 * Які сповіщення і якими каналами отримує людина.
 * Незаповнені ключі лишають звичну поведінку: усе ввімкнено, пошта — як email_social.
 */
class NotifyPrefs
{
    /** @var list<string> */
    public const KEYS = ['likes', 'comments', 'mentions', 'events', 'playing', 'deals', 'site', 'email', 'push', 'admin_digest'];

    /**
     * Розділи, які можна вимкнути цілком (усі сповіщення розділу) — модуль сайту й назва.
     *
     * @var array<string, string>
     */
    public const SECTIONS = [
        'families' => 'Сім’ї',
        'clans' => 'Клани',
        'servers' => 'Сервери й турніри',
        'games' => 'Ігри, знижки й роздачі',
        'cinema' => 'Кіно',
        'music' => 'Музика',
        'party' => 'Пошук паті',
        'communities' => 'Спільноти',
        'events' => 'Події',
    ];

    /** @var array<string, string> */
    private const KINDS = [
        'post_like' => 'likes',
        'photo_like' => 'likes',
        'post_comment' => 'comments',
        'comment_reply' => 'comments',
        'photo_comment' => 'comments',
        'community_topic' => 'comments',
        'mention' => 'mentions',
        'event_reminder' => 'events',
        'call_plan' => 'events',
        'listen_room' => 'events',
        'tournament' => 'events',
        'clan_league' => 'events',
        'clan_scrim' => 'events',
        'friend_playing' => 'playing',
        'giveaway' => 'deals',
        'price_drop' => 'deals',
        'game_release' => 'deals',
        'game_night_invite' => 'events',
        'game_night_set' => 'events',
        'broadcast' => 'site',
        'server_up' => 'playing',
        'server_wipe' => 'events',
        'admin_digest' => 'admin_digest',
    ];

    /**
     * Розділ (або функція режиму) кожного виду: без нього в режимі людини сповіщення не надходить.
     *
     * @var array<string, string>
     */
    private const MODE = [
        'tournament' => 'servers',
        'giveaway' => 'games',
        'price_drop' => 'games',
        'game_release' => 'games',
        'listen_room' => 'music',
        'clip_of_week' => 'moments',
        'event_reminder' => 'events',
        'movie_rating' => 'cinema',
        'waiting_release' => 'cinema',
        'movie_night' => 'cinema',
        'movie_list_shared' => 'cinema',
        'party_join' => 'party',
        'party_invite' => 'party',
        'party_time' => 'party',
        'party_full' => 'party',
        'game_patch' => 'games',
        'game_night_invite' => 'games',
        'game_night_set' => 'games',
        'family_' => 'families',
        'clan_league' => 'clans',
        'clan_scrim' => 'clans',
        'clan_application' => 'clans',
        'friend_playing' => 'feature:playing',
        'stream_live' => 'feature:live',
        'livecast_' => 'feature:live',
        'server_up' => 'servers',
        'server_slot' => 'servers',
        'server_community' => 'servers',
        'server_wipe' => 'servers',
        'community_topic' => 'communities',
    ];

    /**
     * @return array<string, bool>
     */
    public static function for(User $user): array
    {
        $prefs = [];
        foreach (self::KEYS as $key) {
            // Зведення для власника — перемикач лише в адміністраторів.
            if ($key === 'admin_digest' && ! $user->isAdmin()) {
                continue;
            }
            $prefs[$key] = self::enabled($user, $key);
        }

        return $prefs;
    }

    public static function enabled(User $user, string $key): bool
    {
        if (! app(Plugins::class)->on('notify_switches')) {
            return $key === 'email' ? $user->email_social !== false : true;
        }
        $notify = $user->pref('notify');
        if (is_array($notify) && array_key_exists($key, $notify)) {
            return (bool) $notify[$key] && ($key !== 'email' || $user->email_social !== false);
        }

        if ($key === 'email') {
            return $user->email_social !== false;
        }

        return true;
    }

    public static function allowsKind(User $user, string $kind): bool
    {
        if (! self::inMode($user, $kind)) {
            return false;
        }
        $section = self::section($kind);
        if ($section !== null && ! self::sectionOn($user, $section)) {
            return false;
        }
        $type = self::KINDS[$kind] ?? null;

        return $type === null || self::enabled($user, $type);
    }

    /** Види, що турбують і в тихі години: тривога, нагадування (подія, повідомлення), новий вхід в акаунт. */
    public static function loud(string $kind): bool
    {
        return str_starts_with($kind, 'air_alert') || in_array($kind, ['event_reminder', 'message_reminder', 'call_plan', 'new_login', 'server_wipe'], true);
    }

    /** Розділ виду сповіщення (для вимкнення розділу цілком) або null, якщо вид загальний. */
    public static function section(string $kind): ?string
    {
        foreach (['family_' => 'families', 'clan_' => 'clans', 'community_' => 'communities', 'movie_' => 'cinema', 'episode' => 'cinema', 'server_' => 'servers', 'party_' => 'party'] as $prefix => $section) {
            if (str_starts_with($kind, $prefix)) {
                return $section;
            }
        }
        $need = self::MODE[$kind] ?? null;

        return $need !== null && ! str_starts_with($need, 'feature:') && array_key_exists($need, self::SECTIONS) ? $need : null;
    }

    /** Чи ввімкнені сповіщення розділу (за замовчуванням — так). */
    public static function sectionOn(User $user, string $section): bool
    {
        $sections = $user->pref('notify_sections');

        return ! is_array($sections) || ! array_key_exists($section, $sections) || (bool) $sections[$section];
    }

    /**
     * @return array<string, bool>
     */
    public static function sections(User $user): array
    {
        return collect(self::SECTIONS)->mapWithKeys(fn (string $label, string $key) => [$key => self::sectionOn($user, $key)])->all();
    }

    /** Чи є розділ виду сповіщення в режимі людини (працює й у черзі, без запиту). */
    public static function inMode(User $user, string $kind): bool
    {
        $need = self::MODE[$kind] ?? (str_starts_with($kind, 'family_') ? self::MODE['family_'] : (str_starts_with($kind, 'livecast_') ? self::MODE['livecast_'] : null));
        if ($need === null) {
            return true;
        }
        $modes = app(NetworkModes::class);

        return str_starts_with($need, 'feature:')
            ? (bool) ($modes->featuresFor($user)[substr($need, 8)] ?? true)
            : in_array($need, $modes->modulesFor($user), true);
    }

    /**
     * Канали Laravel. Пошта й push ідуть слідом за записом у дзвіночок і дивляться свої перемикачі.
     * Тихі години дзвіночок не чіпають: сповіщення чекає там без звуку, push і листа (див. loud()).
     *
     * @return list<string>
     */
    public static function channels(object $notifiable, ?string $kind = null): array
    {
        if (! $notifiable instanceof User) {
            return ['database'];
        }
        if ($kind !== null && ! self::allowsKind($notifiable, $kind)) {
            return [];
        }

        return ['database'];
    }

    /**
     * @template T of Builder<DatabaseNotification>|Relation<DatabaseNotification, *, *>
     *
     * @param  T  $query
     * @return T
     */
    public static function visible(Builder|Relation $query): Builder|Relation
    {
        return $query->where(function (Builder $inner) {
            $inner->where('data->hidden', false)->orWhereNull('data->hidden');
        });
    }

    public static function unreadCount(User $user): int
    {
        return self::visible($user->unreadNotifications())->count();
    }
}
