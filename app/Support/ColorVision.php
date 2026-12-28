<?php

namespace App\Support;

use App\Models\User;

/**
 * Режим для дальтоників (Налаштування → Вигляд): палітра, у якій «добре/погано» не тримається
 * лише на червоному й зеленому, а статуси мають ще й значок (не лише колір).
 *   none — звичайні кольори;
 *   protanopia / deuteranopia — зелений → синій, червоний → помаранчевий;
 *   tritanopia — синій → бірюзовий, жовтий → рожевий.
 * Ставиться на <html data-cvd> ще на сервері; застосунок і ПК читають `color_vision` з акаунта.
 */
class ColorVision
{
    public const MODES = ['none', 'protanopia', 'deuteranopia', 'tritanopia'];

    public static function for(?User $user): string
    {
        $mode = (string) $user?->pref('color_vision', 'none');

        return in_array($mode, self::MODES, true) ? $mode : 'none';
    }
}
