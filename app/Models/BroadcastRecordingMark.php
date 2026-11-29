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
 */
#[Fillable(['broadcast_recording_id', 'user_id', 'at', 'label'])]
class BroadcastRecordingMark extends Model
{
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
