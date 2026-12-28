<?php

namespace App\Services\Party;

use App\Models\PartyPost;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Картка-запрошення: «Кличу в CS2 о 21:00» картинкою 1200×630 для Telegram чи Viber.
 * Посилання на паті йде поруч (у тексті поширення й у прев’ю сторінки).
 */
class InviteCard
{
    public function headline(PartyPost $party): string
    {
        $game = $party->game->name ?? $party->title;
        $time = $party->starts_at && $party->starts_at->isFuture()
            ? ($party->starts_at->isToday() ? ' о '.$party->starts_at->timezone('Europe/Kyiv')->format('H:i') : ' '.$party->starts_at->timezone('Europe/Kyiv')->format('d.m о H:i'))
            : ' зараз';

        return 'Кличу в '.$game.$time;
    }

    public function png(PartyPost $party): string
    {
        $party->loadMissing(['user', 'game', 'members']);
        $w = 1200;
        $h = 630;
        $img = imagecreatetruecolor($w, $h) ?: throw new RuntimeException('GD недоступний');
        imagefill($img, 0, 0, (int) imagecolorallocate($img, 19, 19, 19));
        // М’яке індиго-світіння в куті.
        for ($r = 520; $r > 0; $r -= 8) {
            $alpha = max(0, min(127, 127 - intdiv((520 - $r) * 34, 520)));
            imagefilledellipse($img, 1020, 80, $r * 2, $r * 2, (int) imagecolorallocatealpha($img, 107, 138, 253, $alpha));
        }
        $white = (int) imagecolorallocate($img, 255, 255, 255);
        $muted = (int) imagecolorallocate($img, 170, 176, 190);
        $accent = (int) imagecolorallocate($img, 107, 138, 253);
        $bold = resource_path('fonts/Montserrat-Bold.ttf');
        $medium = resource_path('fonts/Montserrat-Medium.ttf');

        imagettftext($img, 26, 0, 72, 104, $accent, $bold, 'GameCon · паті');
        $y = 220;
        foreach (array_slice(explode("\n", wordwrap($this->headline($party), 22, "\n", true)), 0, 3) as $line) {
            imagettftext($img, 64, 0, 72, $y, $white, $bold, $line);
            $y += 86;
        }
        $free = max(0, $party->slots - $party->members->count() - 1);
        $meta = Str::limit($party->title, 48).' · '.($free > 0 ? 'вільно місць: '.$free : 'склад зібрано');
        imagettftext($img, 28, 0, 72, $y + 20, $muted, $medium, $meta);
        imagettftext($img, 28, 0, 72, 572, $white, $medium, 'Від '.Str::limit($party->user->name, 30));
        imagettftext($img, 24, 0, 760, 572, $accent, $bold, 'gamecon.online');

        ob_start();
        imagepng($img);

        return (string) ob_get_clean();
    }
}
