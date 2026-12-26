<?php

namespace App\Services\Media;

use App\Models\Game;
use App\Services\Ai\AiClient;
use App\Services\Ai\AiException;
use App\Support\ImageMemory;
use GdImage;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * ШІ-обкладинки: обкладинка ефіру, допису чи «Моменту» в стилі гри — арт гри (або кадр кліпу) на тлі,
 * колір-акцент, узятий з арту, великий заголовок і короткий підпис, який пише ШІ (без ключа — назва гри).
 * Малюється через GD (1280×720) і лягає на диск public у covers/.
 */
class CoverMaker
{
    public const WIDTH = 1280;

    public const HEIGHT = 720;

    public function __construct(private readonly AiClient $ai) {}

    /** Короткий підпис до обкладинки (до 40 символів) в настрої гри. */
    public function caption(string $title, ?Game $game, ?string $hint = null): string
    {
        $fallback = $game->name ?? 'GameCon';
        if (! $this->ai->configured()) {
            return $fallback;
        }
        try {
            $text = $this->ai->complete(
                'Ти пишеш підписи для обкладинок ігрових стрімів і кліпів. Дай один підпис до 40 символів — '
                .'енергійний, у стилі й лексиці гри, без лапок, хештегів і емодзі. Лише сам підпис.',
                [['role' => 'user', 'content' => 'Гра: '.($game->name ?? 'невідома').'. Назва: '.$title.($hint ? '. Підказка: '.$hint : '')]],
                60,
                task: 'covers',
            );
        } catch (AiException) {
            return $fallback;
        }
        $text = trim(preg_replace('/\s+/u', ' ', trim($text, " \t\n\r\"«»'")) ?? '');

        return $text !== '' ? Str::limit($text, 40, '') : $fallback;
    }

    /**
     * Намалювати обкладинку й покласти на диск. Повертає шлях на диску public.
     *
     * @param  string|null  $background  локальний шлях на диску public або адреса картинки
     */
    public function make(string $folder, string $title, string $caption, ?Game $game, string|GdImage|null $background = null): string
    {
        $png = $this->render($title, $caption, $game?->name, ($background instanceof GdImage ? $background : $this->image($background)) ?? $this->image($game?->cover));
        $path = 'covers/'.trim($folder, '/').'/'.Str::lower(Str::random(12)).'.png';
        Storage::disk('public')->put($path, $png);

        return $path;
    }

    public function render(string $title, string $caption, ?string $gameName, ?GdImage $art): string
    {
        $w = self::WIDTH;
        $h = self::HEIGHT;
        $img = imagecreatetruecolor($w, $h) ?: throw new RuntimeException('GD недоступний');
        imagealphablending($img, true);
        $accent = [107, 138, 253];
        if ($art !== null) {
            // Арт — «cover»: заповнює кадр без спотворення.
            $sw = imagesx($art);
            $sh = imagesy($art);
            $scale = max($w / $sw, $h / $sh);
            $cw = (int) round($w / $scale);
            $ch = (int) round($h / $scale);
            imagecopyresampled($img, $art, 0, 0, intdiv($sw - $cw, 2), intdiv($sh - $ch, 2), $w, $h, $cw, $ch);
            $accent = $this->accent($art);
        } else {
            for ($y = 0; $y < $h; $y++) {
                $c = $this->rgb($img, $this->clamp(19 + 16 * $y / $h), $this->clamp(21 + 18 * $y / $h), $this->clamp(28 + 30 * $y / $h));
                imageline($img, 0, $y, $w, $y, $c);
            }
        }
        // Затемнення знизу — щоб текст читався на будь-якому арті.
        for ($y = (int) ($h * 0.3); $y < $h; $y++) {
            $t = ($y - $h * 0.3) / ($h * 0.7);
            imageline($img, 0, $y, $w, $y, $this->rgb($img, 10, 11, 14, min(0.92, 0.15 + $t * 0.85)));
        }
        imagefilledrectangle($img, 0, 0, $w, 96, $this->rgb($img, 10, 11, 14, 0.35));

        $bold = resource_path('fonts/Montserrat-Bold.ttf');
        $white = $this->rgb($img, 248, 249, 252);
        [$r, $g, $b] = $accent;
        $accentColor = $this->rgb($img, $r, $g, $b);

        // Гра — угорі ліворуч, знак GameCon — праворуч.
        if ($gameName) {
            imagettftext($img, 24, 0, 64, 62, $white, $bold, Str::limit(mb_strtoupper($gameName), 40));
        }
        $box = imagettfbbox(22, 0, $bold, 'GameCon') ?: [0, 0, 0, 0, 0, 0, 0, 0];
        imagettftext($img, 22, 0, $w - 64 - ($box[2] - $box[0]), 60, $white, $bold, 'GameCon');

        // Підпис — плашка кольору гри над заголовком.
        $lines = $this->wrap($bold, 64, $title, $w - 128, 2);
        $y = $h - 72 - (count($lines) - 1) * 80;
        $capBox = imagettfbbox(24, 0, $bold, mb_strtoupper($caption)) ?: [0, 0, 0, 0, 0, 0, 0, 0];
        $capW = $capBox[2] - $capBox[0];
        imagefilledrectangle($img, 64, $y - 132, 64 + $capW + 36, $y - 84, $accentColor);
        $dark = ($r * 299 + $g * 587 + $b * 114) / 1000 > 150;
        imagettftext($img, 24, 0, 82, $y - 96, $dark ? $this->rgb($img, 12, 12, 16) : $white, $bold, mb_strtoupper($caption));
        foreach ($lines as $line) {
            imagettftext($img, 64, 0, 64, $y, $white, $bold, $line);
            $y += 80;
        }
        imagefilledrectangle($img, 0, $h - 10, $w, $h, $accentColor);

        ob_start();
        imagepng($img, null, 6);

        return (string) ob_get_clean();
    }

    /** Картинка з диска public, зі сховища за /storage/… чи з інтернету (до 8 МБ). */
    private function image(?string $source): ?GdImage
    {
        if ($source === null || $source === '') {
            return null;
        }
        $disk = Storage::disk('public');
        // Свій файл (/storage/… чи повна адреса цього сайту) читаємо з диска, без запиту по мережі.
        $own = rtrim((string) config('app.url'), '/').'/storage/';
        if (str_starts_with($source, '/storage/') || str_starts_with($source, $own)) {
            $source = Str::after($source, '/storage/');
        }
        if (! Str::startsWith($source, ['http://', 'https://'])) {
            return $disk->exists($source) ? (ImageMemory::decode($disk->get($source)) ?: null) : null;
        }
        try {
            $response = Http::timeout(8)->get($source);
        } catch (ConnectionException) {
            return null;
        }
        $body = $response->successful() ? $response->body() : '';

        return $body !== '' && strlen($body) < 8 * 1024 * 1024 ? (ImageMemory::decode($body) ?: null) : null;
    }

    /**
     * Колір гри: найнасиченіший із середніх кольорів сітки 6×4 по арту.
     *
     * @return array{int<0, 255>, int<0, 255>, int<0, 255>}
     */
    private function accent(GdImage $art): array
    {
        $small = imagecreatetruecolor(6, 4) ?: throw new RuntimeException('GD недоступний');
        imagecopyresampled($small, $art, 0, 0, 0, 0, 6, 4, imagesx($art), imagesy($art));
        $best = [107, 138, 253];
        $bestScore = -1.0;
        for ($x = 0; $x < 6; $x++) {
            for ($y = 0; $y < 4; $y++) {
                $c = imagecolorat($small, $x, $y);
                $r = ($c >> 16) & 0xFF;
                $g = ($c >> 8) & 0xFF;
                $b = $c & 0xFF;
                $max = max($r, $g, $b);
                $min = min($r, $g, $b);
                $score = ($max - $min) * ($max / 255);
                if ($score > $bestScore && $max > 60) {
                    $bestScore = $score;
                    $best = [$r, $g, $b];
                }
            }
        }
        // Темний колір — піднімаємо яскравість, щоб плашка не губилась.
        $max = max(1, max($best));
        $k = $max < 170 ? 170 / $max : 1;

        return [$this->clamp($best[0] * $k), $this->clamp($best[1] * $k), $this->clamp($best[2] * $k)];
    }

    /** @return int<0, 255> */
    private function clamp(float $value): int
    {
        return max(0, min(255, (int) round($value)));
    }

    /**
     * @param  int<0, 255>  $r
     * @param  int<0, 255>  $g
     * @param  int<0, 255>  $b
     */
    private function rgb(GdImage $img, int $r, int $g, int $b, float $opacity = 1.0): int
    {
        return (int) imagecolorallocatealpha($img, $r, $g, $b, max(0, min(127, (int) round(127 * (1 - $opacity)))));
    }

    /** @return list<string> */
    private function wrap(string $font, int $size, string $text, int $width, int $maxLines): array
    {
        $measure = function (string $s) use ($font, $size): int {
            $box = imagettfbbox($size, 0, $font, $s) ?: [0, 0, 0, 0, 0, 0, 0, 0];

            return $box[2] - $box[0];
        };
        $lines = [];
        $current = '';
        foreach (preg_split('/\s+/u', trim($text)) ?: [] as $word) {
            $try = $current === '' ? $word : $current.' '.$word;
            if ($measure($try) <= $width || $current === '') {
                $current = $try;

                continue;
            }
            $lines[] = $current;
            $current = $word;
            if (count($lines) === $maxLines) {
                break;
            }
        }
        if ($current !== '' && count($lines) < $maxLines) {
            $lines[] = $current;
        } elseif (count($lines) === $maxLines) {
            $lines[$maxLines - 1] = rtrim(Str::limit($lines[$maxLines - 1], max(1, mb_strlen($lines[$maxLines - 1]) - 2), '')).'…';
        }

        return array_values($lines);
    }
}
