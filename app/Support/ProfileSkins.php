<?php

namespace App\Support;

use App\Models\User;

/**
 * Скіни профілю (config/profile_skins.php): кольори сторінки, візерунок і анімований банер.
 * Частина — усім, частина — з рівня профілю (за досягнення), частина — у GameCon+.
 * Вибір — у pref `profile_skin`; недоступний (рівень упав, GameCon+ скінчився) просто не діє.
 */
class ProfileSkins
{
    /** Рівень профілю без перерахунку: ProfileLevel::sync записує його в `level_seen`. */
    public static function level(User $user): int
    {
        $level = $user->pref('level_seen');

        return is_int($level) ? $level : 0;
    }

    /** @param  array<string, mixed>  $skin */
    public static function unlocked(User $user, array $skin): bool
    {
        return match ($skin['unlock'] ?? 'free') {
            'level' => self::level($user) >= (int) ($skin['level'] ?? 0),
            'plus' => $user->isPlus(),
            default => true,
        };
    }

    /**
     * Каталог для вибору: кожен скін із позначкою «закрито» й тим, як відкрити.
     *
     * @return list<array{id: string, name: string, colors: list<string>, pattern: string, header: string|null, unlock: string, level: int|null, locked: bool}>
     */
    public static function catalog(User $user): array
    {
        $out = [];
        foreach ((array) config('profile_skins.skins') as $id => $skin) {
            $out[] = [
                'id' => (string) $id,
                'name' => (string) $skin['name'],
                'colors' => array_values($skin['colors']),
                'pattern' => (string) $skin['pattern'],
                'header' => $skin['header'] ?? null,
                'unlock' => (string) ($skin['unlock'] ?? 'free'),
                'level' => isset($skin['level']) ? (int) $skin['level'] : null,
                'locked' => ! self::unlocked($user, $skin),
            ];
        }

        return $out;
    }

    /** Обраний скін людини (null — без скіна або закритий). */
    public static function selected(User $user): ?string
    {
        $id = $user->pref('profile_skin');

        return is_string($id) && is_array(config("profile_skins.skins.{$id}")) ? $id : null;
    }

    /**
     * Скін, що діє на сторінці людини.
     *
     * @return array{colors: list<string>, pattern: string, header: string|null}|null
     */
    public static function for(User $user): ?array
    {
        $id = self::selected($user);
        $skin = $id ? config("profile_skins.skins.{$id}") : null;
        if (! is_array($skin) || ! self::unlocked($user, $skin)) {
            return null;
        }

        return ['colors' => array_values($skin['colors']), 'pattern' => (string) $skin['pattern'], 'header' => $skin['header'] ?? null];
    }
}
