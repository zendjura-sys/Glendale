<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\AppFiles;
use App\Support\Changelog\Changelog;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\JsonResponse;

/**
 * «Є нова версія» для застосунку, встановленого файлом із сайту: який APK викладено (Адмінка → Дизайн) і що в ньому нового.
 * Збірка з Google Play сюди не звертається: її оновлює лише сам Google (правила магазину).
 */
class AppUpdateController extends Controller
{
    public function __invoke(SiteSettings $settings): JsonResponse
    {
        $file = AppFiles::all($settings)['apk'] ?? null;
        $version = $file === null ? null : AppFiles::version($file['name']);
        if ($file === null || $version === null) {
            return response()->json(['available' => false]);
        }
        $latest = Changelog::entries('android')[0] ?? null;

        return response()->json([
            'available' => true,
            'version' => $version,
            'url' => $file['url'],
            'size' => $file['size'],
            'changes' => $latest === null ? [] : array_slice([...array_column($latest['cards'], 'title'), ...array_column($latest['more'], 'text')], 0, 5),
        ]);
    }
}
