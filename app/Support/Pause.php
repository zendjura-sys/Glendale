<?php

namespace App\Support;

use App\Models\User;
use Carbon\CarbonImmutable;

/**
 * Тиша на вибраний строк: пауза всіх сповіщень і заглушена папка чатів.
 * У налаштуваннях лежить час завершення (ISO) або «on» — доки людина сама не вимкне.
 */
class Pause
{
    public const DURATIONS = ['30m', '1h', 'morning', 'on', 'off'];

    /** Значення для збереження; null — тиші немає. */
    public static function until(User $user, string $duration): ?string
    {
        $now = CarbonImmutable::now(UserTime::zone($user));

        return match ($duration) {
            '30m' => $now->addMinutes(30)->utc()->toIso8601String(),
            '1h' => $now->addHour()->utc()->toIso8601String(),
            'morning' => self::morning($user, $now)->utc()->toIso8601String(),
            'on' => 'on',
            default => null,
        };
    }

    /** Чинне значення або null, коли строк минув. */
    public static function current(mixed $value): ?string
    {
        if (! is_string($value) || $value === '') {
            return null;
        }

        return $value === 'on' || rescue(fn () => CarbonImmutable::parse($value)->isFuture(), false, report: false) ? $value : null;
    }

    /** «До ранку» — кінець тихих годин людини, інакше восьма ранку за її годинником. */
    private static function morning(User $user, CarbonImmutable $now): CarbonImmutable
    {
        $end = $now->setTimeFromTimeString((string) $user->pref('quiet_to', '08:00'));

        return $end->greaterThan($now) ? $end : $now->addDay()->setTimeFromTimeString((string) $user->pref('quiet_to', '08:00'));
    }
}
