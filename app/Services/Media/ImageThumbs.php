<?php

namespace App\Services\Media;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\Encoders\AvifEncoder;
use Intervention\Image\Encoders\WebpEncoder;
use Intervention\Image\ImageManager;
use Throwable;

/**
 * Легкі копії картинок: `thumb/{ширина}/{шлях оригіналу}.avif` (або .webp, якщо сервер не вміє AVIF).
 *
 * Сайт і застосунок просять копію за адресою, виведеною з адреси оригіналу; немає копії — показують оригінал.
 * Тому тут нічого не можна зламати: копії лише пришвидшують, їх завжди можна видалити й зробити знову.
 */
class ImageThumbs
{
    /** Ширини мають збігатися з resources/js/lib/thumb.ts і mobile/lib/thumb.dart. */
    public const WIDTHS = [160, 640, 1280];

    public const ROOT = 'thumb';

    /** Кліпи й тимчасове не чіпаємо: приховане має зникати одразу. */
    private const SKIP = ['thumb/', 'moments/', 'support-tmp/', 'stickers/'];

    private const MAX_PIXELS = 40_000_000;

    public static function extension(): string
    {
        return function_exists('imageavif') ? 'avif' : 'webp';
    }

    public static function path(string $original, int $width): string
    {
        return self::ROOT.'/'.$width.'/'.$original.'.'.self::extension();
    }

    public static function supports(string $path): bool
    {
        return preg_match('/\.(jpe?g|png|webp)$/i', $path) === 1
            && ! str_contains($path, '..')
            && array_filter(self::SKIP, fn (string $prefix) => str_starts_with($path, $prefix)) === [];
    }

    /** Робить копії, яких бракує. Повертає, скільки зроблено. */
    public function make(string $path): int
    {
        $disk = Storage::disk('public');
        $missing = self::supports($path)
            ? array_filter(self::WIDTHS, fn (int $width) => ! $disk->exists(self::path($path, $width)))
            : [];
        $failed = 'thumb-failed:'.sha1($path);
        if ($missing === [] || ! $disk->exists($path) || Cache::has($failed)) {
            return 0;
        }

        try {
            $info = getimagesize($disk->path($path));
            if ($info === false || $info[0] * $info[1] > self::MAX_PIXELS) {
                Cache::put($failed, true, now()->addMonth());

                return 0;
            }
            $manager = ImageManager::usingDriver(Driver::class);
            foreach ($missing as $width) {
                $image = $manager->decodePath($disk->path($path));
                $image->scaleDown(width: $width);
                $encoder = self::extension() === 'avif' ? new AvifEncoder(quality: 58) : new WebpEncoder(quality: 76);
                $disk->put(self::path($path, $width), (string) $image->encode($encoder));
            }
        } catch (Throwable $e) {
            // Анімований WebP чи бита картинка: лишається оригінал.
            Cache::put($failed, true, now()->addMonth());
            report_if(! str_contains($e::class, 'Intervention'), $e);

            return 0;
        }

        return count($missing);
    }

    public function delete(string $path): void
    {
        foreach (self::WIDTHS as $width) {
            Storage::disk('public')->delete([self::ROOT."/{$width}/{$path}.avif", self::ROOT."/{$width}/{$path}.webp"]);
        }
    }

    /** Прибирає копії, чий оригінал видалено (допис, фото чи акаунт видалили повз ImageStorage). */
    public function prune(): int
    {
        $disk = Storage::disk('public');
        $removed = 0;
        foreach ($disk->allFiles(self::ROOT) as $file) {
            if (preg_match('#^'.self::ROOT.'/\d+/(.+)\.(?:avif|webp)$#', $file, $m) === 1 && ! $disk->exists($m[1])) {
                $disk->delete($file);
                $removed++;
            }
        }

        return $removed;
    }

    /** Копії для старих картинок, порціями. */
    public function backfill(int $limit): int
    {
        $made = 0;
        foreach (Storage::disk('public')->allFiles() as $file) {
            if ($made >= $limit) {
                break;
            }
            $made += $this->make($file) > 0 ? 1 : 0;
        }

        return $made;
    }
}
