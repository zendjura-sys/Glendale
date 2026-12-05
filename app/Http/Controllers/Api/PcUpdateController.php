<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\AppFiles;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\JsonResponse;

/**
 * Автооновлення ПК-програми з того ж посилання, що й завантаження (Адмінка → Дизайн → Windows):
 * один установник і для першого встановлення, і для оновлення — нічого не викладають двічі.
 * Програма порівнює версію з назви файлу (GameCon-Setup-1.2611.2.exe) або sha256, тихо завантажує
 * установник і запускає його (установник Squirrel оновлює програму на місці).
 */
class PcUpdateController extends Controller
{
    public function __invoke(SiteSettings $settings): JsonResponse
    {
        $url = $settings->appLinks()['windows'] ?? null;
        if (! is_string($url)) {
            return response()->json(['available' => false]);
        }
        $file = AppFiles::all($settings)['windows'] ?? null;
        $name = $file['name'] ?? basename((string) parse_url($url, PHP_URL_PATH));
        preg_match('/(\d+\.\d{4}\.\d+(?:\.\d+)?)/', $name, $m);

        return response()->json([
            'available' => true,
            'url' => $url,
            'name' => $name,
            'version' => $m[1] ?? null,
            'sha256' => ($file['sha256'] ?? '') !== '' ? $file['sha256'] : null,
            'size' => $file['size'] ?? null,
        ]);
    }
}
