<?php

namespace App\Services\Notify;

use App\Models\Post;
use App\Models\TimeCapsule;
use App\Models\User;
use App\Notifications\RecapNotice;
use App\Services\Achievements;
use App\Services\FriendshipService;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Notifications\DatabaseNotification;

/**
 * Розсилки групи «Повернення». Кожна — не частіше свого інтервалу (відмітка в preferences),
 * кожну людина вимикає сама (notify_digest / missed_you / memories_notify / my_week).
 */
class Recaps
{
    public function __construct(private readonly MyWeek $week, private readonly FriendshipService $friends, private readonly DayRecap $day) {}

    /** Вечірнє зведення того, що чекало без пушу; веде на «Підсумок дня», якщо в людини він уже зібраний. */
    public function digest(): int
    {
        $sent = 0;
        User::query()->where('preferences->notify_digest', true)->chunkById(200, function ($users) use (&$sent) {
            foreach ($users as $user) {
                $held = $user->unreadNotifications()->where('data->held', true)->where('created_at', '>=', now()->subDay())->get();
                if ($held->isEmpty() || $this->sentWithin($user, 'digest_at', hours: 20)) {
                    continue;
                }
                $counts = $held->countBy(fn (DatabaseNotification $n) => match (true) {
                    str_contains((string) ($n->data['kind'] ?? ''), 'like') => 'Реакції',
                    str_contains((string) ($n->data['kind'] ?? ''), 'comment') => 'Коментарі',
                    ($n->data['kind'] ?? '') === 'mention' => 'Згадки',
                    default => 'Інше',
                });
                $line = $counts->map(fn (int $n, string $label) => "{$label}: {$n}")->implode(' · ');
                $user->notify(new RecapNotice('daily_digest', 'Зведення за день', $this->day->for($user)['ready'] ? '/day-recap' : '/notifications', $line));
                $user->mergePref(['digest_at' => now()->toIso8601String()]);
                $sent++;
            }
        });

        return $sent;
    }

    /** «Що пропустили»: 7–60 днів без заходу, не частіше разу на тиждень. */
    public function missed(): int
    {
        $sent = 0;
        User::query()->whereBetween('last_seen_at', [now()->subDays(60), now()->subDays(7)])->chunkById(200, function ($users) use (&$sent) {
            foreach ($users as $user) {
                if ($user->pref('missed_you') === false || $this->sentWithin($user, 'missed_you_at', hours: 24 * 7) || ! app(Plugins::class)->on('missed_recap')) {
                    continue;
                }
                $since = $user->last_seen_at ?? now()->subDays(7);
                $parts = [];
                $family = $user->unreadNotifications()->where('data->kind', 'like', 'family_%')->count();
                if ($family > 0) {
                    $parts[] = "у сім’ї: {$family}";
                }
                $posts = Post::query()->whereIn('author_id', $this->friends->friendIds($user))->where('is_draft', false)->where('created_at', '>=', $since)->count();
                if ($posts > 0) {
                    $parts[] = "нових записів друзів: {$posts}";
                }
                $unread = $user->unreadNotifications()->count();
                if ($unread > 0) {
                    $parts[] = "сповіщень: {$unread}";
                }
                if ($parts === []) {
                    continue;
                }
                $user->notify(new RecapNotice('missed_you', 'Поки вас не було', '/feed', implode(' · ', $parts)));
                $user->mergePref(['missed_you_at' => now()->toIso8601String()]);
                $sent++;
            }
        });

        return $sent;
    }

    /** «Цього дня»: власні записи цього дня минулих років, раз на день. */
    public function memories(): int
    {
        if (! app(Plugins::class)->on('memories')) {
            return 0;
        }
        $today = CarbonImmutable::now('Europe/Kyiv');
        $authors = Post::query()->where('is_draft', false)
            ->whereMonth('created_at', $today->month)->whereDay('created_at', $today->day)->whereYear('created_at', '<', $today->year)
            ->distinct()->pluck('author_id');
        $sent = 0;
        foreach (User::query()->whereIn('id', $authors)->get() as $user) {
            if ($user->pref('memories_notify') === false || $user->pref('memories_at') === $today->toDateString()) {
                continue;
            }
            $user->notify(new RecapNotice('memories', 'Цього дня у вас є спогади — подивіться й поділіться знову', '/memories'));
            $user->mergePref(['memories_at' => $today->toDateString()]);
            $sent++;
        }

        return $sent;
    }

    /** «Мій тиждень» щонеділі: коротка історія тижня; заразом — знімок XP для наступного тижня. */
    public function week(): int
    {
        $sent = 0;
        User::query()->where('last_seen_at', '>=', now()->subDays(14))->chunkById(200, function ($users) use (&$sent) {
            foreach ($users as $user) {
                $week = $this->week->for($user);
                $user->mergePref(['xp_week_start' => app(Achievements::class)->for($user)['xp']]);
                if ($user->pref('my_week') === false || ! app(Plugins::class)->on('my_week') || ! $this->week->worthSending($week)) {
                    continue;
                }
                $user->notify(new RecapNotice('my_week', 'Ваш тиждень у GameCon', '/my-week', $this->week->summary($week)));
                $sent++;
            }
        });

        return $sent;
    }

    /** Капсули, чий день настав: сповіщення адресатам. */
    public function capsules(): int
    {
        $sent = 0;
        TimeCapsule::query()->with('author')->whereNull('delivered_at')->where('open_at', '<=', now())->chunkById(100, function ($capsules) use (&$sent) {
            foreach ($capsules as $capsule) {
                $capsule->forceFill(['delivered_at' => now()])->save();
                $text = $capsule->to_type === 'self' ? 'Ваша капсула часу відкрилася' : $capsule->author->genderForm('надіслав вам капсулу часу — вона відкрилася', 'надіслала вам капсулу часу — вона відкрилася', '— відкрилася ваша капсула часу');
                foreach (User::query()->whereIn('id', $capsule->recipientIds())->get() as $user) {
                    $user->notify(new RecapNotice('time_capsule', $text, '/capsules', null, ['actor_id' => $capsule->to_type === 'self' ? null : $capsule->author_id]));
                    $sent++;
                }
            }
        });

        return $sent;
    }

    private function sentWithin(User $user, string $key, int $hours): bool
    {
        $at = $user->pref($key);

        return is_string($at) && CarbonImmutable::parse($at)->gt(now()->subHours($hours));
    }
}
