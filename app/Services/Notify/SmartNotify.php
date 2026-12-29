<?php

namespace App\Services\Notify;

use App\Models\FamilyMember;
use App\Models\User;
use App\Support\NotifyPrefs;

/**
 * Розумні сповіщення: важливе й від близьких — одразу й нагорі, решта (за бажанням) — одним зведенням увечері.
 */
class SmartNotify
{
    /** Види, що йдуть одразу навіть у режимі зведення. */
    public const IMPORTANT = [
        'call', 'missed_call', 'new_login', 'broadcast', 'party_invite', 'party_quick', 'game_night_invite', 'join_game',
        'time_capsule', 'daily_digest', 'missed_you', 'my_week', 'memories', 'event_reminder', 'message_reminder', 'call_plan', 'server_wipe', 'admin_digest', 'site_watch', 'site_update',
    ];

    /** Розділи центру сповіщень: «Близькі», «Соціальне» й розділи сайту. */
    public const SOCIAL = 'social';

    public const CLOSE = 'close';

    public static function important(string $kind): bool
    {
        return in_array($kind, self::IMPORTANT, true) || str_starts_with($kind, 'family_') || str_starts_with($kind, 'air_alert');
    }

    /**
     * Від близьких друзів (список зі сторіз) чи учасника спільної сім’ї.
     *
     * @param  array<string, mixed>  $data
     */
    public static function priority(User $user, array $data): bool
    {
        $actor = (int) ($data['actor_id'] ?? 0);
        if ($actor <= 0 || $actor === $user->id) {
            return false;
        }
        if (in_array($actor, array_map('intval', (array) $user->pref('close_friends', [])), true)) {
            return true;
        }

        return FamilyMember::query()->where('status', FamilyMember::STATUS_ACTIVE)
            ->whereIn('user_id', [$user->id, $actor])
            ->select('family_id')->groupBy('family_id')
            ->havingRaw('COUNT(DISTINCT user_id) = 2')->exists();
    }

    /** Чи відкласти push до вечірнього зведення. */
    public static function held(User $user, string $kind, bool $priority): bool
    {
        return $user->pref('notify_digest') === true && ! $priority && ! self::important($kind);
    }

    /** Розділ сповіщення в центрі: розділ сайту чи «Соціальне». */
    public static function section(string $kind): string
    {
        return NotifyPrefs::section($kind) ?? ($kind === 'event_reminder' ? 'events' : self::SOCIAL);
    }

    /**
     * Розділи для фільтрів центру: лише ті, що є в режимі людини.
     *
     * @param  list<string>  $modules
     * @return list<array{key: string, label: string}>
     */
    public static function filters(User $user, array $modules): array
    {
        $list = [['key' => self::CLOSE, 'label' => 'Близькі'], ['key' => self::SOCIAL, 'label' => 'Соціальне']];
        foreach (NotifyPrefs::SECTIONS as $key => $label) {
            if ($key === 'events' || in_array($key, $modules, true)) {
                $list[] = ['key' => $key, 'label' => $label];
            }
        }

        return $list;
    }
}
