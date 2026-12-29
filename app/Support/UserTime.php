<?php

namespace App\Support;

use App\Models\User;
use Carbon\CarbonInterface;
use DateTimeZone;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification as Notifications;

/**
 * Час очима людини. Пояс надсилає її пристрій (сайт — cookie, застосунки — заголовок),
 * тож у сповіщеннях і нагадуваннях години збігаються з годинником на її телефоні.
 */
class UserTime
{
    public const KYIV = 'Europe/Kyiv';

    public const HEADER = 'X-Timezone';

    public const COOKIE = 'gc_zone';

    public static function zone(?User $user): string
    {
        return $user->timezone ?? self::KYIV;
    }

    public static function format(CarbonInterface $at, ?User $user, string $format): string
    {
        return $at->copy()->setTimezone(self::zone($user))->format($format);
    }

    /**
     * Час із форми. Застосунки й сайт надсилають його з поясом; без поясу (старі версії) — це Київ.
     */
    public static function parse(string $value): Carbon
    {
        return Carbon::parse($value, self::KYIV)->utc();
    }

    /** Той самий день тижня й та сама година через кілька тижнів — і після переходу на літній чи зимовий час. */
    public static function addWeeks(CarbonInterface $at, int $weeks = 1, string $zone = self::KYIV): Carbon
    {
        return Carbon::instance($at->copy()->setTimezone($zone)->addWeeks($weeks)->utc());
    }

    /** Назва поясу з пристрою, якщо такий справді є. */
    public static function valid(mixed $zone): ?string
    {
        if (! is_string($zone) || $zone === '' || strlen($zone) > 40) {
            return null;
        }
        // Стара назва Києва в давніх браузерах і телефонах.
        if ($zone === 'Europe/Kiev') {
            return self::KYIV;
        }

        return in_array($zone, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true) ? $zone : null;
    }

    /** Запам’ятати пояс пристрою, якщо він змінився. */
    public static function remember(User $user, mixed $zone): void
    {
        if (is_string($zone) && $zone !== $user->timezone && ($zone = self::valid($zone)) !== null && $zone !== $user->timezone) {
            $user->forceFill(['timezone' => $zone])->saveQuietly();
        }
    }

    /**
     * Одне сповіщення багатьом: текст складається окремо для кожного поясу.
     *
     * @param  iterable<User>  $users
     * @param  callable(string): Notification  $make  отримує назву поясу
     */
    public static function notify(iterable $users, callable $make): void
    {
        foreach (collect($users)->groupBy(fn (User $user) => self::zone($user)) as $zone => $group) {
            Notifications::send($group, $make((string) $zone));
        }
    }
}
