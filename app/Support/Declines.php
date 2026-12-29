<?php

namespace App\Support;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Services\Moderation\ContentFilter;
use Carbon\CarbonInterface;
use Illuminate\Validation\ValidationException;

/**
 * Відмова в заявці — однаково для сімей і кланів: необов’язкова причина, «можна знову через N днів» і готові відповіді.
 * Хто саме відмовив, кандидат не бачить: це лишається в журналі керівництва.
 */
class Declines
{
    /** Скільки своїх готових відповідей може мати сім’я чи клан. */
    public const MAX_OWN = 10;

    public const MAX_DAYS = 90;

    /** @var list<string> */
    public const READY = [
        'Зараз немає вільних місць.',
        'Розкажіть про себе докладніше: онлайн, досвід, чим хочете займатися.',
        'Шукаємо людей із більшим досвідом у грі.',
        'Потрібен мікрофон і час увечері.',
    ];

    /** @return array<string, list<string>> */
    public static function rules(): array
    {
        return ['reason' => ['nullable', 'string', 'max:300'], 'days' => ['nullable', 'integer', 'min:0', 'max:'.self::MAX_DAYS]];
    }

    /** @return array{ready: list<string>, own: list<string>, max: int} */
    public static function replies(Family|Clan $group): array
    {
        return ['ready' => self::READY, 'own' => array_values($group->decline_replies ?? []), 'max' => self::MAX_OWN];
    }

    /** @param  array<int, mixed>  $replies */
    public static function save(Family|Clan $group, array $replies): void
    {
        $clean = array_map(fn (mixed $text) => mb_substr(trim((string) app(ContentFilter::class)->clean(is_string($text) ? $text : '')), 0, 300), $replies);
        $own = array_values(array_diff(array_unique(array_filter($clean, fn (string $text) => $text !== '')), self::READY));
        $group->update(['decline_replies' => array_slice($own, 0, self::MAX_OWN) ?: null]);
    }

    /** @return array{decline_reason: string|null, declined_at: CarbonInterface, retry_at: CarbonInterface|null} */
    public static function fields(?string $reason, int $days): array
    {
        $reason = trim((string) app(ContentFilter::class)->clean($reason));

        return ['decline_reason' => $reason === '' ? null : mb_substr($reason, 0, 300), 'declined_at' => now(), 'retry_at' => $days > 0 ? now()->addDays($days) : null];
    }

    /** Нова заявка чи вступ — стара відмова більше нічого не означає. */
    public const CLEAR = ['decline_reason' => null, 'declined_at' => null, 'retry_at' => null];

    /** «Заявку до X відхилено: причина. Знову можна з 03.01.» */
    public static function text(string $group, FamilyMember|ClanMember $member): string
    {
        $text = "Заявку до {$group} відхилено";
        if ($member->decline_reason) {
            $text .= ': '.$member->decline_reason;
        }

        return $member->retry_at ? rtrim($text, '. ').'. Знову можна з '.self::day($member).'.' : $text;
    }

    public static function ensureCanRetry(FamilyMember|ClanMember|null $member, string $field): void
    {
        if ($member?->retry_at?->isFuture()) {
            throw ValidationException::withMessages([$field => 'Подати заявку знову можна з '.self::day($member).'.']);
        }
    }

    /** @return array{reason: string|null, retry_at: string|null}|null Що бачить кандидат на сторінці. */
    public static function card(FamilyMember|ClanMember|null $member): ?array
    {
        return $member?->declined_at === null ? null : [
            'reason' => $member->decline_reason,
            'retry_at' => $member->retry_at?->isFuture() ? $member->retry_at->toIso8601String() : null,
        ];
    }

    private static function day(FamilyMember|ClanMember $member): string
    {
        return (string) $member->retry_at?->copy()->timezone('Europe/Kyiv')->format('d.m, H:i');
    }
}
