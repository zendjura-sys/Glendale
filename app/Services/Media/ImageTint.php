<?php

namespace App\Services\Media;

use App\Models\MessageAttachment;
use App\Models\Photo;
use App\Models\PostAttachment;
use App\Support\ImageMemory;
use GdImage;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Колірна пляма фото (T21): кольори чотирьох чвертей, 12 біт на колір — разом 8 символів.
 * Сайт (`lib/tint.ts`) і застосунок (`lib/tint.dart`) розтягують її на місце фото, доки воно вантажиться.
 */
class ImageTint
{
    /** Відбитка не буде: прозоре, зіпсоване чи завелике зображення. Удруге не беремось. */
    public const NONE = '-';

    public static function shown(?string $tint): ?string
    {
        return $tint === self::NONE ? null : $tint;
    }

    public function fromImage(GdImage $image): string
    {
        $small = imagecreatetruecolor(8, 8);
        imagealphablending($small, false);
        imagesavealpha($small, true);
        imagecopyresampled($small, $image, 0, 0, 0, 0, 8, 8, imagesx($image), imagesy($image));

        $bits = '';
        foreach ([[0, 0], [4, 0], [0, 4], [4, 4]] as [$left, $top]) {
            $sum = [0, 0, 0];
            for ($i = 0; $i < 16; $i++) {
                $color = (int) imagecolorat($small, $left + $i % 4, $top + intdiv($i, 4));
                // Крізь прозоре фото пляма просвічувала б і після завантаження.
                if ((($color >> 24) & 0x7F) > 8) {
                    return self::NONE;
                }
                $sum[0] += ($color >> 16) & 0xFF;
                $sum[1] += ($color >> 8) & 0xFF;
                $sum[2] += $color & 0xFF;
            }
            foreach ($sum as $channel) {
                $bits .= sprintf('%04b', (int) round($channel / 16 / 17));
            }
        }
        $bytes = implode('', array_map(fn (string $byte) => chr((int) bindec($byte)), str_split($bits, 8)));

        return strtr(base64_encode($bytes), '+/', '-_');
    }

    public function fromFile(string $path, string $disk = 'public'): string
    {
        $storage = Storage::disk($disk);
        // Легкої копії досить, і читати її в десятки разів швидше.
        $copy = ImageThumbs::path($path, 160);
        $source = $disk === 'public' && $storage->exists($copy) ? $copy : $path;
        try {
            if (! $storage->exists($source) || ! ImageMemory::fitsFile($storage->path($source))) {
                return self::NONE;
            }
            $image = imagecreatefromstring((string) $storage->get($source));

            return $image === false ? self::NONE : $this->fromImage($image);
        } catch (Throwable) {
            return self::NONE;
        }
    }

    /** Відбитки для старих фото, порціями, від найновіших. */
    public function backfill(int $limit): int
    {
        $made = 0;
        foreach ([Photo::class, PostAttachment::class, MessageAttachment::class] as $class) {
            /** @var class-string<Photo|PostAttachment|MessageAttachment> $class */
            $query = $class::query()->whereNull('tint')->latest('id')->limit($limit - $made);
            if ($class !== Photo::class) {
                $query->where('type', 'image');
            }
            foreach ($query->get() as $row) {
                /** @var Model&object{path: string, tint: string|null} $row */
                $disk = $row instanceof MessageAttachment ? $row->disk : 'public';
                $row->timestamps = false;
                $row->forceFill(['tint' => $this->fromFile($row->path, $disk)])->saveQuietly();
                $made++;
            }
            if ($made >= $limit) {
                break;
            }
        }

        return $made;
    }
}
