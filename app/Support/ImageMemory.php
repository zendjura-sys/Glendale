<?php

namespace App\Support;

/**
 * Чи вистачить пам'яті розпакувати картинку. JPEG на 5 МБ зі 108-мегапіксельної камери розгортається в 430 МБ,
 * а нестачу пам'яті PHP не дає перехопити — запит просто падає з 500.
 */
class ImageMemory
{
    /** Байтів на піксель: 4 — сама картинка, решта — запас на зменшену копію й кодування. */
    private const PER_PIXEL = 5;

    /** Фото з поворотом у EXIF під час обертання живе в пам'яті двічі. */
    private const PER_PIXEL_ROTATED = 9;

    /** @param  string  $path  файл на диску */
    public static function fitsFile(string $path): bool
    {
        $info = @getimagesize($path);
        $exif = ($info[2] ?? null) === IMAGETYPE_JPEG && function_exists('exif_read_data') ? @exif_read_data($path) : false;

        return self::fits($info, is_array($exif) && (int) ($exif['Orientation'] ?? 1) > 1);
    }

    public static function fitsBytes(string $bytes): bool
    {
        return self::fits(@getimagesizefromstring($bytes), false);
    }

    /** imagecreatefromstring, що відмовляє завеликим замість падіння. */
    public static function decode(?string $bytes): \GdImage|false
    {
        return $bytes !== null && $bytes !== '' && self::fitsBytes($bytes) ? @imagecreatefromstring($bytes) : false;
    }

    /** @param  array<int|string, mixed>|false  $info */
    private static function fits(array|false $info, bool $rotated): bool
    {
        // Розмір невідомий (не картинка чи рідкісний формат) — вирішує декодер.
        if ($info === false) {
            return true;
        }

        return (int) $info[0] * (int) $info[1] * ($rotated ? self::PER_PIXEL_ROTATED : self::PER_PIXEL) < self::free();
    }

    private static function free(): int
    {
        $limit = ini_parse_quantity((string) ini_get('memory_limit'));

        return $limit <= 0 ? PHP_INT_MAX : $limit - memory_get_usage(true) - 32 * 1024 * 1024;
    }
}
