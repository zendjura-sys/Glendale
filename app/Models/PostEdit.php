<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Версія запису до правки.
 *
 * @property int $id
 * @property int $post_id
 * @property string|null $body
 * @property Carbon|null $written_at Коли цей текст з’явився
 */
#[Fillable(['post_id', 'body', 'written_at'])]
class PostEdit extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['written_at' => 'datetime'];
    }
}
