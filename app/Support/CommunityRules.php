<?php

namespace App\Support;

/**
 * Правила спільноти коротко: людина бачить, яке саме правило порушено (страйк, обмеження).
 * Ключі збігаються з причинами скарг.
 */
class CommunityRules
{
    public const RULES = [
        'spam' => '1. Без спаму й реклами',
        'abuse' => '2. Без образ, мату й цькування',
        'scam' => '3. Без шахрайства',
        'impersonation' => '4. Справжня сторінка, не чужа',
        'fake' => '4. Справжня сторінка, не чужа',
        'cheat' => '5. Чесна гра без читів',
        'child_safety' => '6. Безпека дітей',
        'other' => 'Правила спільноти',
    ];

    public static function label(?string $rule): ?string
    {
        return $rule === null ? null : (self::RULES[$rule] ?? self::RULES['other']);
    }
}
