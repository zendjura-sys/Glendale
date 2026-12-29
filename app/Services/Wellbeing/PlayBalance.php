<?php

namespace App\Services\Wellbeing;

use App\Models\User;
use App\Notifications\AccountNotice;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Баланс гри й життя: скільки годин у грі за тиждень і за іграми, ціль («не більше 20 год»),
 * м’яке нагадування на 80 % і 100 % цілі. Рахуємо з автоматичного статусу «Граю в…»
 * (ПК, Steam, Discord, телефон); ручний статус не рахуємо — це лише позначка.
 */
class PlayBalance
{
    /** Найбільший проміжок між сигналами, який ще вважаємо грою без перерви (хв). */
    public const GAP = 20;

    public const GOALS = [5, 10, 15, 20, 25, 30, 40];

    /** Новий сигнал «граю в $label»: додаємо час від попереднього сигналу тієї ж гри. */
    public function track(User $user, string $label): void
    {
        if (! app(Plugins::class)->on('play_balance') || $user->pref('play_balance_off') === true) {
            return;
        }
        $label = Str::limit(trim($label), 160, '');
        if ($label === '') {
            return;
        }
        $key = 'playtick:'.$user->id;
        $prev = Cache::get($key);
        $now = now()->getTimestamp();
        Cache::put($key, ['label' => $label, 'at' => $now], now()->addMinutes(self::GAP + 5));
        if (! is_array($prev) || ($prev['label'] ?? null) !== $label) {
            return;
        }
        $minutes = intdiv($now - (int) ($prev['at'] ?? $now), 60);
        if ($minutes < 1) {
            // Сигнал раніше хвилини — лишаємо старий відлік, щоб не губити секунди.
            Cache::put($key, $prev, now()->addMinutes(self::GAP + 5));

            return;
        }
        $minutes = min($minutes, self::GAP);
        $day = CarbonImmutable::now('Europe/Kyiv')->toDateString();
        DB::table('play_minutes')->insertOrIgnore(['user_id' => $user->id, 'day' => $day, 'label' => $label, 'minutes' => 0]);
        DB::table('play_minutes')->where(['user_id' => $user->id, 'day' => $day, 'label' => $label])->increment('minutes', $minutes);
        $this->remind($user);
    }

    /**
     * Тиждень (пн–нд за Києвом): усього, за днями, за іграми, ціль і минулий тиждень.
     *
     * @return array{from: string, to: string, minutes: int, previous: int, days: list<array{day: string, minutes: int}>, games: list<array{label: string, minutes: int}>, goal_hours: int|null, remind: bool, enabled: bool, percent: int|null}
     */
    public function week(User $user): array
    {
        $from = CarbonImmutable::now('Europe/Kyiv')->startOfWeek();
        $to = $from->addDays(6);
        $rows = DB::table('play_minutes')->where('user_id', $user->id)
            ->whereBetween('day', [$from->toDateString(), $to->toDateString()])->get(['day', 'label', 'minutes']);

        $byDay = [];
        $byGame = [];
        foreach ($rows as $r) {
            $d = substr((string) $r->day, 0, 10);
            $byDay[$d] = ($byDay[$d] ?? 0) + (int) $r->minutes;
            $byGame[(string) $r->label] = ($byGame[(string) $r->label] ?? 0) + (int) $r->minutes;
        }
        arsort($byGame);
        $days = [];
        for ($i = 0; $i < 7; $i++) {
            $d = $from->addDays($i)->toDateString();
            $days[] = ['day' => $d, 'minutes' => $byDay[$d] ?? 0];
        }
        $games = [];
        foreach (array_slice($byGame, 0, 6, true) as $label => $m) {
            $games[] = ['label' => (string) $label, 'minutes' => $m];
        }
        $total = array_sum($byDay);
        $goal = $this->goal($user);

        return [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'minutes' => $total,
            'previous' => (int) DB::table('play_minutes')->where('user_id', $user->id)
                ->whereBetween('day', [$from->subWeek()->toDateString(), $from->subDay()->toDateString()])->sum('minutes'),
            'days' => $days,
            'games' => $games,
            'goal_hours' => $goal,
            'remind' => $user->pref('play_goal_remind', true) === true,
            'enabled' => $user->pref('play_balance_off') !== true,
            'percent' => $goal !== null ? (int) round($total / ($goal * 60) * 100) : null,
        ];
    }

    public function goal(User $user): ?int
    {
        $g = $user->pref('play_goal_hours');

        return is_numeric($g) && (int) $g > 0 ? (int) $g : null;
    }

    public function save(User $user, ?int $goalHours, bool $remind, bool $enabled): void
    {
        $user->mergePref([
            'play_goal_hours' => $goalHours !== null && $goalHours > 0 ? min($goalHours, 168) : null,
            'play_goal_remind' => $remind,
            'play_balance_off' => ! $enabled,
        ]);
    }

    /** М’яке нагадування: раз на 80 % і раз на 100 % цілі за тиждень. */
    private function remind(User $user): void
    {
        $goal = $this->goal($user);
        if ($goal === null || $user->pref('play_goal_remind', true) !== true) {
            return;
        }
        $week = $this->week($user);
        $step = $week['minutes'] >= $goal * 60 ? 100 : ($week['minutes'] >= $goal * 48 ? 80 : 0);
        $mark = $week['from'].':'.$step;
        $sent = (string) $user->pref('play_goal_warned', '');
        if ($step === 0 || $sent === $mark || ($step === 80 && $sent === $week['from'].':100')) {
            return;
        }
        $user->mergePref(['play_goal_warned' => $mark]);
        $hours = intdiv($week['minutes'], 60);
        $user->notify(new AccountNotice(
            'play_balance',
            null,
            $step === 100 ? "ціль тижня досягнуто: {$hours} год з {$goal}" : "уже {$hours} год гри з {$goal} цього тижня",
            $step === 100 ? 'Гарний час зробити перерву: вода, розминка, люди поруч.' : 'Просто нагадування: цю ціль ви поставили собі самі. Гарної гри!',
            app(Plugins::class)->on('my_week') ? '/my-week' : '/games',
        ));
    }
}
