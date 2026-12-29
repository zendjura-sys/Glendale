<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/** Час нагадування: готовий варіант за годинником людини або свій. Спільний для повідомлень і сповіщень. */
class RemindTime
{
    public const PRESETS = ['hour', 'evening', 'tomorrow'];

    public static function resolve(User $user, ?string $preset, ?string $at): Carbon
    {
        $time = $preset !== null ? self::preset($user, $preset) : UserTime::parse((string) $at);
        if ($time->lessThan(now()->addSeconds(30)) || $time->greaterThan(now()->addYear())) {
            throw ValidationException::withMessages(['at' => 'Оберіть час від хвилини до року наперед.']);
        }

        return $time;
    }

    /** Готові варіанти — не в тихі години людини. Точний час, вибраний самою людиною, не рухаємо. */
    private static function preset(User $user, string $preset): Carbon
    {
        $now = now(UserTime::zone($user));
        $time = match ($preset) {
            'evening' => $now->copy()->setTime(19, 0),
            'tomorrow' => $now->copy()->addDay()->setTime(9, 0),
            default => $now->copy()->addHour(),
        };
        if ($time->lessThan($now->copy()->addMinutes(10))) {
            $time = $time->copy()->addDay();
        }
        if ($user->inQuietHours($time)) {
            $end = $time->copy()->setTimeFromTimeString((string) $user->pref('quiet_to', '08:00'));
            $end = $end->lessThanOrEqualTo($time) ? $end->addDay() : $end;
            // Тиша цілодобово — лишаємо вибраний час.
            $time = $user->inQuietHours($end) ? $time : $end;
        }

        return Carbon::instance($time->utc());
    }
}
