<?php

namespace App\Services\Communities;

use App\Models\Clan;
use App\Models\CommunityVerification;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\Families\FamilyAudit;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Верифікація спільнот окремо від створення: сім’я, клан і гільдія працюють одразу,
 * а значок — за заявкою під конкретну причину. GameCon+ дає значок одразу, без черги.
 */
class Verification
{
    /** Види значка: назва, підказка, де доречний. */
    public const KINDS = [
        'plus' => ['label' => 'GameCon+', 'hint' => 'Миттєво для власника з GameCon+ або сім’ї з Plus.', 'for' => ['family', 'clan', 'guild']],
        'streamer' => ['label' => 'Спільнота стримера', 'hint' => 'Посилання на канал, де є згадка про спільноту.', 'for' => ['family', 'clan', 'guild']],
        'official' => ['label' => 'Офіційна сервера', 'hint' => 'Підтвердження від адміністрації сервера.', 'for' => ['family']],
        'esports' => ['label' => 'Кіберкоманда', 'hint' => 'Профіль команди на Faceit, Liquipedia чи турнірному сайті.', 'for' => ['clan']],
        'raid' => ['label' => 'Рейдова гільдія', 'hint' => 'Прогрес рейдів або посилання на гільдію в грі.', 'for' => ['guild']],
        'partner' => ['label' => 'Партнер GameCon', 'hint' => 'Для організаторів, медіа й партнерів платформи.', 'for' => ['family', 'clan', 'guild']],
    ];

    public function __construct(private readonly FamilyAudit $audit) {}

    public static function type(Family|Clan $subject): string
    {
        return $subject instanceof Family ? 'family' : ($subject->type === 'guild' ? 'guild' : 'clan');
    }

    /**
     * @return array<string, array{label: string, hint: string}>
     */
    public static function kindsFor(string $type): array
    {
        return collect(self::KINDS)
            ->filter(fn (array $k) => in_array($type, $k['for'], true))
            ->map(fn (array $k) => ['label' => $k['label'], 'hint' => $k['hint']])
            ->all();
    }

    public static function isVerified(Family|Clan $subject): bool
    {
        return $subject instanceof Family ? $subject->isVerified() : $subject->verified_at !== null;
    }

    /**
     * @return array<string, mixed>
     */
    public function state(Family|Clan $subject): array
    {
        $type = self::type($subject);
        $last = $this->requests($subject)->latest('id')->first();

        return [
            'verified' => self::isVerified($subject),
            'kind' => $subject->verification_kind,
            'kind_label' => self::KINDS[$subject->verification_kind ?? '']['label'] ?? null,
            'kinds' => self::kindsFor($type),
            'request' => $last ? self::card($last) : null,
        ];
    }

    /**
     * @param  array{kind: string, note?: string|null, link?: string|null}  $data
     */
    public function request(User $user, Family|Clan $subject, array $data): CommunityVerification
    {
        $type = self::type($subject);
        if ($subject->owner_id !== $user->id) {
            abort(403, 'Заявку подає власник спільноти.');
        }
        if (! array_key_exists($data['kind'], self::kindsFor($type))) {
            throw ValidationException::withMessages(['kind' => 'Цей вид значка тут недоступний.']);
        }
        if (self::isVerified($subject)) {
            throw ValidationException::withMessages(['kind' => 'Спільноту вже верифіковано.']);
        }
        if ($this->requests($subject)->where('status', CommunityVerification::STATUS_PENDING)->exists()) {
            throw ValidationException::withMessages(['kind' => 'Заявка вже на розгляді.']);
        }
        $plus = $user->isPlus() || ($subject instanceof Family && $subject->isPlus());
        if ($data['kind'] === 'plus' && ! $plus) {
            throw ValidationException::withMessages(['kind' => 'Миттєвий значок — для власників із GameCon+.']);
        }
        if ($data['kind'] !== 'plus' && blank($data['link'] ?? null) && blank($data['note'] ?? null)) {
            throw ValidationException::withMessages(['link' => 'Додайте посилання або коротко поясніть, чому.']);
        }

        $request = CommunityVerification::query()->create([
            'subject_type' => $subject instanceof Family ? 'family' : 'clan',
            'subject_id' => $subject->id,
            'user_id' => $user->id,
            'kind' => $data['kind'],
            'note' => $data['note'] ?? null,
            'link' => $data['link'] ?? null,
            'status' => CommunityVerification::STATUS_PENDING,
        ]);
        if ($subject instanceof Family) {
            $this->audit->log($subject, 'VERIFICATION_REQUEST', FamilyMember::query()->where('family_id', $subject->id)->where('user_id', $user->id)->first(), null, ['kind' => $data['kind']], $user);
        }

        if ($data['kind'] === 'plus') {
            $this->approve($request, null);
        }

        return $request->refresh();
    }

    public function approve(CommunityVerification $request, ?User $admin, ?string $note = null): void
    {
        $subject = $this->subject($request);
        abort_if($subject === null, 404);
        $request->update(['status' => CommunityVerification::STATUS_APPROVED, 'reviewed_by' => $admin?->id, 'review_note' => $note, 'reviewed_at' => now()]);
        if ($subject instanceof Family) {
            $subject->forceFill(['status' => Family::STATUS_VERIFIED, 'verified_at' => now(), 'verification_kind' => $request->kind])->save();
            $this->audit->log($subject, 'VERIFICATION_APPROVE', null, null, ['kind' => $request->kind], $admin);
        } else {
            $subject->forceFill(['verified_at' => now(), 'verification_kind' => $request->kind])->save();
        }
        if ($admin) {
            Log::info('admin: community verification approved', ['request' => $request->id, 'subject' => $request->subject_type.':'.$request->subject_id, 'kind' => $request->kind, 'by' => $admin->id]);
        }
        $request->user?->notify(new AccountNotice('verification', $admin, 'Значок верифікації видано: '.$subject->name, self::KINDS[$request->kind]['label'] ?? $request->kind, $this->url($subject)));
    }

    public function reject(CommunityVerification $request, User $admin, string $note): void
    {
        $subject = $this->subject($request);
        $request->update(['status' => CommunityVerification::STATUS_REJECTED, 'reviewed_by' => $admin->id, 'review_note' => $note, 'reviewed_at' => now()]);
        if ($subject instanceof Family) {
            $this->audit->log($subject, 'VERIFICATION_REJECT', null, null, ['kind' => $request->kind, 'note' => $note], $admin);
        }
        Log::info('admin: community verification rejected', ['request' => $request->id, 'subject' => $request->subject_type.':'.$request->subject_id, 'by' => $admin->id]);
        $request->user?->notify(new AccountNotice('verification', $admin, 'Заявку на значок відхилено'.($subject ? ': '.$subject->name : ''), $note, $subject ? $this->url($subject) : '/'));
    }

    public function revoke(Family|Clan $subject, User $admin, string $note): void
    {
        if ($subject instanceof Family) {
            $subject->forceFill(['status' => Family::STATUS_ACTIVE, 'verified_at' => null, 'verification_kind' => null])->save();
            $this->audit->log($subject, 'VERIFICATION_REVOKE', null, null, ['note' => $note], $admin);
        } else {
            $subject->forceFill(['verified_at' => null, 'verification_kind' => null])->save();
        }
        $this->requests($subject)->where('status', CommunityVerification::STATUS_APPROVED)->update(['status' => CommunityVerification::STATUS_REVOKED, 'review_note' => $note, 'reviewed_by' => $admin->id, 'reviewed_at' => now()]);
        Log::info('admin: community verification revoked', ['subject' => self::type($subject).':'.$subject->id, 'by' => $admin->id]);
    }

    public function subject(CommunityVerification $request): Family|Clan|null
    {
        return $request->subject_type === 'family'
            ? Family::query()->find($request->subject_id)
            : Clan::query()->find($request->subject_id);
    }

    /**
     * @return Builder<CommunityVerification>
     */
    private function requests(Family|Clan $subject): Builder
    {
        return CommunityVerification::query()
            ->where('subject_type', $subject instanceof Family ? 'family' : 'clan')
            ->where('subject_id', $subject->id);
    }

    private function url(Family|Clan $subject): string
    {
        return $subject instanceof Family ? '/families/'.$subject->slug : '/clans/'.$subject->slug;
    }

    /**
     * @return array<string, mixed>
     */
    public static function card(CommunityVerification $r): array
    {
        return [
            'id' => $r->id,
            'kind' => $r->kind,
            'kind_label' => self::KINDS[$r->kind]['label'] ?? $r->kind,
            'status' => $r->status,
            'note' => $r->note,
            'link' => $r->link,
            'review_note' => $r->review_note,
            'created_at' => $r->created_at?->toIso8601String(),
        ];
    }
}
