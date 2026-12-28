<?php

namespace App\Services\Chat;

use App\Http\Controllers\Settings\GameThemeController;
use App\Models\User;
use App\Support\Plugins\Plugins;

/**
 * Свій звук для окремого чату. Живе в налаштуваннях людини, тож діє на всіх пристроях і зникає разом із
 * «Повернути типові» сповіщень. Порожньо — чат звучить як усі. Тишу, паузу й «без звуку» не перебиває.
 */
class ChatSounds
{
    public const PREF = 'chat_sounds';

    /** Стільки чатів зі своїм звуком пам’ятаємо: найдавніший поступається новому. */
    private const LIMIT = 200;

    public function __construct(private readonly Plugins $plugins) {}

    public function for(User $user, int $conversationId): ?string
    {
        $sound = $this->plugins->on('chat_sounds') ? ((array) $user->pref(self::PREF, []))[$conversationId] ?? null : null;

        return in_array($sound, GameThemeController::SOUNDS, true) ? $sound : null;
    }

    public function set(User $user, int $conversationId, string $sound): ?string
    {
        $all = (array) $user->pref(self::PREF, []);
        unset($all[$conversationId]);
        if ($sound !== 'default') {
            $all[$conversationId] = $sound;
        }
        $user->mergePref([self::PREF => array_slice($all, -self::LIMIT, null, true)]);

        return $sound === 'default' ? null : $sound;
    }
}
