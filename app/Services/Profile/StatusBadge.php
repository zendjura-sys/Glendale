<?php

namespace App\Services\Profile;

use App\Models\User;
use App\Services\Quests\SeasonPass;
use App\Support\ProfileSkins;
use Throwable;

/**
 * Значок GameCon для статусу Discord і «Вітрини» Steam: рівень, сезон і бейджі — картинкою за посиланням.
 */
class StatusBadge
{
    /** Скільки людей отримують значок «засновник». */
    public const FOUNDERS = 1000;

    public function __construct(private readonly SeasonPass $season) {}

    public static function founder(User $user): bool
    {
        return $user->id <= self::FOUNDERS;
    }

    /** @return array{level: int, season: int|null, founder: bool, badges: list<string>, name: string, username: string} */
    public function data(User $user): array
    {
        $seasonLevel = null;
        try {
            $season = $this->season->find();
            $seasonLevel = $this->season->levelFor($this->season->points($user, $season->key), $this->season->costs($season))['level'];
        } catch (Throwable) {
            $seasonLevel = null;
        }
        $badges = [];
        if (self::founder($user)) {
            $badges[] = 'Засновник';
        }
        if ($user->isPlus()) {
            $badges[] = 'GameCon+';
        }

        return ['level' => ProfileSkins::level($user), 'season' => $seasonLevel, 'founder' => self::founder($user), 'badges' => $badges,
            'name' => trim($user->first_name.' '.($user->last_name ?? '')) ?: $user->username, 'username' => $user->username];
    }

    public function svg(User $user): string
    {
        $d = $this->data($user);
        $e = fn (string $s) => htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
        $line = 'Рівень '.$d['level'].($d['season'] !== null ? ' · Сезон '.$d['season'] : '');
        $badges = $d['badges'] !== [] ? implode(' · ', $d['badges']) : 'GameCon';

        return '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="96" viewBox="0 0 360 96" role="img" aria-label="'.$e($d['name'].' — '.$line).'">'
            .'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22252c"/><stop offset="1" stop-color="#131313"/></linearGradient></defs>'
            .'<rect width="360" height="96" rx="18" fill="url(#g)"/><rect x="1" y="1" width="358" height="94" rx="17" fill="none" stroke="#6b8afd" stroke-opacity=".5"/>'
            .'<circle cx="48" cy="48" r="28" fill="#6b8afd"/><text x="48" y="56" text-anchor="middle" font-family="Onest,Arial,sans-serif" font-size="22" font-weight="700" fill="#fff">'.$d['level'].'</text>'
            .'<text x="90" y="36" font-family="Onest,Arial,sans-serif" font-size="17" font-weight="700" fill="#fff">'.$e(mb_strimwidth($d['name'], 0, 26, '…')).'</text>'
            .'<text x="90" y="58" font-family="Onest,Arial,sans-serif" font-size="13" fill="#c9cfdb">'.$e($line).'</text>'
            .'<text x="90" y="78" font-family="Onest,Arial,sans-serif" font-size="12" fill="'.($d['founder'] ? '#ffcf6b' : '#8a93a6').'">'.$e($badges).'</text>'
            .'</svg>';
    }
}
