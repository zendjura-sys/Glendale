<?php

namespace App\Support\LiveCast;

use App\Models\Livecast;
use App\Models\LiveShow;
use App\Models\User;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\Cache;

/**
 * Режим стримера: увімкнений вручну або сам — поки людина веде ефір (LiveCast чи GameCast),
 * якщо не вимкнула «Вмикати під час ефіру». Тоді на екрані розмиті пошта, листування,
 * ніки й тексти сповіщень.
 */
final class StreamerMode
{
    public static function active(User $user): bool
    {
        if (! app(Plugins::class)->on('streamer_mode')) {
            return false;
        }
        if ($user->pref('streamer_mode') === true) {
            return true;
        }

        return $user->pref('streamer_mode_auto', true) !== false && self::onAir($user);
    }

    /** Чи веде людина ефір зараз (кеш 30 с — перевіряється на кожній сторінці). */
    public static function onAir(User $user): bool
    {
        return Cache::remember('streamer:on-air:'.$user->id, 30, fn () => Livecast::query()->where('host_id', $user->id)->where('status', Livecast::LIVE)->exists()
            || LiveShow::query()->where('host_id', $user->id)->where('status', LiveShow::LIVE)->exists());
    }

    public static function forget(User|int $user): void
    {
        Cache::forget('streamer:on-air:'.($user instanceof User ? $user->id : $user));
    }
}
