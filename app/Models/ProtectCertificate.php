<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Сертифікат GC ID Protect Certification (видав центр сертифікації GameCon).
 * developer_app_id = null — службовий сертифікат самого GameCon (підпис вебхуків).
 *
 * @property int $id
 * @property int|null $developer_app_id
 * @property int|null $user_id
 * @property string $serial шістнадцятковий номер
 * @property string $level basic|advanced|maximum
 * @property string $subject
 * @property string $fingerprint SHA-256 сертифіката (DER)
 * @property int $key_bits
 * @property string $certificate PEM
 * @property Carbon $not_before
 * @property Carbon $not_after
 * @property Carbon|null $revoked_at
 * @property string|null $revoke_reason
 * @property int|null $revoked_by
 * @property-read DeveloperApp|null $app
 */
class ProtectCertificate extends Model
{
    protected $table = 'gcid_protect_certificates';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'not_before' => 'datetime',
            'not_after' => 'datetime',
            'revoked_at' => 'datetime',
            'key_bits' => 'integer',
        ];
    }

    /** @return BelongsTo<DeveloperApp, $this> */
    public function app(): BelongsTo
    {
        return $this->belongsTo(DeveloperApp::class, 'developer_app_id');
    }

    /**
     * Чинні: не відкликані й не прострочені.
     *
     * @param  Builder<ProtectCertificate>  $query
     */
    public function scopeActive(Builder $query): void
    {
        $query->whereNull('revoked_at')->where('not_after', '>', now())->where('not_before', '<=', now());
    }

    public function status(): string
    {
        return match (true) {
            $this->revoked_at !== null => 'revoked',
            $this->not_after->isPast() => 'expired',
            default => 'good',
        };
    }
}
