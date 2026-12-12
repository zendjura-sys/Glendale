<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Відгук про тімейта після паті: «допомагав», «на зв’язку», «токсичний». Публічно — лише підсумок.
 *
 * @property int $id
 * @property int $party_post_id
 * @property int $from_user_id
 * @property int $to_user_id
 * @property list<string> $tags
 */
#[Fillable(['party_post_id', 'from_user_id', 'to_user_id', 'tags'])]
class TeammateReview extends Model
{
    public const TAGS = ['helpful' => 'Допомагав', 'connected' => 'На зв’язку', 'toxic' => 'Токсичний'];

    protected function casts(): array
    {
        return ['tags' => 'array'];
    }
}
