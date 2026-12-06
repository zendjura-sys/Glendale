<?php

namespace App\Support;

use App\Models\ProfileSkinTrack;
use App\Models\User;
use App\Support\Plugins\Plugins;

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
     * @return list<array{id: string, name: string, image: string|null, thumb: string|null, track: string|null, colors: list<string>, pattern: string, header: string|null, unlock: string, level: int|null, locked: bool}>
     */
    public static function catalog(User $user): array
    {
        $tracks = app(Plugins::class)->on('profile_skin_music') ? self::tracks() : [];
        $out = [];
        foreach ((array) config('profile_skins.skins') as $id => $skin) {
            $out[] = [
                'id' => (string) $id,
                'name' => (string) $skin['name'],
                'image' => self::image($skin),
                'thumb' => self::image($skin, '-thumb'),
                'track' => isset($tracks[$id]) ? ($tracks[$id]->title ?? '') : null,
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
     * @return array{colors: list<string>, pattern: string, header: string|null, image: string|null}|null
     */
    public static function for(User $user): ?array
    {
        $id = self::selected($user);
        $skin = $id ? config("profile_skins.skins.{$id}") : null;
        if (! is_array($skin) || ! self::unlocked($user, $skin)) {
            return null;
        }

        return ['colors' => array_values($skin['colors']), 'pattern' => (string) $skin['pattern'], 'header' => $skin['header'] ?? null, 'image' => self::image($skin)];
    }

    /**
     * Повна адреса картинки скіна (у застосунку й ПК теж відкривається).
     *
     * @param  array<string, mixed>  $skin
     */
    private static function image(array $skin, string $suffix = ''): ?string
    {
        return isset($skin['image']) ? asset($skin['image'].$suffix.'.webp') : null;
    }

    /**
     * Треки скінів, що є (ключ — id скіна).
     *
     * @return array<string, ProfileSkinTrack>
     */
    public static function tracks(): array
    {
        return ProfileSkinTrack::query()->get()->keyBy('skin')->all();
    }

    /** Власник увімкнув «Музика скіна» на своїй сторінці (типово — вимкнено). */
    public static function musicOn(User $user): bool
    {
        return $user->pref('skin_music') === true;
    }

    /**
     * Саундтрек, що грає гостю на сторінці людини: скін діє, власник увімкнув музику,
     * адмін завантажив трек, а гість не вимкнув музику скінів. autoplay — налаштування гостя.
     *
     * @return array{url: string, title: string|null, skin: string, autoplay: bool}|null
     */
    public static function trackFor(User $owner, ?User $viewer): ?array
    {
        $id = self::selected($owner);
        if ($id === null || self::for($owner) === null || ! self::musicOn($owner) || ! app(Plugins::class)->on('profile_skin_music')) {
            return null;
        }
        if ($viewer && $viewer->pref('skin_music_listen') === false) {
            return null;
        }
        $track = ProfileSkinTrack::query()->where('skin', $id)->first();

        return $track ? [
            'url' => $track->url(),
            'title' => $track->title,
            'skin' => $id,
            'autoplay' => $viewer === null || $viewer->pref('skin_music_autoplay') !== false,
        ] : null;
    }
}
