<?php

namespace App\Support;

use App\Models\Message;
use App\Models\Post;
use App\Models\User;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\Cache;

/**
 * Рівні довіри: новачок спершу обмежений у посиланнях і листах незнайомим, права ростуть з
 * віком акаунта й активністю. 0 — новачок, 1 — учасник, 2 — свій, 3 — перевірений (верифікація).
 */
class TrustLevel
{
    public const NEWCOMER = 0;

    public const MEMBER = 1;

    public const REGULAR = 2;

    public const TRUSTED = 3;

    public const LABELS = [
        self::NEWCOMER => 'Новачок',
        self::MEMBER => 'Учасник',
        self::REGULAR => 'Свій',
        self::TRUSTED => 'Перевірений',
    ];

    /** Скільки нових діалогів з незнайомими новачок може почати за добу. */
    public const NEWCOMER_DAILY_DMS = 3;

    public static function of(User $user): int
    {
        if (! app(Plugins::class)->on('trust_levels') || $user->isStaff() || $user->is_verified) {
            return self::TRUSTED;
        }

        return (int) Cache::remember("trust:{$user->id}", 600, function () use ($user) {
            $days = (int) $user->created_at?->diffInDays(now());
            $activity = Post::query()->where('author_id', $user->id)->count()
                + Message::query()->where('user_id', $user->id)->limit(50)->count();
            if ($days >= 30 && $activity >= 30) {
                return self::REGULAR;
            }
            if ($days >= 3 && $activity >= 5) {
                return self::MEMBER;
            }

            return self::NEWCOMER;
        });
    }

    public static function newcomer(User $user): bool
    {
        return self::of($user) === self::NEWCOMER;
    }

    /**
     * Для налаштувань: рівень, назва й що відкриється далі.
     *
     * @return array{level: int, label: string, limits: list<string>, next: string|null}
     */
    public static function state(User $user): array
    {
        $level = self::of($user);

        return [
            'level' => $level,
            'label' => self::LABELS[$level],
            'limits' => $level === self::NEWCOMER
                ? ['Посилання незнайомим у особистих — після кількох днів активності.', 'До '.self::NEWCOMER_DAILY_DMS.' нових діалогів з незнайомими на добу.']
                : [],
            'next' => match ($level) {
                self::NEWCOMER => 'Учасник: 3 дні на GameCon і 5 записів чи повідомлень.',
                self::MEMBER => 'Свій: 30 днів і 30 записів чи повідомлень.',
                default => null,
            },
        ];
    }
}
