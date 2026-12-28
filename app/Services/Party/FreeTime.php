<?php

namespace App\Services\Party;

use App\Models\User;
use App\Services\FriendshipService;
use Illuminate\Support\Facades\DB;

/**
 * «Коли я вільний»: людина позначає години для гри по днях тижня, ми шукаємо перетин із друзями
 * й радимо найкращий час для паті чи події.
 */
class FreeTime
{
    public const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

    public function __construct(private readonly FriendshipService $friendships) {}

    /** @param  list<array{0: int, 1: int}>  $slots  [день 0–6, година 0–23] */
    public function save(User $user, array $slots): void
    {
        $rows = [];
        foreach ($slots as [$day, $hour]) {
            if ($day >= 0 && $day <= 6 && $hour >= 0 && $hour <= 23) {
                $rows["{$day}-{$hour}"] = ['user_id' => $user->id, 'weekday' => $day, 'hour' => $hour];
            }
        }
        DB::transaction(function () use ($user, $rows) {
            DB::table('play_hours')->where('user_id', $user->id)->delete();
            if ($rows !== []) {
                DB::table('play_hours')->insertOrIgnore(array_values($rows));
            }
        });
    }

    /** @return list<array{0: int, 1: int}> */
    public function mine(User $user): array
    {
        return array_values(DB::table('play_hours')->where('user_id', $user->id)->orderBy('weekday')->orderBy('hour')->get()
            ->map(fn (object $r) => [(int) $r->weekday, (int) $r->hour])->all());
    }

    /**
     * Найкращі години: де збігається найбільше друзів (і ви самі вільні, якщо щось позначили).
     *
     * @param  list<int>|null  $peopleIds  свій склад (паті, клан) замість друзів
     * @return list<array{day: int, day_label: string, hour: int, count: int, people: list<array<string, mixed>>}>
     */
    public function best(User $user, ?array $peopleIds = null, int $limit = 3): array
    {
        $ids = array_values(array_diff($peopleIds ?? $this->friendships->friendIds($user), [$user->id]));
        if ($ids === []) {
            return [];
        }
        $mine = array_flip(array_map(fn (array $s) => $s[0].'-'.$s[1], $this->mine($user)));
        $slots = [];
        foreach (DB::table('play_hours')->whereIn('user_id', $ids)->get() as $row) {
            $key = $row->weekday.'-'.$row->hour;
            if ($mine !== [] && ! isset($mine[$key])) {
                continue;
            }
            $slots[$key][] = (int) $row->user_id;
        }
        uasort($slots, fn (array $a, array $b) => count($b) <=> count($a));
        $top = array_slice($slots, 0, $limit, true);
        $users = User::query()->whereIn('id', array_unique(array_merge(...array_values($top) ?: [[]])))->get()->keyBy('id');
        $out = [];
        foreach ($top as $key => $people) {
            [$day, $hour] = array_map('intval', explode('-', (string) $key));
            $out[] = [
                'day' => $day,
                'day_label' => self::DAYS[$day],
                'hour' => $hour,
                'count' => count($people),
                'people' => array_values(array_filter(array_map(fn (int $id) => $users->get($id)?->toCard(), array_slice($people, 0, 6)))),
            ];
        }

        return $out;
    }
}
