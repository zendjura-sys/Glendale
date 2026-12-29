<?php

namespace App\Services;

use App\Models\FamilyMember;
use App\Models\User;
use Illuminate\Http\Request;

/**
 * Нічний режим стрічки: з 23:00 до 06:00 за часом людини — лише друзі й сім’я, без автоплею,
 * темніше й порада відпочити. Час — з пристрою: сайт кладе зсув поясу в cookie gc_tz,
 * застосунок і ПК передають ?hour=. Вимикається в налаштуваннях (night_feed).
 */
class NightFeed
{
    public const FROM = 23;

    public const UNTIL = 6;

    public function localHour(Request $request): int
    {
        $hour = $request->query('hour');
        if (is_numeric($hour) && (int) $hour >= 0 && (int) $hour <= 23) {
            return (int) $hour;
        }
        $offset = $request->cookie('gc_tz');
        if (is_numeric($offset) && abs((int) $offset) <= 14 * 60) {
            return (int) now()->utc()->addMinutes((int) $offset)->format('G');
        }

        return (int) now('Europe/Kyiv')->format('G');
    }

    public static function isNightHour(int $hour): bool
    {
        return $hour >= self::FROM || $hour < self::UNTIL;
    }

    public function active(Request $request, User $user): bool
    {
        return $user->pref('night_feed', true) !== false && self::isNightHour($this->localHour($request));
    }

    /**
     * Учасники спільних із людиною сімей (активні членства).
     *
     * @return list<int>
     */
    public function familyMateIds(User $user): array
    {
        $families = FamilyMember::query()->where('user_id', $user->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)->pluck('family_id');
        if ($families->isEmpty()) {
            return [];
        }

        return array_values(array_map('intval', FamilyMember::query()->whereIn('family_id', $families)
            ->where('status', FamilyMember::STATUS_ACTIVE)->where('user_id', '!=', $user->id)
            ->distinct()->pluck('user_id')->all()));
    }

    /**
     * Що показати в стрічці вночі: автори — друзі, сім’я й сама людина.
     *
     * @param  list<int>  $friendIds
     * @return list<int>
     */
    public function authors(User $user, array $friendIds): array
    {
        return array_values(array_unique([...$friendIds, ...$this->familyMateIds($user), $user->id]));
    }
}
