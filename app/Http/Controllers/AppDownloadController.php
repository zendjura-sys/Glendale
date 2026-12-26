<?php

namespace App\Http\Controllers;

use App\Support\AppFiles;
use App\Support\PageSeo;
use App\Support\Settings\SiteSettings;
use Inertia\Inertia;
use Inertia\Response;

/** Сторінка застосунку: магазини, де він є (Адмінка → Дизайн), пряме завантаження, знімки екранів. */
class AppDownloadController extends Controller
{
    public function __invoke(SiteSettings $settings): Response
    {
        return Inertia::render('app/index', [
            'links' => (object) $settings->appLinks(),
            // Розмір і контрольна сума завантажених у адмінці файлів — для перевірки після завантаження.
            'files' => (object) collect(AppFiles::all($settings))->map(fn (array $f) => [
                'name' => $f['name'], 'size' => $f['size'], 'sha256' => $f['sha256'], 'version' => AppFiles::version($f['name']),
            ])->all(),
            // У Google Play поки лише попередня реєстрація — тоді на Android спершу пропонуємо файл.
            'preregister' => $settings->playStoreBadge() === 'preregister',
            // Кожен пристрій показуємо таким, яким є його застосунок.
            'screens' => [
                'phone' => ['phone-home', 'phone-families', 'phone-profile', 'phone-sections'],
                'pc' => ['pc-chat', 'pc-games', 'pc-music', 'pc-events'],
                'watch' => ['watch-home', 'watch-music', 'watch-call', 'watch-chat', 'watch-party'],
            ],
        ])->withViewData(PageSeo::app($settings->appLinks(), self::version(), $settings->appPlatforms()));
    }

    /** Версія застосунку з mobile/pubspec.yaml (без номера збірки). */
    private static function version(): ?string
    {
        $file = base_path('mobile/pubspec.yaml');
        if (! is_file($file) || preg_match('/^version:\s*([0-9.]+)/m', (string) file_get_contents($file), $m) !== 1) {
            return null;
        }

        return $m[1];
    }
}
