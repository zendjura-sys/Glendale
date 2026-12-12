<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * ID гравця в грі чи на платформі (Genshin UID, PUBG Mobile, Discord, Xbox…) — на профілі з копіюванням.
 *
 * @property int $id
 * @property int $user_id
 * @property string $platform
 * @property string $value
 * @property string $value_key Нормалізоване значення для пошуку друзів
 * @property string|null $note
 * @property-read User $user
 */
#[Fillable(['user_id', 'platform', 'value', 'value_key', 'note'])]
class GameAccount extends Model
{
    /** Платформа → [назва, підказка, мобільна гра?]. */
    public const PLATFORMS = [
        'genshin' => ['Genshin Impact', 'UID', true],
        'hsr' => ['Honkai: Star Rail', 'UID', true],
        'pubgm' => ['PUBG Mobile', 'ID гравця', true],
        'brawl' => ['Brawl Stars', 'Тег гравця', true],
        'clash' => ['Clash Royale', 'Тег гравця', true],
        'codm' => ['Call of Duty: Mobile', 'UID', true],
        'mlbb' => ['Mobile Legends', 'ID (сервер)', true],
        'standoff' => ['Standoff 2', 'ID', true],
        'freefire' => ['Free Fire', 'ID', true],
        'roblox' => ['Roblox', 'Нікнейм', false],
        'minecraft' => ['Minecraft', 'Нікнейм', false],
        'discord' => ['Discord', 'Нікнейм', false],
        'xbox' => ['Xbox', 'Gamertag', false],
        'psn' => ['PlayStation', 'PSN ID', false],
        'epic' => ['Epic Games', 'Нікнейм', false],
        'riot' => ['Riot ID', 'Нік#тег', false],
        'battlenet' => ['Battle.net', 'BattleTag', false],
        'nintendo' => ['Nintendo Switch', 'Код друга', false],
    ];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public static function key(string $value): string
    {
        return mb_strtolower(trim((string) preg_replace('/\s+/u', '', $value)));
    }
}
