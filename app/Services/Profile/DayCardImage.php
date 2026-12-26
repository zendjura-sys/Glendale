<?php

namespace App\Services\Profile;

use App\Models\User;
use App\Support\ImageMemory;
use Carbon\CarbonImmutable;
use GdImage;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * Малює картку дня 1080×1920 (JPEG, GD). Стилі: «Афіша», «Чек», «Мінімал».
 *
 * @phpstan-type Card array{date: string, games: list<array{name: string, minutes: int|null}>, minutes: int, mates: list<string>, track: array{title: string, artist: string, cover: string|null}|null, closed: bool}
 */
class DayCardImage
{
    private const W = 1080;

    private const H = 1920;

    private const MONTHS = [1 => 'січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];

    private const WEEKDAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'п’ятниця', 'субота'];

    private GdImage $img;

    private string $bold;

    private string $medium;

    /** @param  Card  $card */
    public function jpeg(User $user, array $card, string $style): string
    {
        $this->img = imagecreatetruecolor(self::W, self::H) ?: throw new RuntimeException('GD недоступний');
        imagealphablending($this->img, true);
        $this->bold = resource_path('fonts/Montserrat-Bold.ttf');
        $this->medium = resource_path('fonts/Montserrat-Medium.ttf');
        match ($style) {
            'receipt' => $this->receipt($user, $card),
            'minimal' => $this->minimal($user, $card),
            default => $this->poster($user, $card),
        };
        ob_start();
        imagejpeg($this->img, null, 90);

        return (string) ob_get_clean();
    }

    /** @param  Card  $card */
    private function poster(User $user, array $card): void
    {
        $this->backdrop($card['track']['cover'] ?? $user->avatar_path);
        $white = $this->color(255, 255, 255);
        $soft = $this->color(255, 255, 255, 0.72);
        $this->text($this->date($card['date']), 84, 170, 34, $soft, $this->medium);

        // Знизу вгору: музика, друзі, інші ігри, головна гра — порожнє місце лишається вгорі.
        $y = 1640;
        if ($card['track'] !== null) {
            $x = 84;
            $cover = $this->decode($card['track']['cover']);
            if ($cover !== null) {
                $this->square($cover, 84, $y - 120, 132);
                $x = 248;
            }
            $this->text('Музика дня', $x, $y - 84, 26, $soft, $this->medium);
            $this->text($this->clip($this->bold, 36, $card['track']['title'], 996 - $x), $x, $y - 34, 36, $white, $this->bold);
            $this->text($this->clip($this->medium, 28, $card['track']['artist'], 996 - $x), $x, $y + 8, 28, $soft, $this->medium);
            $y -= 200;
        }
        if ($card['mates'] !== []) {
            $this->text($this->clip($this->bold, 36, implode(', ', $card['mates']), 912), 84, $y, 36, $white, $this->bold);
            $this->text('Грали й друзі', 84, $y - 56, 26, $soft, $this->medium);
            $y -= 150;
        }
        foreach (array_reverse(array_slice($card['games'], 1)) as $game) {
            $time = $this->time($game['minutes']);
            $this->text($this->clip($this->medium, 38, $game['name'], 640), 84, $y, 38, $white, $this->medium);
            $this->right($time, 996, $y, 38, $soft, $this->medium);
            $y -= 68;
        }
        if ($card['games'] !== []) {
            $y -= count($card['games']) > 1 ? 32 : 0;
            $first = $card['games'][0];
            if ($first['minutes'] !== null) {
                $this->text($this->time($first['minutes']), 84, $y, 58, $white, $this->bold);
                $y -= 110;
            }
            // «Counter-Strike 2»: коротке останнє слово не лишаємо саме в рядку.
            $first['name'] = (string) preg_replace('/ (\S{1,3})$/u', "\u{00A0}$1", $first['name']);
            $size = $this->fit($first['name'], 912, 108, 60, 3);
            foreach (array_reverse($this->wrap($this->bold, $size, $first['name'], 912, 3)) as $line) {
                $this->text($line, 80, $y, $size, $white, $this->bold);
                $y -= (int) round($size * 1.32);
            }
        } elseif ($card['track'] === null) {
            $this->text('День без ігор', 80, $y, 88, $white, $this->bold);
        }
        $this->signature($user, $white, $soft, 1780);
    }

    /** @param  Card  $card */
    private function receipt(User $user, array $card): void
    {
        imagefilledrectangle($this->img, 0, 0, self::W, self::H, $this->color(28, 31, 38));
        $rows = count($card['games']) * 74 + ($card['mates'] !== [] ? 150 : 0) + ($card['track'] !== null ? 200 : 0) + ($card['games'] === [] ? 74 : 0);
        $height = 760 + $rows;
        [$x0, $x1] = [110, 970];
        $top = max(120, intdiv(self::H - $height, 2) - 20);
        $bottom = $top + $height;
        $paper = $this->color(250, 248, 243);
        $ink = $this->color(26, 26, 26);
        $dim = $this->color(26, 26, 26, 0.6);
        imagefilledrectangle($this->img, $x0, $top, $x1, $bottom, $paper);
        // Відірвані краї: зубчики зверху й знизу.
        for ($x = $x0; $x < $x1; $x += 43) {
            imagefilledpolygon($this->img, [$x, $top, $x + 21, $top - 22, $x + 43, $top], $paper);
            imagefilledpolygon($this->img, [$x, $bottom, $x + 21, $bottom + 22, $x + 43, $bottom], $paper);
        }
        [$l, $r] = [$x0 + 64, $x1 - 64];
        $y = $top + 120;
        $this->center('GameCon', $y, 60, $ink, $this->bold);
        $this->center('чек за день', $y + 54, 30, $dim, $this->medium);
        $this->center($this->date($card['date']), $y + 108, 30, $dim, $this->medium);
        $y += 160;
        $this->dashes($l, $r, $y, $dim);
        $y += 76;
        foreach ($card['games'] as $game) {
            $this->leader($game['name'], $this->time($game['minutes']) ?: 'у грі', $l, $r, $y, $ink, $dim);
            $y += 74;
        }
        if ($card['games'] === []) {
            $this->leader('Ігор', '0', $l, $r, $y, $ink, $dim);
            $y += 74;
        }
        $this->dashes($l, $r, $y - 24, $dim);
        $y += 50;
        if ($card['minutes'] > 0) {
            $this->text('РАЗОМ', $l, $y, 46, $ink, $this->bold);
            $this->right($this->time($card['minutes']), $r, $y, 46, $ink, $this->bold);
        } else {
            $this->center('Дякуємо за гру!', $y, 40, $ink, $this->bold);
        }
        $y += 90;
        if ($card['mates'] !== []) {
            $this->text('Грали й друзі', $l, $y, 28, $dim, $this->medium);
            $this->text($this->clip($this->bold, 36, implode(', ', $card['mates']), $r - $l), $l, $y + 54, 36, $ink, $this->bold);
            $y += 150;
        }
        if ($card['track'] !== null) {
            $this->text('Музика дня', $l, $y, 28, $dim, $this->medium);
            $this->text($this->clip($this->bold, 36, $card['track']['title'], $r - $l), $l, $y + 54, 36, $ink, $this->bold);
            $this->text($this->clip($this->medium, 30, $card['track']['artist'], $r - $l), $l, $y + 100, 30, $dim, $this->medium);
            $y += 200;
        }
        // Смужки, як штрихкод: ширина — з імені, тож у кожного свої.
        $bits = hash('sha256', $user->username);
        $x = $l;
        for ($i = 0; $x < $r - 12; $i = ($i + 1) % 64) {
            $width = 3 + hexdec($bits[$i]) % 9;
            imagefilledrectangle($this->img, $x, $y - 20, min($r, $x + $width), $y + 70, $ink);
            $x += $width + 4 + hexdec($bits[63 - $i]) % 7;
        }
        $this->center('gamecon.online/'.$user->username, $y + 124, 30, $ink, $this->medium);
    }

    /** @param  Card  $card */
    private function minimal(User $user, array $card): void
    {
        imagefilledrectangle($this->img, 0, 0, self::W, self::H, $this->color(241, 238, 231));
        $ink = $this->color(24, 24, 22);
        $dim = $this->color(24, 24, 22, 0.62);
        $this->text($this->date($card['date']), 84, 170, 34, $dim, $this->medium);

        $y = 560;
        if ($card['minutes'] > 0) {
            [$number, $unit] = $card['minutes'] >= 60
                ? [rtrim(rtrim(number_format($card['minutes'] / 60, 1, ',', ''), '0'), ','), 'год у грі']
                : [(string) $card['minutes'], 'хв у грі'];
            $this->text($number, 66, $y, mb_strlen($number) > 3 ? 230 : 290, $ink, $this->bold);
            $this->text($unit, 84, $y + 96, 50, $ink, $this->medium);
            $y += 260;
        } else {
            $title = $card['games'] === [] ? 'День без ігор' : 'День у грі';
            foreach ($this->wrap($this->bold, 104, $title, 912, 2) as $line) {
                $this->text($line, 78, $y - 120, 104, $ink, $this->bold);
                $y += 138;
            }
        }
        foreach ($card['games'] as $game) {
            $this->text($this->clip($this->bold, 44, $game['name'], $game['minutes'] === null ? 912 : 640), 84, $y, 44, $ink, $this->bold);
            $this->right($this->time($game['minutes']), 996, $y, 40, $dim, $this->medium);
            $y += 82;
        }
        $y += 56;
        foreach (array_filter([
            $card['mates'] === [] ? null : ['Грали й друзі', implode(', ', $card['mates']), ''],
            $card['track'] === null ? null : ['Музика дня', $card['track']['title'], $card['track']['artist']],
        ]) as [$label, $main, $sub]) {
            $this->text($label, 84, $y, 28, $dim, $this->medium);
            $this->text($this->clip($this->bold, 42, $main, 912), 84, $y + 62, 42, $ink, $this->bold);
            $this->text($this->clip($this->medium, 32, $sub, 912), 84, $y + 112, 32, $dim, $this->medium);
            $y += $sub === '' ? 150 : 200;
        }
        $this->signature($user, $ink, $dim, 1780);
    }

    private function signature(User $user, int $main, int $soft, int $y): void
    {
        $this->text('gamecon.online/'.$user->username, 84, $y, 32, $soft, $this->medium);
        $this->right('GameCon', 996, $y, 36, $main, $this->bold);
    }

    /** Розмита обкладинка чи аватар на весь кадр, темніше донизу — щоб текст читався завжди. */
    private function backdrop(?string $path): void
    {
        imagefilledrectangle($this->img, 0, 0, self::W, self::H, $this->color(21, 24, 32));
        $source = $this->decode($path);
        if ($source !== null) {
            $side = min(imagesx($source), imagesy($source));
            $crop = max(1, (int) round($side * self::W / self::H));
            // Крихітна копія, плавно розтягнута назад: лишаються самі кольори, без облич і деталей.
            $tiny = imagecreatetruecolor(5, 9) ?: throw new RuntimeException('GD недоступний');
            imagecopyresampled($tiny, $source, 0, 0, intdiv(imagesx($source) - $crop, 2), intdiv(imagesy($source) - $side, 2), 5, 9, $crop, $side);
            $mid = imagescale($tiny, 68, 120, IMG_BICUBIC) ?: $tiny;
            for ($i = 0; $i < 40; $i++) {
                imagefilter($mid, IMG_FILTER_GAUSSIAN_BLUR);
            }
            $full = imagescale($mid, self::W, self::H, IMG_BILINEAR_FIXED) ?: $mid;
            imagecopy($this->img, $full, 0, 0, 0, 0, imagesx($full), imagesy($full));
        }
        for ($y = 0; $y < self::H; $y++) {
            imageline($this->img, 0, $y, self::W, $y, $this->color(8, 9, 12, 0.22 + 0.5 * min(1, $y / 1300)));
        }
    }

    private function decode(?string $path): ?GdImage
    {
        return $path !== null && Storage::disk('public')->exists($path) ? (ImageMemory::decode((string) Storage::disk('public')->get($path)) ?: null) : null;
    }

    private function square(GdImage $source, int $x, int $y, int $size): void
    {
        $side = min(imagesx($source), imagesy($source));
        imagecopyresampled($this->img, $source, $x, $y, intdiv(imagesx($source) - $side, 2), intdiv(imagesy($source) - $side, 2), $size, $size, $side, $side);
    }

    /** Рядок чека: назва . . . . час. */
    private function leader(string $name, string $value, int $l, int $r, int $y, int $ink, int $dim): void
    {
        $name = $this->clip($this->medium, 38, $name, $r - $l - $this->width($this->bold, 38, $value) - 70);
        $this->text($name, $l, $y, 38, $ink, $this->medium);
        $this->right($value, $r, $y, 38, $ink, $this->bold);
        $end = $r - $this->width($this->bold, 38, $value) - 16;
        for ($x = $l + $this->width($this->medium, 38, $name) + 18; $x < $end; $x += 16) {
            imagefilledrectangle($this->img, $x, $y - 4, $x + 3, $y - 1, $dim);
        }
    }

    private function dashes(int $l, int $r, int $y, int $color): void
    {
        for ($x = $l; $x < $r; $x += 26) {
            imagefilledrectangle($this->img, $x, $y, min($r, $x + 14), $y + 3, $color);
        }
    }

    private function date(string $day): string
    {
        $d = CarbonImmutable::parse($day);

        return $d->day.' '.self::MONTHS[$d->month].', '.self::WEEKDAYS[$d->dayOfWeek];
    }

    private function time(?int $minutes): string
    {
        return match (true) {
            $minutes === null => '',
            $minutes < 60 => $minutes.' хв',
            $minutes % 60 === 0 => intdiv($minutes, 60).' год',
            default => intdiv($minutes, 60).' год '.($minutes % 60).' хв',
        };
    }

    private function text(string $text, int $x, int $y, int $size, int $color, string $font): void
    {
        if ($text !== '') {
            imagettftext($this->img, $size * 0.8, 0, $x, $y, $color, $font, $text);
        }
    }

    private function right(string $text, int $x, int $y, int $size, int $color, string $font): void
    {
        $this->text($text, $x - $this->width($font, $size, $text), $y, $size, $color, $font);
    }

    private function center(string $text, int $y, int $size, int $color, string $font): void
    {
        $this->text($text, intdiv(self::W - $this->width($font, $size, $text), 2), $y, $size, $color, $font);
    }

    private function width(string $font, int $size, string $text): int
    {
        $box = $text === '' ? false : imagettfbbox($size * 0.8, 0, $font, $text);

        return $box === false ? 0 : $box[2] - $box[0];
    }

    private function clip(string $font, int $size, string $text, int $width): string
    {
        if ($this->width($font, $size, $text) <= $width) {
            return $text;
        }
        while (mb_strlen($text) > 1 && $this->width($font, $size, $text.'…') > $width) {
            $text = mb_substr($text, 0, -1);
        }

        return rtrim($text).'…';
    }

    private function fit(string $text, int $width, int $max, int $min, int $lines): int
    {
        for ($size = $max; $size > $min; $size -= 6) {
            $rows = $this->lines($this->bold, $size, $text, $width);
            if (count($rows) <= $lines && max(array_map(fn (string $row) => $this->width($this->bold, $size, $row), $rows)) <= $width) {
                return $size;
            }
        }

        return $min;
    }

    /** @return non-empty-list<string> */
    private function lines(string $font, int $size, string $text, int $width): array
    {
        $lines = [''];
        foreach (explode(' ', trim($text)) as $word) {
            $last = array_key_last($lines);
            $try = trim($lines[$last].' '.$word);
            if ($lines[$last] === '' || $this->width($font, $size, $try) <= $width) {
                $lines[$last] = $try;
            } else {
                $lines[] = $word;
            }
        }

        return $lines;
    }

    /** @return list<string> */
    private function wrap(string $font, int $size, string $text, int $width, int $max): array
    {
        return array_map(fn (string $line) => $this->clip($font, $size, $line, $width), array_slice($this->lines($font, $size, $text, $width), 0, $max));
    }

    private function color(int $r, int $g, int $b, float $opacity = 1.0): int
    {
        return (int) imagecolorallocatealpha($this->img, max(0, min(255, $r)), max(0, min(255, $g)), max(0, min(255, $b)), max(0, min(127, (int) round(127 * (1 - $opacity)))));
    }
}
