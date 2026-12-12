<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Косметика в інвентарі людини (рамка, колір ніку, значок, ефект шапки, набір стікерів).
 *
 * @property int $id
 * @property int $user_id
 * @property string $type
 * @property string $value
 * @property string|null $source Звідки: season:Y-m
 * @property Carbon|null $expires_at Тимчасовий бейдж події: після цього не вдягається
 */
#[Fillable(['user_id', 'type', 'value', 'source', 'expires_at'])]
class UserCosmetic extends Model
{
    public const UPDATED_AT = null;

    protected function casts(): array
    {
        return ['expires_at' => 'datetime'];
    }

    public function expired(): bool
    {
        return $this->expires_at !== null && $this->expires_at->isPast();
    }
}
