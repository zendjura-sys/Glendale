<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyEvent;
use App\Models\FamilyEventAttendance;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyTransaction;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;

/**
 * Місяць до місяця (T102): цей місяць від першого числа до цієї миті — проти такого самого відрізка минулого.
 * Неповний місяць із повним не порівнюємо, як і місяць, у якому сім’ї ще не було.
 */
class FamilyMonth
{
    private const TZ = 'Europe/Kyiv';

    /** @return array{from?: string, day?: int, prev_from?: string, prev_day?: int, rows?: list<array{key: string, now: int, was: int}>, since?: string} */
    public function compare(Family $family, bool $treasury): array
    {
        $now = CarbonImmutable::now(self::TZ);
        $from = $now->startOfMonth();
        $prev = $from->subMonth();
        $created = CarbonImmutable::parse($family->created_at)->setTimezone(self::TZ);
        if ($created->gt($prev)) {
            // Перший повний місяць сім’ї має закінчитися.
            $full = $created->eq($created->startOfMonth()) ? $created : $created->startOfMonth()->addMonth();

            return ['since' => $full->addMonth()->toDateString()];
        }
        $data = Cache::remember("family:{$family->id}:month:{$from->format('Y-m')}", 900, function () use ($family, $now, $from, $prev) {
            // 31-го числа після лютого минулий відрізок закінчується разом із лютим.
            $prevTo = $prev->addSeconds((int) $from->diffInSeconds($now))->min($from->subSecond());
            $a = $this->numbers($family, $from, $now);
            $b = $this->numbers($family, $prev, $prevTo);

            return [
                'from' => $from->toDateString(), 'day' => $now->day, 'prev_from' => $prev->toDateString(), 'prev_day' => $prevTo->day,
                'rows' => array_map(fn (string $key) => ['key' => $key, 'now' => $a[$key], 'was' => $b[$key]], array_keys($a)),
            ];
        });
        if (! $treasury) {
            $data['rows'] = array_values(array_filter($data['rows'], fn (array $r) => $r['key'] !== 'treasury'));
        }

        return $data;
    }

    /** @return array<string, int> */
    private function numbers(Family $family, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $range = [$from->utc(), $to->utc()];
        $reports = FamilyReport::query()->where('family_id', $family->id)->where('status', '!=', FamilyReport::STATUS_REJECTED)->whereBetween('created_at', $range);
        $came = FamilyEventAttendance::query()->where('status', FamilyEventAttendance::STATUS_ATTENDED)
            ->whereIn('event_id', FamilyEvent::query()->select('id')->where('family_id', $family->id)->whereBetween('starts_at', $range))->distinct()->pluck('member_id');
        $members = FamilyMember::query()->where('family_id', $family->id);

        return [
            'active' => (clone $reports)->distinct()->pluck('submitter_id')->merge($came)->unique()->count(),
            'reports' => (clone $reports)->where('status', FamilyReport::STATUS_APPROVED)->count(),
            'joined' => (clone $members)->whereIn('status', [FamilyMember::STATUS_ACTIVE, FamilyMember::STATUS_LEFT, FamilyMember::STATUS_KICKED])->whereBetween('joined_at', $range)->count(),
            'left' => (clone $members)->whereIn('status', [FamilyMember::STATUS_LEFT, FamilyMember::STATUS_KICKED])->whereBetween('left_at', $range)->count(),
            'treasury' => (int) FamilyTransaction::query()->where('family_id', $family->id)->whereBetween('created_at', $range)->sum('treasury_delta'),
        ];
    }
}
