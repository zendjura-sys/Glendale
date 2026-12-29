<?php

namespace App\Models;

use App\Services\Bots\BotPermissions;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Бот, встановлений у групу (сім’я, клан чи гільдія, спільнота) або в особисті повідомлення людини.
 *
 * @property int $id
 * @property int $developer_app_id
 * @property string $target_type family | clan | community | user
 * @property int $target_id
 * @property int|null $installed_by
 * @property int $permissions бітова маска прав (як у Discord)
 * @property Carbon $created_at
 * @property-read DeveloperApp $app
 */
#[Fillable(['developer_app_id', 'target_type', 'target_id', 'installed_by', 'permissions'])]
class BotInstall extends Model
{
    public const TARGETS = ['family', 'clan', 'community', 'user'];

    protected function casts(): array
    {
        return ['permissions' => 'integer'];
    }

    /** @return BelongsTo<DeveloperApp, $this> */
    public function app(): BelongsTo
    {
        return $this->belongsTo(DeveloperApp::class, 'developer_app_id');
    }

    /** @return HasMany<BotCommand, $this> */
    public function commands(): HasMany
    {
        return $this->hasMany(BotCommand::class);
    }

    public function can(int $permission): bool
    {
        return BotPermissions::has($this->permissions, $permission);
    }
}
