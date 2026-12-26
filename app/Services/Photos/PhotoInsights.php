<?php

namespace App\Services\Photos;

use App\Models\Photo;
use App\Models\User;
use App\Support\ImageMemory;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Дублікати й схожі фото (dHash, без автовидалення) і карта спогадів (EXIF: місце й дата, лише для автора).
 */
class PhotoInsights
{
    /** Відстань Геммінга між хешами, за якої фото вважаємо схожими. */
    public const SIMILAR = 6;

    /** Скільки хешів дорахувати за один запит (старі фото без хешу). */
    public const HASH_BATCH = 300;

    /** Скільки останніх фото порівнювати. */
    public const SCAN = 1500;

    /**
     * Дата й координати з EXIF оригіналу (до перекодування у WebP, яке EXIF прибирає).
     *
     * @return array{taken_at: CarbonImmutable|null, lat: float|null, lng: float|null}
     */
    public function exif(UploadedFile $file): array
    {
        $out = ['taken_at' => null, 'lat' => null, 'lng' => null];
        if (! function_exists('exif_read_data') || ! in_array($file->getMimeType(), ['image/jpeg', 'image/tiff'], true)) {
            return $out;
        }
        try {
            $exif = @exif_read_data($file->getRealPath(), null, true);
        } catch (Throwable) {
            return $out;
        }
        if (! is_array($exif)) {
            return $out;
        }
        $date = $exif['EXIF']['DateTimeOriginal'] ?? $exif['IFD0']['DateTime'] ?? null;
        if (is_string($date) && preg_match('/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/', $date) === 1) {
            try {
                $out['taken_at'] = CarbonImmutable::createFromFormat('Y:m:d H:i:s', $date) ?: null;
            } catch (Throwable) {
            }
        }
        $gps = $exif['GPS'] ?? null;
        if (is_array($gps) && isset($gps['GPSLatitude'], $gps['GPSLongitude'])) {
            $lat = self::degrees($gps['GPSLatitude'], (string) ($gps['GPSLatitudeRef'] ?? 'N'));
            $lng = self::degrees($gps['GPSLongitude'], (string) ($gps['GPSLongitudeRef'] ?? 'E'));
            if ($lat !== null && $lng !== null && abs($lat) <= 90 && abs($lng) <= 180 && ($lat !== 0.0 || $lng !== 0.0)) {
                $out['lat'] = round($lat, 6);
                $out['lng'] = round($lng, 6);
            }
        }

        return $out;
    }

    /** dHash 64 біти (hex) збереженого фото або null. */
    public function hash(string $path): ?string
    {
        $disk = Storage::disk('public');
        if (! $disk->exists($path)) {
            return null;
        }
        $src = ImageMemory::decode($disk->get($path));
        if ($src === false) {
            return null;
        }
        $small = imagecreatetruecolor(9, 8);
        imagecopyresampled($small, $src, 0, 0, 0, 0, 9, 8, imagesx($src), imagesy($src));
        $bits = '';
        for ($y = 0; $y < 8; $y++) {
            for ($x = 0; $x < 8; $x++) {
                $bits .= self::luma($small, $x, $y) > self::luma($small, $x + 1, $y) ? '1' : '0';
            }
        }
        $hex = '';
        foreach (str_split($bits, 4) as $nibble) {
            $hex .= dechex((int) bindec($nibble));
        }

        return $hex;
    }

    /**
     * Групи схожих фото людини; «найкраще» — найбільша роздільність, далі розмір файлу.
     *
     * @return array{groups: list<array{best: int, photos: list<array<string, mixed>>}>, pending: int}
     */
    public function duplicates(User $user): array
    {
        $missing = Photo::query()->where('user_id', $user->id)->whereNull('phash')->latest('id')->limit(self::HASH_BATCH)->get();
        foreach ($missing as $photo) {
            $photo->forceFill(['phash' => $this->hash($photo->path) ?? '-'])->saveQuietly();
        }
        $pending = max(0, Photo::query()->where('user_id', $user->id)->whereNull('phash')->count());

        $photos = Photo::query()->with('album')->where('user_id', $user->id)->whereNotNull('phash')->where('phash', '!=', '-')
            ->latest('id')->limit(self::SCAN)->get()->values()->all();
        $used = [];
        $groups = [];
        $count = count($photos);
        for ($i = 0; $i < $count; $i++) {
            if (isset($used[$i])) {
                continue;
            }
            $group = [$photos[$i]];
            for ($j = $i + 1; $j < $count; $j++) {
                if (! isset($used[$j]) && self::distance((string) $photos[$i]->phash, (string) $photos[$j]->phash) <= self::SIMILAR) {
                    $group[] = $photos[$j];
                    $used[$j] = true;
                }
            }
            if (count($group) > 1) {
                usort($group, fn (Photo $a, Photo $b) => [($b->width ?? 0) * ($b->height ?? 0), $b->size ?? 0] <=> [($a->width ?? 0) * ($a->height ?? 0), $a->size ?? 0]);
                $groups[] = [
                    'best' => $group[0]->id,
                    'photos' => array_map(fn (Photo $p) => [
                        ...$p->toThumb(),
                        'width' => $p->width,
                        'height' => $p->height,
                        'size' => $p->size,
                        'album' => $p->album?->title,
                    ], $group),
                ];
            }
        }

        return ['groups' => array_slice($groups, 0, 60), 'pending' => $pending];
    }

    /**
     * Карта спогадів: місця (округлені координати) з датами й обкладинкою. Лише власні фото.
     *
     * @return list<array{lat: float, lng: float, count: int, from: string|null, to: string|null, cover: string, photos: list<array<string, mixed>>}>
     */
    public function places(User $user): array
    {
        $photos = Photo::query()->where('user_id', $user->id)->whereNotNull('lat')->whereNotNull('lng')
            ->orderBy('taken_at')->limit(3000)->get();
        $places = [];
        foreach ($photos as $photo) {
            $key = round((float) $photo->lat, 2).','.round((float) $photo->lng, 2);
            $places[$key] ??= ['lat' => round((float) $photo->lat, 3), 'lng' => round((float) $photo->lng, 3), 'items' => []];
            $places[$key]['items'][] = $photo;
        }
        $out = [];
        foreach ($places as $place) {
            $items = $place['items'];
            $dates = array_values(array_filter(array_map(fn (Photo $p) => $p->taken_at?->toDateString(), $items)));
            $out[] = [
                'lat' => $place['lat'],
                'lng' => $place['lng'],
                'count' => count($items),
                'from' => $dates[0] ?? null,
                'to' => $dates === [] ? null : $dates[count($dates) - 1],
                'cover' => $items[count($items) - 1]->url,
                'photos' => array_map(fn (Photo $p) => [...$p->toThumb(), 'taken_at' => $p->taken_at?->toIso8601String()], array_slice($items, -12)),
            ];
        }
        usort($out, fn ($a, $b) => ($b['to'] ?? '') <=> ($a['to'] ?? ''));

        return $out;
    }

    public static function distance(string $a, string $b): int
    {
        $d = 0;
        for ($i = 0; $i < 16; $i++) {
            $d += substr_count(decbin(hexdec($a[$i] ?? '0') ^ hexdec($b[$i] ?? '0')), '1');
        }

        return $d;
    }

    private static function luma(\GdImage $img, int $x, int $y): int
    {
        $rgb = imagecolorat($img, $x, $y);

        return (int) ((($rgb >> 16) & 0xFF) * 0.299 + (($rgb >> 8) & 0xFF) * 0.587 + ($rgb & 0xFF) * 0.114);
    }

    private static function degrees(mixed $parts, string $ref): ?float
    {
        if (! is_array($parts) || count($parts) < 3) {
            return null;
        }
        $num = function (mixed $v): float {
            if (is_string($v) && str_contains($v, '/')) {
                [$a, $b] = array_map('floatval', explode('/', $v, 2));

                return $b == 0.0 ? 0.0 : $a / $b;
            }

            return is_numeric($v) ? (float) $v : 0.0;
        };
        $value = $num($parts[0]) + $num($parts[1]) / 60 + $num($parts[2]) / 3600;

        return in_array(strtoupper($ref), ['S', 'W'], true) ? -$value : $value;
    }
}
