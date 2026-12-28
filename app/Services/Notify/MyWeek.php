<?php

namespace App\Services\Notify;

use App\Models\Friendship;
use App\Models\Moment;
use App\Models\PlayedPlace;
use App\Models\Post;
use App\Models\User;
use App\Services\Achievements;
use App\Services\Wellbeing\PlayBalance;
use App\Services\Wrapped\MediaMonth;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** «Мій тиждень»: ігри, нові друзі, моменти, записи й XP за останні 7 днів. */
class MyWeek
{
    /**
     * @return array{from: string, to: string, games: list<array{name: string, days: int}>, play_days: int, friends: int, moments: int, posts: int, xp: int, xp_gained: int|null, level: int, month: array<string, mixed>|null, balance: array<string, mixed>|null}
     */
    public function for(User $user): array
    {
        $to = CarbonImmutable::now('Europe/Kyiv')->startOfDay();
        $from = $to->subDays(6);

        $games = DB::table('play_days')
            ->join('games', 'games.id', '=', 'play_days.subject_id')
            ->where('play_days.user_id', $user->id)
            ->where('play_days.kind', PlayedPlace::GAME)
            ->whereBetween('play_days.day', [$from->toDateString(), $to->toDateString()])
            ->groupBy('games.id', 'games.name')
            ->orderByRaw('COUNT(*) DESC')
            ->limit(5)
            ->get(['games.name', DB::raw('COUNT(*) as days')])
            ->map(fn ($row) => ['name' => (string) $row->name, 'days' => (int) $row->days])
            ->values()
            ->all();

        $level = app(Achievements::class)->for($user);
        $start = $user->pref('xp_week_start');

        return [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'games' => array_values($games),
            'play_days' => (int) DB::table('play_days')->where('user_id', $user->id)
                ->whereBetween('day', [$from->toDateString(), $to->toDateString()])->distinct()->count('day'),
            'friends' => Friendship::query()->where('status', Friendship::ACCEPTED)
                ->where(fn ($q) => $q->where('requester_id', $user->id)->orWhere('addressee_id', $user->id))
                ->where('accepted_at', '>=', $from)->count(),
            'moments' => Moment::query()->where('user_id', $user->id)->where('created_at', '>=', $from)->count(),
            'posts' => Post::query()->where('author_id', $user->id)->where('is_draft', false)->where('created_at', '>=', $from)->count(),
            'xp' => (int) $level['xp'],
            // Скільки XP за тиждень: від знімка минулої неділі (перший тиждень — невідомо).
            'xp_gained' => is_numeric($start) ? max(0, (int) $level['xp'] - (int) $start) : null,
            'level' => (int) $level['level'],
            // Підсумок місяця в кіно й музиці (жанри, години).
            'month' => app(MediaMonth::class)->for($user),
            // Баланс гри й життя: години цього тижня, ціль, за іграми.
            'balance' => app(Plugins::class)->on('play_balance') ? app(PlayBalance::class)->week($user) : null,
        ];
    }

    /**
     * Чи є що показати (порожній тиждень не надсилаємо).
     *
     * @param  array<string, mixed>  $week
     */
    public function worthSending(array $week): bool
    {
        return $week['play_days'] + $week['friends'] + $week['moments'] + $week['posts'] > 0 || ($week['xp_gained'] ?? 0) > 0;
    }

    /**
     * Короткий рядок для пушу.
     *
     * @param  array<string, mixed>  $week
     */
    public function summary(array $week): string
    {
        $parts = [];
        if ($week['games'] !== []) {
            $parts[] = 'ігор: '.count($week['games']);
        }
        if ($week['friends'] > 0) {
            $parts[] = 'нових друзів: '.$week['friends'];
        }
        if ($week['moments'] > 0) {
            $parts[] = 'моментів: '.$week['moments'];
        }
        if (($week['xp_gained'] ?? 0) > 0) {
            $parts[] = '+'.$week['xp_gained'].' XP';
        }
        $b = $week['balance'] ?? null;
        if (is_array($b) && ($b['enabled'] ?? false) && ($b['minutes'] ?? 0) >= 30) {
            $h = (int) round($b['minutes'] / 60);
            $parts[] = isset($b['goal_hours']) ? "у грі {$h} год з {$b['goal_hours']}" : "у грі {$h} год";
        }

        return implode(' · ', $parts);
    }
}
