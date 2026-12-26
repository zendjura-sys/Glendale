<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Команда бота через «/» (як Application Command типу CHAT_INPUT у Discord).
 *
 * @property int $id
 * @property int $developer_app_id
 * @property int|null $bot_install_id null — глобальна команда
 * @property string $name
 * @property string $description
 * @property list<array<string, mixed>>|null $options
 */
#[Fillable(['developer_app_id', 'bot_install_id', 'name', 'description', 'options'])]
class BotCommand extends Model
{
    protected function casts(): array
    {
        return ['options' => 'array'];
    }

    /** @return BelongsTo<DeveloperApp, $this> */
    public function app(): BelongsTo
    {
        return $this->belongsTo(DeveloperApp::class, 'developer_app_id');
    }
}
