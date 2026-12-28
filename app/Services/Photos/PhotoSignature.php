<?php

namespace App\Services\Photos;

use App\Models\User;
use App\Support\Plugins\Plugins;
use GdImage;
use Illuminate\Support\Facades\Storage;
use Intervention\Image\Encoders\WebpEncoder;
use Intervention\Image\Interfaces\ImageInterface;
use RuntimeException;

/**
 * «Підпис на фото» (T112): нік автора в кутку фото альбомів. Вибір людини — у налаштуваннях, типово вимкнено.
 * Чиста копія лишається автору поза публічною текою. Аватари, докази й вкладення чатів сюди не потрапляють:
 * підпис кличе лише завантаження в альбом.
 */
class PhotoSignature
{
    public const PREF = 'photo_sign';

    public const CORNERS = ['tl', 'tr', 'bl', 'br'];

    /** Менше фото підпис закрив би цілком. */
    public const MIN_SIDE = 240;

    /** @return array{on: bool, corner: string, bold: bool, text: string} */
    public function settings(User $user): array
    {
        $saved = (array) $user->pref(self::PREF, []);

        return [
            'on' => ($saved['on'] ?? false) === true,
            'corner' => in_array($saved['corner'] ?? null, self::CORNERS, true) ? $saved['corner'] : 'br',
            'bold' => ($saved['bold'] ?? false) === true,
            'text' => '@'.$user->username,
        ];
    }

    /** @return array{on: bool, corner: string, bold: bool, text: string}|null */
    public function active(User $user): ?array
    {
        $settings = $this->settings($user);

        return $settings['on'] && app(Plugins::class)->on('photo_sign') ? $settings : null;
    }

    /**
     * Підписує картинку. Повертає чисту копію (WebP) або null, якщо фото замале чи анімоване.
     *
     * @param  array{corner: string, bold: bool, text: string}  $sign
     */
    public function draw(ImageInterface $image, array $sign): ?string
    {
        $gd = $image->core()->native();
        if (! $gd instanceof GdImage || $image->isAnimated() || min(imagesx($gd), imagesy($gd)) < self::MIN_SIDE) {
            return null;
        }
        $clean = (string) $image->encode(new WebpEncoder(quality: 84));

        $width = imagesx($gd);
        $height = imagesy($gd);
        $font = resource_path('fonts/'.($sign['bold'] ? 'Montserrat-Bold.ttf' : 'Montserrat-Medium.ttf'));
        $size = max(9.0, min($width, $height) * ($sign['bold'] ? 0.032 : 0.022));
        $box = $this->box($size, $font, $sign['text']);
        // Довгий нік не ширший за 60 % фото.
        if ($box['width'] > $width * 0.6) {
            $size *= $width * 0.6 / $box['width'];
            $box = $this->box($size, $font, $sign['text']);
        }
        $pad = (int) round(min($width, $height) * 0.025);
        $x = str_ends_with($sign['corner'], 'l') ? $pad : $width - $pad - $box['width'];
        $y = str_starts_with($sign['corner'], 't') ? $pad + $box['up'] : $height - $pad - $box['down'];

        imagealphablending($gd, true);
        // Світлий текст із темним обідком видно і на снігу, і вночі.
        $edge = (int) imagecolorallocatealpha($gd, 0, 0, 0, $sign['bold'] ? 50 : 92);
        $ink = (int) imagecolorallocatealpha($gd, 255, 255, 255, $sign['bold'] ? 5 : 48);
        $step = max(1, (int) round($size / 14));
        foreach ([[-1, 0], [1, 0], [0, -1], [0, 1]] as [$dx, $dy]) {
            imagettftext($gd, $size, 0, $x + $dx * $step, $y + $dy * $step, $edge, $font, $sign['text']);
        }
        imagettftext($gd, $size, 0, $x, $y, $ink, $font, $sign['text']);

        return $clean;
    }

    public function keepClean(string $path, string $clean): void
    {
        Storage::disk('local')->put($this->cleanPath($path), $clean);
    }

    /** Де лежить чиста копія; null — фото без підпису. */
    public function clean(string $path): ?string
    {
        $clean = $this->cleanPath($path);

        return Storage::disk('local')->exists($clean) ? $clean : null;
    }

    public function forget(string $path): void
    {
        Storage::disk('local')->delete($this->cleanPath($path));
    }

    private function cleanPath(string $path): string
    {
        return 'photos-clean/'.$path;
    }

    /** @return array{width: int, up: int, down: int} */
    private function box(float $size, string $font, string $text): array
    {
        $b = imagettfbbox($size, 0, $font, $text);
        if ($b === false) {
            throw new RuntimeException('Не вдалося виміряти підпис на фото.');
        }

        return ['width' => (int) ($b[2] - $b[0]), 'up' => (int) abs($b[7]), 'down' => (int) max(0, $b[1])];
    }
}
