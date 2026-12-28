<?php

namespace App\Services\Profile;

use App\Models\User;
use App\Models\UserCosmetic;
use App\Notifications\LevelUp;
use App\Services\Achievements;
use App\Services\Quests\SeasonPass;

/**
 * Рівень профілю: досвід з активності (App\Services\Achievements), назви рівнів, нагороди
 * за віхи (косметика в інвентар сезонного пропуску) і сповіщення про новий рівень.
 */
class ProfileLevel
{
    /** Рівень → нагорода (косметика з config/season_pass.php). */
    public const REWARDS = [
        5 => ['type' => 'frame', 'value' => 'lvl_bronze'],
        10 => ['type' => 'frame', 'value' => 'lvl_veteran'],
        15 => ['type' => 'frame', 'value' => 'lvl_legend'],
        25 => ['type' => 'badge', 'value' => 'lvl_myth'],
    ];

    public function __construct(private readonly Achievements $achievements) {}

    /**
     * Звірити рівень: видати нагороди за пройдені віхи й сповістити про новий рівень (раз на рівень).
     * Перший виклик лише запам'ятовує рівень — щоб старі акаунти не отримали лавину сповіщень.
     */
    public function sync(User $user): int
    {
        $level = $this->achievements->for($user)['level'];
        $seen = $user->pref('level_seen');
        foreach (self::REWARDS as $at => $reward) {
            if ($level >= $at) {
                UserCosmetic::query()->firstOrCreate(
                    ['user_id' => $user->id, 'type' => $reward['type'], 'value' => $reward['value']],
                    ['source' => 'level:'.$at],
                );
            }
        }
        if (! is_int($seen) || $level > $seen) {
            if (is_int($seen)) {
                $user->notify(new LevelUp($level, $this->achievements->for($user)['title']));
            }
            $user->mergePref(['level_seen' => $level]);
        }

        return $level;
    }

    /**
     * Що відсвяткувати в застосунку: новий рівень і бейджі, відкриті після попереднього запиту. Кожне віддається раз;
     * перший запит лише ставить точку відліку.
     *
     * @return array{level: array{level: int, title: string}|null, badges: list<array{key: string, title: string, icon: string, rarity: float|null}>}
     */
    public function fresh(User $user): array
    {
        $level = $this->sync($user);
        $data = $this->achievements->for($user);
        $earned = collect($data['badges'])->where('earned', true)->keyBy('key');
        $seen = $user->pref('moments_seen');
        $first = ! is_array($seen);
        $before = $first ? [] : (array) ($seen['badges'] ?? []);
        $new = $first ? collect() : $earned->except($before);
        $up = ! $first && $level > (int) ($seen['level'] ?? $level);

        if ($first || $up || $new->isNotEmpty()) {
            // Старі ключі лишаються: вимкнений на час розділ не зробить давній бейдж «новим».
            $user->mergePref(['moments_seen' => [
                'level' => max($level, (int) ($seen['level'] ?? 0)),
                'badges' => array_values(array_unique([...$before, ...$earned->keys()->all()])),
            ]]);
        }

        $badges = [];
        foreach ($new as $badge) {
            $rarity = $badge['rarity'] ?? null;
            $badges[] = [
                'key' => (string) $badge['key'],
                'title' => (string) $badge['title'],
                'icon' => (string) $badge['icon'],
                'rarity' => is_numeric($rarity) ? (float) $rarity : null,
            ];
        }

        return [
            'level' => $up ? ['level' => $level, 'title' => $data['title']] : null,
            'badges' => $badges,
        ];
    }

    /**
     * Сторінка «Рівень і досвід».
     *
     * @return array<string, mixed>
     */
    public function page(User $user): array
    {
        $this->sync($user);
        $data = $this->achievements->for($user);
        $pass = app(SeasonPass::class);

        return [
            'level' => $data['level'],
            'title' => $data['title'],
            'xp' => $data['xp'],
            'level_xp' => $data['level_xp'],
            'next_xp' => $data['next_xp'],
            'sources' => array_values(array_filter($data['sources'] ?? [], fn (array $s) => $s['per'] > 0)),
            'titles' => collect($this->achievements->titles())->map(fn (string $name, int $from) => ['from' => $from, 'name' => $name, 'xp' => $this->achievements->xpFor($from)])->values(),
            'rewards' => collect(self::REWARDS)->map(fn (array $r, int $at) => ['level' => $at, 'reward' => $pass->reward($r), 'reached' => $data['level'] >= $at])->values(),
            'earned' => $data['earned'],
            'total' => $data['total'],
        ];
    }
}
