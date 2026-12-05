<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Таймкод у записі ефіру: секунда й підпис від ведучого або глядача.
 *
 * @property int $id
 * @property int $broadcast_recording_id
 * @property int $user_id
 * @property int $at
 * @property string $label
 * @property bool $auto ШІ-таймкод (після ефіру), а не людська мітка
 */
#[Fillable(['broadcast_recording_id', 'user_id', 'at', 'label', 'auto'])]
class BroadcastRecordingMark extends Model
{
    protected function casts(): array
    {
        return ['auto' => 'boolean'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<BroadcastRecording, $this> */
    public function recording(): BelongsTo
    {
        return $this->belongsTo(BroadcastRecording::class, 'broadcast_recording_id');
    }
}
