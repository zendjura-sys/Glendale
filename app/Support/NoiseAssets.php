<?php

namespace App\Support;

/**
 * Файли DeepFilterNet3 для шумодава «Максимальний» лежать на нашому сервері (не на чужому CDN):
 * wasm-збірка під AudioWorklet і модель. Завантажує `php artisan voice:noise-assets`.
 */
final class NoiseAssets
{
    public const DIR = 'voice/dfn3';

    /** Відносні шляхи — ті самі, що очікує клієнт (`{cdnUrl}/v3/...`). */
    public const FILES = [
        'v3/pkg/df_bg.wasm',
        'v3/models/DeepFilterNet3_onnx.tar.gz',
    ];

    public static function path(string $file = ''): string
    {
        return public_path(self::DIR.($file === '' ? '' : '/'.$file));
    }

    public static function ready(): bool
    {
        foreach (self::FILES as $file) {
            if (! is_file(self::path($file)) || filesize(self::path($file)) < 1024) {
                return false;
            }
        }

        return true;
    }

    public static function url(): string
    {
        return '/'.self::DIR;
    }
}
