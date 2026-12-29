<?php

namespace App\Models;

use App\Services\Families\FamilyTasks;
use App\Services\Leadership\Deputies;
use App\Services\Leadership\Groups;
use App\Services\Profile\PlayerPaths;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $family_id
 * @property int $user_id
 * @property string $rp_nickname
 * @property string $static_id
 * @property int $rank
 * @property int|null $mentor_id
 * @property Carbon|null $graduated_at
 * @property Carbon|null $probation_until
 * @property Carbon|null $probation_noticed_at
 * @property list<array<string, mixed>>|null $report_templates
 * @property string|null $duties
 * @property int $balance
 * @property string $status
 * @property string|null $application_note
 * @property array<string, string>|null $answers
 * @property list<string>|null $onboarding_done
 * @property Carbon|null $onboarded_at
 * @property Carbon|null $joined_at
 * @property Carbon|null $left_at
 * @property string|null $decline_reason
 * @property Carbon|null $declined_at
 * @property Carbon|null $retry_at
 * @property Carbon|null $rank_since Відколи в нинішньому ранзі
 * @property Carbon|null $promotion_later_until Лідер відклав підвищення
 * @property Carbon|null $promotion_noticed_at
 * @property Carbon $created_at
 * @property-read Family $family
 * @property-read User $user
 */
#[Fillable(['family_id', 'user_id', 'rp_nickname', 'static_id', 'rank', 'duties', 'status', 'application_note', 'joined_at', 'left_at', 'answers', 'onboarding_done', 'onboarded_at', 'mentor_id', 'graduated_at', 'report_templates', 'probation_until', 'probation_noticed_at', 'decline_reason', 'declined_at', 'retry_at', 'rank_since', 'promotion_later_until', 'promotion_noticed_at'])]
class FamilyMember extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_ACTIVE = 'active';

    public const STATUS_LEFT = 'left';

    public const STATUS_KICKED = 'kicked';

    public const STATUS_DECLINED = 'declined';

    /** Ім’я_Прізвище латиницею, як на GTA RP серверах. */
    public const NICKNAME_PATTERN = '/^[A-Z][a-z]+_[A-Z][a-z]+$/';

    /**
     * Лічильник учасників сім’ї завжди збігається з активними членствами, хоч би як змінилось
     * членство (сервіс, адмінка, імпорт чи сид) — інакше картки й обкладинка показують «1 з 4».
     */
    protected static function booted(): void
    {
        // Пішов зі складу — доручення лідера закінчується: повернувшись, старих прав не матиме.
        static::updated(function (FamilyMember $member): void {
            if ($member->wasChanged('status') && $member->status !== self::STATUS_ACTIVE) {
                app(Deputies::class)->drop(Groups::FAMILY, $member->family_id, $member->user_id);
                FamilyTasks::release($member);
            }
        });
        static::deleted(fn (FamilyMember $member) => app(Deputies::class)->drop(Groups::FAMILY, $member->family_id, $member->user_id));
        // Новий ранг — новий відлік до наступного (FamilyPromotions), хто б і де його не змінив.
        static::updating(function (FamilyMember $member): void {
            if ($member->isDirty('rank')) {
                $member->fill(['rank_since' => now(), 'promotion_later_until' => null, 'promotion_noticed_at' => null]);
            }
        });
        $recount = function (FamilyMember $member): void {
            if ($member->wasRecentlyCreated || $member->wasChanged('status') || ! $member->exists) {
                Family::query()->whereKey($member->family_id)->update([
                    'members_count' => self::query()->where('family_id', $member->family_id)
                        ->where('status', self::STATUS_ACTIVE)->count(),
                ]);
            }
        };
        static::saved($recount);
        // Період у «Шляху гравця»: повернення в ту саму сім’ю не стирає попередній.
        static::saved(fn (FamilyMember $member) => PlayerPaths::sync($member));
        static::deleted(fn (FamilyMember $member) => PlayerPaths::sync($member));
        static::deleted($recount);
    }

    protected function casts(): array
    {
        return [
            'rank' => 'integer',
            'balance' => 'integer',
            'joined_at' => 'datetime',
            'left_at' => 'datetime',
            'answers' => 'array',
            'onboarding_done' => 'array',
            'onboarded_at' => 'datetime',
            'mentor_id' => 'integer',
            'graduated_at' => 'datetime',
            'probation_until' => 'datetime',
            'probation_noticed_at' => 'datetime',
            'report_templates' => 'array',
            'declined_at' => 'datetime',
            'retry_at' => 'datetime',
            'rank_since' => 'datetime',
            'promotion_later_until' => 'datetime',
            'promotion_noticed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Family, $this>
     */
    public function family(): BelongsTo
    {
        return $this->belongsTo(Family::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return HasMany<FamilyPunishment, $this>
     */
    public function punishments(): HasMany
    {
        return $this->hasMany(FamilyPunishment::class, 'member_id');
    }

    /** Відколи людина в нинішньому ранзі: після повторного вступу — від вступу. */
    public function rankSince(): ?CarbonInterface
    {
        $since = $this->rank_since;

        return $since === null || ($this->joined_at !== null && $this->joined_at->gt($since)) ? $this->joined_at : $since;
    }

    public function isActive(): bool
    {
        return $this->status === self::STATUS_ACTIVE;
    }

    public function isLeader(): bool
    {
        return $this->rank >= Family::LEADER_RANK;
    }

    /**
     * «Marco_Scaletta [12345]» — так учасника показують скрізь у сім’ї.
     */
    public function displayName(): string
    {
        return "{$this->rp_nickname} [{$this->static_id}]";
    }

    /**
     * RP-досьє персонажа для картки гравця й меню: сім'я, нік, ранг, баланс, догани, сервер.
     * Сім'я (з сервером) має бути завантажена заздалегідь.
     *
     * @return array<string, mixed>
     */
    public function dossier(): array
    {
        $family = $this->family;

        return [
            'name' => $family->name,
            'tag' => $family->tag,
            'href' => '/f/'.$family->slug,
            'nickname' => $this->displayName(),
            'rank' => $this->rank,
            'rank_title' => $family->rankTitle($this->rank),
            'balance' => $this->balance,
            'warns' => FamilyPunishment::query()->active()->where('member_id', $this->id)->where('type', FamilyPunishment::TYPE_WARN)->count(),
            'warn_limit' => (int) $family->setting('discipline.warn_limit', 3),
            'server' => $family->server?->name,
        ];
    }

    /**
     * Чи може учасник керувати іншим: ранг строго вищий, а власник сім’ї керує всіма, крім себе.
     */
    public function outranks(FamilyMember $other, Family $family): bool
    {
        if ($this->id === $other->id || $other->user_id === $family->owner_id) {
            return false;
        }

        return $this->rank > $other->rank || $this->user_id === $family->owner_id;
    }

    /**
     * @return array<string, mixed>
     */
    public function toCard(?Family $family = null): array
    {
        $family ??= $this->relationLoaded('family') ? $this->family : null;

        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'nickname' => $this->rp_nickname,
            'static_id' => $this->static_id,
            'display' => $this->displayName(),
            'rank' => $this->rank,
            'rank_title' => $family?->rankTitle($this->rank),
            'duties' => $this->duties,
            'avatar_url' => $this->relationLoaded('user') ? $this->user->avatar_url : null,
            'username' => $this->relationLoaded('user') ? $this->user->username : null,
            'is_online' => $this->relationLoaded('user') && $this->user->is_online,
            'discord' => $this->relationLoaded('user') ? $this->user->discord_username : null,
        ];
    }
}
