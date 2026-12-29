<?php

namespace App\Support;

use App\Support\Settings\SiteSettings;

/** Значок Android-застосунку: один для всіх, обирає адміністратор. Ключі — ті самі, що в AppIcon.kt і scripts/app-icons.mjs. */
final class AndroidIcon
{
    public const DEFAULT = 'neon';

    public const ICONS = [
        'neon' => 'Неон',
        'white' => 'Білий',
        'glass_light' => 'Світле скло',
        'glass_dark' => 'Темне скло',
        'mono' => 'Чорний',
        'festive' => 'Святковий',
    ];

    public static function selected(): string
    {
        $saved = app(SiteSettings::class)->get('android_icon', self::DEFAULT);

        return is_string($saved) && isset(self::ICONS[$saved]) ? $saved : self::DEFAULT;
    }
}
