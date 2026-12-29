<?php

namespace App\Services\Partners;

use App\Models\PartnerGrant;
use App\Models\User;
use App\Notifications\AccountNotice;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Партнерські програми: людина подає заявку, адміністратор вирішує й може будь-коли змінити програму
 * чи строк. Діюча програма відкриває свої групи платних функцій (config/partners.php → scopes).
 */
class Partners
{
    /** @var array<int, list<string>> кеш на запит */
    private static array $scopes = [];

    /** @return array<string, array{label: string, hint: string, scopes: list<string>}> */
    public static function programs(): array
    {
        /** @var array<string, array{label: string, hint: string, scopes: list<string>}> */
        return (array) config('partners.programs', []);
    }

    public static function label(string $program): string
    {
        return self::programs()[$program]['label'] ?? $program;
    }

    /** @return list<string> групи платних функцій, які відкриває діюча програма людини */
    public static function scopes(User|int|null $user): array
    {
        $id = $user instanceof User ? ($user->exists ? $user->id : null) : $user;
        if ($id === null) {
            return [];
        }

        return self::$scopes[$id] ??= array_values(array_unique(PartnerGrant::query()->working()->where('user_id', $id)
            ->pluck('program')
            ->flatMap(fn (string $program) => self::programs()[$program]['scopes'] ?? [])
            ->all()));
    }

    public static function has(User|int|null $user, string $scope): bool
    {
        return in_array($scope, self::scopes($user), true);
    }

    /** До коли діє група функцій; null — без строку (або програми немає — спершу питайте has()). */
    public static function until(User $user, string $scope): ?CarbonInterface
    {
        $ends = PartnerGrant::query()->working()->where('user_id', $user->id)->get(['program', 'until'])
            ->filter(fn (PartnerGrant $g) => in_array($scope, self::programs()[$g->program]['scopes'] ?? [], true))->pluck('until');

        return $ends->contains(null) ? null : $ends->sort()->last();
    }

    public static function forget(?int $userId = null): void
    {
        if ($userId === null) {
            self::$scopes = [];
        } else {
            unset(self::$scopes[$userId]);
        }
    }

    /** @param  array{program: string, note?: string|null, link?: string|null}  $data */
    public function request(User $user, array $data): PartnerGrant
    {
        if (! isset(self::programs()[$data['program']])) {
            throw ValidationException::withMessages(['program' => 'Оберіть програму зі списку.']);
        }
        if (PartnerGrant::query()->where('user_id', $user->id)->where('status', PartnerGrant::PENDING)->exists()) {
            throw ValidationException::withMessages(['program' => 'Заявка вже на розгляді.']);
        }
        if (PartnerGrant::query()->working()->where('user_id', $user->id)->where('program', $data['program'])->exists()) {
            throw ValidationException::withMessages(['program' => 'Ця програма у вас уже діє.']);
        }
        if (trim((string) ($data['link'] ?? '')) === '' && trim((string) ($data['note'] ?? '')) === '') {
            throw ValidationException::withMessages(['note' => 'Додайте посилання або коротко розкажіть про себе.']);
        }

        return PartnerGrant::query()->create([
            'user_id' => $user->id,
            'program' => $data['program'],
            'status' => PartnerGrant::PENDING,
            'note' => $data['note'] ?? null,
            'link' => $data['link'] ?? null,
        ]);
    }

    /** Схвалити або змінити рішення: програма, строк (null — безстроково), коментар. */
    public function save(PartnerGrant $grant, User $admin, string $program, ?Carbon $until, ?string $note = null): PartnerGrant
    {
        if (! isset(self::programs()[$program])) {
            throw ValidationException::withMessages(['program' => 'Оберіть програму зі списку.']);
        }
        $was = $grant->status;
        $grant->update([
            'program' => $program,
            'status' => PartnerGrant::ACTIVE,
            'until' => $until,
            'reviewed_by' => $admin->id,
            'review_note' => $note,
            'reviewed_at' => now(),
        ]);
        self::forget($grant->user_id);
        Log::info('admin: partner program saved', ['grant' => $grant->id, 'user' => $grant->user_id, 'program' => $program, 'until' => $until?->toIso8601String(), 'was' => $was, 'by' => $admin->id]);
        if ($was !== PartnerGrant::ACTIVE) {
            $grant->user?->notify(new AccountNotice('verification', $admin, 'Партнерську програму підключено: '.self::label($program), $until ? 'Діє до '.$until->format('d.m.Y') : 'Без строку', '/settings/partner'));
        }

        return $grant;
    }

    /** Видати програму людині напряму (без заявки). */
    public function grant(User $user, User $admin, string $program, ?Carbon $until, ?string $note = null): PartnerGrant
    {
        $grant = PartnerGrant::query()->create(['user_id' => $user->id, 'program' => $program, 'status' => PartnerGrant::PENDING]);

        return $this->save($grant, $admin, $program, $until, $note);
    }

    public function reject(PartnerGrant $grant, User $admin, string $note): void
    {
        $grant->update(['status' => PartnerGrant::REJECTED, 'reviewed_by' => $admin->id, 'review_note' => $note, 'reviewed_at' => now()]);
        Log::info('admin: partner program rejected', ['grant' => $grant->id, 'user' => $grant->user_id, 'by' => $admin->id]);
        $grant->user?->notify(new AccountNotice('verification', $admin, 'Заявку на партнерську програму відхилено', $note, '/settings/partner'));
    }

    public function revoke(PartnerGrant $grant, User $admin, string $note): void
    {
        $grant->update(['status' => PartnerGrant::REVOKED, 'reviewed_by' => $admin->id, 'review_note' => $note, 'reviewed_at' => now()]);
        self::forget($grant->user_id);
        Log::info('admin: partner program revoked', ['grant' => $grant->id, 'user' => $grant->user_id, 'by' => $admin->id]);
        $grant->user?->notify(new AccountNotice('verification', $admin, 'Партнерську програму завершено', $note, '/settings/partner'));
    }

    /** @return array<string, mixed> */
    public static function card(PartnerGrant $grant): array
    {
        return [
            'id' => $grant->id,
            'program' => $grant->program,
            'program_label' => self::label($grant->program),
            'scopes' => self::programs()[$grant->program]['scopes'] ?? [],
            'status' => $grant->status,
            'working' => $grant->isWorking(),
            'note' => $grant->note,
            'link' => $grant->link,
            'until' => $grant->until?->toIso8601String(),
            'review_note' => $grant->review_note,
            'reviewed_at' => $grant->reviewed_at?->toIso8601String(),
            'created_at' => $grant->created_at?->toIso8601String(),
        ];
    }

    /**
     * Для сторінки людини: програми, діючі привілеї, заявки.
     *
     * @return array<string, mixed>
     */
    public function overview(User $user): array
    {
        $scopes = (array) config('partners.scopes', []);

        return [
            'programs' => collect(self::programs())->map(fn (array $p, string $key) => [
                'key' => $key,
                'label' => $p['label'],
                'hint' => $p['hint'],
                'scopes' => array_map(fn (string $s) => $scopes[$s] ?? $s, $p['scopes']),
            ])->values()->all(),
            'perks' => array_map(fn (string $s) => ['key' => $s, 'label' => $scopes[$s] ?? $s], self::scopes($user)),
            'grants' => PartnerGrant::query()->where('user_id', $user->id)->latest('id')->limit(10)->get()->map(fn (PartnerGrant $g) => self::card($g))->all(),
            'pending' => PartnerGrant::query()->where('user_id', $user->id)->where('status', PartnerGrant::PENDING)->exists(),
        ];
    }
}
