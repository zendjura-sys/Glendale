<?php

namespace App\Services\Notify;

use App\Http\Controllers\Settings\GameThemeController;
use App\Models\User;
use Illuminate\Support\Facades\Storage;

/**
 * Свої звуки за категоріями: друг у грі, сім’я, дзвінок. Решта — загальний звук сповіщень.
 * «custom» — короткий файл, який людина завантажила сама (один на акаунт).
 */
class NotifySounds
{
    public const CATEGORIES = ['game', 'family', 'call'];

    public const CUSTOM = 'custom';

    public const PREF = 'notify_sounds';

    public const FILE_PREF = 'notify_sound_file';

    /** Android-канали за категоріями: звук каналу людина може змінити в системі. */
    public const CHANNELS = ['game' => 'notify_game', 'family' => 'notify_family', 'call' => 'notify_call'];

    public static function category(?string $kind): ?string
    {
        $kind = (string) $kind;

        return match (true) {
            in_array($kind, ['friend_playing', 'join_game', 'party_invite', 'party_time', 'party_full', 'party_quick', 'party_training', 'party_challenge', 'party_repeat', 'game_night_invite', 'game_night_set', 'stream_live'], true) => 'game',
            str_starts_with($kind, 'family_') => 'family',
            in_array($kind, ['call', 'missed_call'], true) => 'call',
            default => null,
        };
    }

    /** Категорія найсвіжішого непрочитаного; «silent» — тихе (повідомлення без звуку, беззвучні тривоги). */
    public static function freshest(User $user): ?string
    {
        $data = $user->unreadNotifications()->latest()->first()->data ?? [];

        return ($data['silent'] ?? false) === true ? 'silent' : self::category((string) ($data['kind'] ?? ''));
    }

    /** @return array<string, string> категорія → звук (типово — загальний). */
    public static function for(User $user): array
    {
        $saved = (array) $user->pref(self::PREF, []);
        $allowed = [...GameThemeController::SOUNDS, self::CUSTOM];
        $out = [];
        foreach (self::CATEGORIES as $category) {
            $value = $saved[$category] ?? 'default';
            $out[$category] = in_array($value, $allowed, true) && ($value !== self::CUSTOM || self::file($user) !== null) ? $value : 'default';
        }

        return $out;
    }

    public static function file(User $user): ?string
    {
        $path = $user->pref(self::FILE_PREF);

        return is_string($path) && $path !== '' ? Storage::disk('public')->url($path) : null;
    }
}
