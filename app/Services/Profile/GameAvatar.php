<?php

namespace App\Services\Profile;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\User;
use App\Services\Ai\AiClient;
use App\Services\Moderation\ContentFilter;
use App\Services\Moderation\NsfwCheck;
use App\Support\ImageMemory;
use GdImage;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Throwable;

/**
 * Аватар у стилі гри: фото стилізується (піксель-арт, неон, нуар, фентезі, аніме), а за самим описом
 * ШІ підбирає палітру й символ. Фото проходить перевірку на відвертий вміст, опис — фільтр слів.
 * Лідер клану може зробити набір для всіх учасників — кожен сам вирішує, чи ставити.
 */
class GameAvatar
{
    /** Стиль → дві кольорові точки дуотону (темна, світла). */
    public const STYLES = [
        'pixel' => ['#1b1f3a', '#7cf2c8'],
        'neon' => ['#12002a', '#ff3df2'],
        'noir' => ['#0b0b0b', '#e8e8e8'],
        'fantasy' => ['#2a1406', '#ffcf6b'],
        'anime' => ['#1a2a6c', '#ffd1e8'],
    ];

    public const SIZE = 512;

    public function __construct(
        private readonly NsfwCheck $nsfw,
        private readonly ContentFilter $filter,
        private readonly AiClient $ai,
    ) {}

    /** Створити аватар і повернути шлях на диску public (ще не встановлений). */
    public function make(User $user, string $style, ?string $photoPath, ?string $description): string
    {
        $style = array_key_exists($style, self::STYLES) ? $style : 'pixel';
        $description = trim((string) $description);
        if ($description !== '' && $this->filter->hasProfanity($description)) {
            throw ValidationException::withMessages(['description' => 'Опис не пройшов модерацію.']);
        }
        if ($photoPath !== null) {
            $score = $this->nsfw->score($photoPath);
            if ($score !== null && $score >= NsfwCheck::BLUR) {
                Storage::disk('public')->delete($photoPath);
                throw ValidationException::withMessages(['photo' => 'Фото не пройшло модерацію.']);
            }
        }
        [$dark, $light] = self::STYLES[$style];
        if ($photoPath === null && $description !== '') {
            [$dark, $light] = $this->paletteFor($description, $dark, $light);
        }
        $source = $photoPath !== null ? $this->load(Storage::disk('public')->path($photoPath)) : null;
        $img = $source !== null ? $this->stylize($source, $style, $dark, $light) : $this->emblem($user, $description, $dark, $light);
        if ($photoPath !== null) {
            Storage::disk('public')->delete($photoPath);
        }
        $path = 'avatars/game/'.$user->id.'-'.Str::random(10).'.png';
        ob_start();
        imagepng($img, null, 6);
        Storage::disk('public')->put($path, (string) ob_get_clean());

        return $path;
    }

    /** Поставити згенерований аватар (лише власний файл людини). */
    public function apply(User $user, string $path): void
    {
        abort_unless(str_starts_with($path, 'avatars/game/'.$user->id.'-') && Storage::disk('public')->exists($path), 422);
        $user->avatar_path = $path;
        $user->save();
        $user->mergePref(['game_avatar_offer' => null]);
    }

    /**
     * Набір для клану: кожен активний учасник з аватаром отримує пропозицію в тому ж стилі.
     *
     * @return int скільки аватарів зроблено
     */
    public function clanSet(Clan $clan, User $leader, string $style): int
    {
        abort_unless($clan->owner_id === $leader->id, 403);
        $made = 0;
        foreach (ClanMember::query()->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)->with('user')->limit(60)->get() as $m) {
            $u = $m->user;
            if ($u === null || $u->avatar_path === null || ! Storage::disk('public')->exists($u->avatar_path)) {
                continue;
            }
            $copy = 'avatars/game/tmp-'.Str::random(12).'.'.pathinfo($u->avatar_path, PATHINFO_EXTENSION);
            Storage::disk('public')->copy($u->avatar_path, $copy);
            try {
                $path = $this->make($u, $style, $copy, null);
                $u->mergePref(['game_avatar_offer' => ['path' => $path, 'clan' => $clan->name, 'style' => $style]]);
                $made++;
            } catch (Throwable $e) {
                Log::info('clan game avatar skipped', ['user' => $u->id, 'error' => $e->getMessage()]);
            }
        }

        return $made;
    }

    /** @return array{0: string, 1: string} */
    private function paletteFor(string $description, string $dark, string $light): array
    {
        if (! $this->ai->configured()) {
            return [$dark, $light];
        }
        try {
            $raw = $this->ai->complete('Підбери два кольори для ігрового аватара за описом. Відповідь — лише два HEX через пробіл: темний і світлий.',
                [['role' => 'user', 'content' => mb_substr($description, 0, 300)]], 20, [], 'avatar');
            preg_match_all('/#[0-9a-f]{6}/i', $raw, $m);

            return count($m[0]) >= 2 ? [$m[0][0], $m[0][1]] : [$dark, $light];
        } catch (Throwable) {
            return [$dark, $light];
        }
    }

    private function load(string $file): GdImage
    {
        $data = @file_get_contents($file);
        $img = ImageMemory::decode($data === false ? null : $data);
        if (! $img instanceof GdImage) {
            throw ValidationException::withMessages(['photo' => 'Не вдалося прочитати фото.']);
        }
        // Квадрат по центру.
        $w = imagesx($img);
        $h = imagesy($img);
        $side = min($w, $h);
        $out = imagecreatetruecolor(self::SIZE, self::SIZE) ?: throw new RuntimeException('GD недоступний');
        imagecopyresampled($out, $img, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), self::SIZE, self::SIZE, $side, $side);

        return $out;
    }

    private function stylize(GdImage $img, string $style, string $dark, string $light): GdImage
    {
        imagefilter($img, IMG_FILTER_GRAYSCALE);
        imagefilter($img, IMG_FILTER_CONTRAST, $style === 'noir' ? -40 : -20);
        if ($style === 'pixel') {
            imagefilter($img, IMG_FILTER_PIXELATE, 16, true);
        }
        if ($style === 'anime') {
            imagefilter($img, IMG_FILTER_SMOOTH, 6);
        }
        [$dr, $dg, $db] = self::rgb($dark);
        [$lr, $lg, $lb] = self::rgb($light);
        $levels = $style === 'pixel' ? 5 : ($style === 'neon' ? 4 : 8);
        for ($y = 0; $y < self::SIZE; $y++) {
            for ($x = 0; $x < self::SIZE; $x++) {
                $t = (imagecolorat($img, $x, $y) & 0xFF) / 255;
                $t = round($t * ($levels - 1)) / ($levels - 1);
                imagesetpixel($img, $x, $y, (int) imagecolorallocate($img, self::channel($dr + ($lr - $dr) * $t), self::channel($dg + ($lg - $dg) * $t), self::channel($db + ($lb - $db) * $t)));
            }
        }
        if ($style === 'neon' || $style === 'fantasy') {
            imagefilter($img, IMG_FILTER_EDGEDETECT);
            imagefilter($img, IMG_FILTER_COLORIZE, (int) ($lr / 3), (int) ($lg / 3), (int) ($lb / 3));
        }

        return $img;
    }

    /** Без фото: емблема з ініціалами на градієнті стилю. */
    private function emblem(User $user, string $description, string $dark, string $light): GdImage
    {
        $img = imagecreatetruecolor(self::SIZE, self::SIZE) ?: throw new RuntimeException('GD недоступний');
        [$dr, $dg, $db] = self::rgb($dark);
        [$lr, $lg, $lb] = self::rgb($light);
        for ($y = 0; $y < self::SIZE; $y++) {
            $t = $y / self::SIZE;
            imageline($img, 0, $y, self::SIZE, $y, (int) imagecolorallocate($img, self::channel($dr + ($lr - $dr) * $t * 0.6), self::channel($dg + ($lg - $dg) * $t * 0.6), self::channel($db + ($lb - $db) * $t * 0.6)));
        }
        $ring = (int) imagecolorallocate($img, self::channel($lr), self::channel($lg), self::channel($lb));
        imagesetthickness($img, 14);
        imagearc($img, 256, 256, 400, 400, 0, 360, $ring);
        $font = resource_path('fonts/Montserrat-Bold.ttf');
        $initials = mb_strtoupper(mb_substr($user->first_name ?: $user->username, 0, 1).mb_substr((string) ($user->last_name ?? ''), 0, 1));
        if (is_file($font)) {
            imagettftext($img, 150, 0, 256 - 75 * mb_strlen($initials), 320, $ring, $font, $initials);
        } else {
            imagestring($img, 5, 240, 248, $initials, $ring);
        }

        return $img;
    }

    /** @return array{0: int, 1: int, 2: int} */
    private static function rgb(string $hex): array
    {
        $hex = ltrim($hex, '#');

        return [(int) hexdec(substr($hex, 0, 2)), (int) hexdec(substr($hex, 2, 2)), (int) hexdec(substr($hex, 4, 2))];
    }

    /**
     * Канал кольору GD: 0–255.
     *
     * @return int<0, 255>
     */
    private static function channel(float|int $v): int
    {
        return max(0, min(255, (int) round($v)));
    }
}
