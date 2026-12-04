<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Новачки сім’ї: досвід (XP), наставник і авторанг.
 *
 * XP рахується з того, що вже є: схвалені звіти, пройдений чек-лист, дні в сім’ї.
 * Правило авторангу (налаштування «newbies») лише підвищує новачка до заданого рангу,
 * коли набрано XP і минуло досить днів; понижень автоматика не робить. Наставник, чий
 * новачок пройшов авторанг, отримує бейдж «Наставник» (рахуємо випускників).
 */
class FamilyNewbies
{
    public const XP_REPORT = 10;

    public const XP_ONBOARDING = 20;

    public const XP_DAY = 2;

    /** Дні в сім’ї дають XP не довше за місяць — далі лише справи. */
    public const XP_DAYS_CAP = 30;

    public function __construct(
        private readonly FamilyAudit $audit,
        private readonly FamilyNotifier $notifier,
        private readonly FamilyChat $chat,
    ) {}

    /** Чи учасник ще новачок: активний, ще не пройшов авторанг і нижче цільового рангу. */
    public function isNewbie(Family $family, FamilyMember $member): bool
    {
        return $member->status === FamilyMember::STATUS_ACTIVE
            && $member->graduated_at === null
            && $member->rank < $this->targetRank($family);
    }

    public function targetRank(Family $family): int
    {
        return max(2, min(Family::DEPUTY_RANK - 1, (int) $family->setting('newbies.to_rank', 2)));
    }

    /** XP учасника з уже наявних даних. */
    public function xp(FamilyMember $member, ?int $reports = null): int
    {
        $reports ??= FamilyReport::query()
            ->where('family_id', $member->family_id)
            ->where('beneficiary_id', $member->id)
            ->where('status', FamilyReport::STATUS_APPROVED)
            ->count();
        $days = $member->joined_at ? min(self::XP_DAYS_CAP, (int) $member->joined_at->diffInDays(now())) : 0;

        return $reports * self::XP_REPORT + ($member->onboarded_at ? self::XP_ONBOARDING : 0) + $days * self::XP_DAY;
    }

    /**
     * Шлях новачка для картки: XP, скільки треба, дні й наставник.
     *
     * @return array<string, mixed>|null
     */
    public function progress(Family $family, FamilyMember $member): ?array
    {
        if (! $this->isNewbie($family, $member)) {
            return null;
        }
        $mentor = $member->mentor_id ? FamilyMember::query()->with('user')->find($member->mentor_id) : null;

        return [
            'xp' => $this->xp($member),
            'need_xp' => (int) $family->setting('newbies.xp', 100),
            'days' => $member->joined_at ? (int) $member->joined_at->diffInDays(now()) : 0,
            'need_days' => (int) $family->setting('newbies.days', 7),
            'auto' => (bool) $family->setting('newbies.enabled', false),
            'to_rank' => $this->targetRank($family),
            'to_rank_title' => $family->rankTitle($this->targetRank($family)),
            'mentor' => $mentor?->toCard($family),
        ];
    }

    /**
     * Скільки новачків кожен наставник довів до авторангу.
     *
     * @return Collection<int, int> mentor_id => кількість
     */
    public function graduates(Family $family): Collection
    {
        return FamilyMember::query()
            ->where('family_id', $family->id)
            ->whereNotNull('mentor_id')
            ->whereNotNull('graduated_at')
            ->selectRaw('mentor_id, count(*) as total')
            ->groupBy('mentor_id')
            ->pluck('total', 'mentor_id')
            ->map(fn ($n) => (int) $n);
    }

    /** Призначити (чи зняти) наставника новачку. */
    public function assignMentor(Family $family, FamilyMember $actor, FamilyMember $newbie, ?FamilyMember $mentor): void
    {
        if (! $this->isNewbie($family, $newbie)) {
            throw ValidationException::withMessages(['mentor_id' => 'Наставника призначають лише новачкам.']);
        }
        if ($mentor && ($mentor->family_id !== $family->id || $mentor->status !== FamilyMember::STATUS_ACTIVE || $mentor->id === $newbie->id || $this->isNewbie($family, $mentor))) {
            throw ValidationException::withMessages(['mentor_id' => 'Наставник — досвідчений учасник цієї сім’ї.']);
        }
        if ($newbie->mentor_id === $mentor?->id) {
            return;
        }

        $newbie->update(['mentor_id' => $mentor?->id]);
        $this->audit->log($family, 'MENTOR_ASSIGN', $actor, $newbie, ['mentor' => $mentor?->displayName()]);
        if ($mentor) {
            $url = route('families.members', $family, absolute: false);
            $this->notifier->members($mentor, $family, 'mentor', "Ви — наставник новачка {$newbie->displayName()}", $url);
            $this->notifier->members($newbie, $family, 'mentor', "Ваш наставник — {$mentor->displayName()}: питайте, якщо щось незрозуміло", route('families.show', $family, absolute: false));
        }
        $this->notifier->refresh($family, 'members');
    }

    /**
     * Перевірити новачка й підвищити, якщо умови авторангу виконано. Повертає true, коли підвищено.
     */
    public function check(Family $family, FamilyMember $member): bool
    {
        if (! $family->setting('newbies.enabled', false) || ! $this->isNewbie($family, $member)) {
            return false;
        }
        $days = $member->joined_at ? (int) $member->joined_at->diffInDays(now()) : 0;
        if ($days < (int) $family->setting('newbies.days', 7) || $this->xp($member) < (int) $family->setting('newbies.xp', 100)) {
            return false;
        }

        $before = $member->rank;
        $to = $this->targetRank($family);
        $member->update(['rank' => $to, 'graduated_at' => now()]);
        $this->audit->log($family, 'NEWBIE_PROMOTE', null, $member, [
            'from' => $before,
            'to' => $to,
            'from_title' => $family->rankTitle($before),
            'to_title' => $family->rankTitle($to),
            'xp' => $this->xp($member),
        ]);
        $this->chat->sync($family);
        $this->notifier->members($member, $family, 'rank', "Вітаємо! Ви пройшли шлях новачка й тепер «{$family->rankTitle($to)}»", route('families.show', $family, absolute: false));
        if ($member->mentor_id && ($mentor = FamilyMember::query()->find($member->mentor_id))) {
            $this->notifier->members($mentor, $family, 'mentor', "Ваш новачок {$member->displayName()} отримав ранг «{$family->rankTitle($to)}» — дякуємо за наставництво!", route('families.members', $family, absolute: false));
        }
        $this->notifier->refresh($family, 'members');

        return true;
    }

    /** Обхід усіх новачків у сім’ях з увімкненим авторангом (планувальник). */
    public function sweep(): int
    {
        $promoted = 0;
        Family::query()->whereNotNull('settings')->each(function (Family $family) use (&$promoted) {
            if (! $family->setting('newbies.enabled', false)) {
                return;
            }
            FamilyMember::query()
                ->where('family_id', $family->id)
                ->where('status', FamilyMember::STATUS_ACTIVE)
                ->whereNull('graduated_at')
                ->where('rank', '<', $this->targetRank($family))
                ->each(function (FamilyMember $member) use ($family, &$promoted) {
                    $promoted += (int) $this->check($family, $member);
                });
        });

        return $promoted;
    }
}
