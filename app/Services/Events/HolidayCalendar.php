<?php

namespace App\Services\Events;

use App\Models\SiteEvent;
use App\Models\User;
use App\Models\UserCosmetic;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

/**
 * Календар свят (config/site_events.php): Новий рік, Гелловін, річниця GameCon.
 * Подію свята створює сам — за `announce_days` до початку, якщо в ці дні немає іншої.
 * Лише додає: подію, яку створив чи змінив адмін, не чіпає й не видаляє.
 * Тимчасові бейджі: після `expires_at` знімає їх з людини (в інвентарі вони лишаються).
 */
class HolidayCalendar
{
    /**
     * Вікно свята, яке йде зараз або почнеться найближчим часом.
     *
     * @param  array{start: string, end: string}  $holiday
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    public static function window(array $holiday, CarbonImmutable $now): array
    {
        foreach ([$now->year - 1, $now->year, $now->year + 1] as $year) {
            $start = CarbonImmutable::createFromFormat('Y-m-d H:i:s', "{$year}-{$holiday['start']} 00:00:00", 'Europe/Kyiv');
            $end = CarbonImmutable::createFromFormat('Y-m-d H:i:s', "{$year}-{$holiday['end']} 23:59:59", 'Europe/Kyiv');
            if ($start === null || $end === null) {
                continue;
            }
            if ($end->lt($start)) {
                $end = $end->addYear();
            }
            if ($end->gt($now)) {
                return [$start, $end];
            }
        }

        throw new \RuntimeException('Немає вікна свята.');
    }

    /**
     * Створює події свят, що вже близько. Повертає slug-и створених.
     *
     * @return list<string>
     */
    public function sync(?CarbonImmutable $now = null): array
    {
        $now ??= CarbonImmutable::now('Europe/Kyiv');
        $announce = (int) config('site_events.announce_days', 7);
        $created = [];
        foreach ((array) config('site_events.calendar') as $key => $holiday) {
            [$start, $end] = self::window($holiday, $now);
            if ($now->lt($start->subDays($announce))) {
                continue;
            }
            $slug = $key.'-'.$start->year;
            $taken = SiteEvent::query()->where('slug', $slug)->exists()
                || SiteEvent::query()->where('starts_at', '<', $end)->where('ends_at', '>', $start)->exists();
            if ($taken) {
                continue;
            }
            SiteEvent::query()->create([
                'slug' => $slug,
                'title' => $holiday['title'],
                'description' => $holiday['description'],
                'theme' => $holiday['theme'],
                // Дати свята — за Києвом; у базу — у часовому поясі застосунку.
                'starts_at' => $start->setTimezone((string) config('app.timezone')),
                'ends_at' => $end->setTimezone((string) config('app.timezone')),
                'tasks' => $holiday['tasks'],
                'goal_metric' => $holiday['goal']['metric'] ?? null,
                'goal_target' => $holiday['goal']['target'] ?? null,
                'reward' => $holiday['reward'],
                'badge_days' => $holiday['badge_days'] ?? null,
                'calendar_key' => $key,
            ]);
            $created[] = $slug;
            Log::info('site_event: holiday created', ['slug' => $slug]);
        }
        if ($created !== []) {
            Cache::forget('site_event.active');
        }

        return $created;
    }

    /** Знімає з людей тимчасові бейджі, що вже скінчилися. Повертає кількість знятих. */
    public function unequipExpired(?CarbonImmutable $now = null): int
    {
        $now ??= CarbonImmutable::now();
        $count = 0;
        UserCosmetic::query()->whereNotNull('expires_at')->where('expires_at', '<=', $now)->where('expires_at', '>', $now->subDays(30))
            ->orderBy('id')->each(function (UserCosmetic $item) use (&$count) {
                $user = User::query()->find($item->user_id);
                $equipped = is_array($user?->cosmetics) ? $user->cosmetics : [];
                if ($user !== null && ($equipped[$item->type] ?? null) === $item->value) {
                    unset($equipped[$item->type]);
                    $user->forceFill(['cosmetics' => $equipped === [] ? null : $equipped])->save();
                    $count++;
                }
            });

        return $count;
    }
}
