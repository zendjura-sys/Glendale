<?php

namespace App\Services\Families;

use App\Models\Family;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Чому пішли із сім’ї: одне необов’язкове питання під час виходу й підсумок лідерові.
 * Відповідь не пов’язана з людиною: зберігаємо лише лічильники за місяць, а підсумок оновлюємо щоп’ять відповідей —
 * інакше за зміною цифри одразу після виходу було б видно, хто що відповів.
 */
class LeaveReasons
{
    public const MIN = 5;

    /** @var array<string, string> */
    public const REASONS = [
        'quiet' => 'У сім’ї мало активності',
        'people' => 'Не зійшлися характерами',
        'rules' => 'Не підійшли правила чи норми',
        'game' => 'Більше не граю на цьому сервері',
        'other' => 'Йду до іншої сім’ї',
    ];

    public function add(Family $family, string $reason): void
    {
        if (! isset(self::REASONS[$reason])) {
            return;
        }
        DB::transaction(function () use ($family, $reason) {
            Family::query()->whereKey($family->id)->lockForUpdate()->first();
            $key = ['family_id' => $family->id, 'month' => now()->startOfMonth()->toDateString(), 'reason' => $reason];
            DB::table('family_leave_reasons')->insertOrIgnore($key);
            DB::table('family_leave_reasons')->where($key)->increment('count');
            if ((int) $this->recent($family)->sum(DB::raw('count - shown')) >= self::MIN) {
                $this->recent($family)->update(['shown' => DB::raw('count')]);
            }
        });
    }

    /** @return array{total: int, items: list<array{key: string, label: string, count: int}>}|null */
    public function summary(Family $family): ?array
    {
        $counts = $this->recent($family)->groupBy('reason')->selectRaw('reason, SUM(shown) as total')->pluck('total', 'reason')->map(fn ($n) => (int) $n);
        if ($counts->sum() < self::MIN) {
            return null;
        }
        $items = $counts->filter()->sortDesc()->map(fn (int $n, string $key) => ['key' => $key, 'label' => self::REASONS[$key] ?? $key, 'count' => $n]);

        return ['total' => (int) $counts->sum(), 'items' => array_values($items->all())];
    }

    /** Цей місяць і два попередні — близько 90 днів. */
    private function recent(Family $family): Builder
    {
        return DB::table('family_leave_reasons')->where('family_id', $family->id)->where('month', '>=', now()->startOfMonth()->subMonths(2)->toDateString());
    }
}
