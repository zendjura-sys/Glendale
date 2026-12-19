<?php

namespace App\Services\Growth;

use App\Models\Experiment;
use App\Models\ExperimentAssignment;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * A/B-тести для нових людей: варіант пресета, тексту чи онбордингу. Людина, що зареєструвалася
 * після запуску тесту, стабільно отримує один варіант (запис у experiment_assignments);
 * після вибору переможця всі учасники й новачки бачать переможця. Метрика — утримання:
 * чи заходила людина через 1 і 7 днів після потрапляння в тест.
 */
class Experiments
{
    /** @var array<string, string|null> пам'ять на час запиту: «slot:user» → варіант */
    private array $memo = [];

    /** Ключ варіанта для людини або null (тесту немає, людина стара чи гість). */
    public function variant(string $slot, ?User $user): ?string
    {
        if ($user === null) {
            return null;
        }
        $memoKey = $slot.':'.$user->id;
        if (array_key_exists($memoKey, $this->memo)) {
            return $this->memo[$memoKey];
        }

        return $this->memo[$memoKey] = $this->resolve($slot, $user);
    }

    /** Значення варіанта (текст для kind=text), або null. */
    public function value(string $slot, ?User $user): ?string
    {
        $key = $this->variant($slot, $user);
        $experiment = $key === null ? null : $this->active($slot);
        foreach ($experiment !== null ? $experiment->variants : [] as $variant) {
            if ($variant['key'] === $key) {
                $value = trim((string) ($variant['value'] ?? ''));

                return $value !== '' ? $value : null;
            }
        }

        return null;
    }

    private function resolve(string $slot, User $user): ?string
    {
        $experiment = $this->active($slot);
        if ($experiment === null || $experiment->started_at === null || $user->created_at === null
            || $user->created_at->lt($experiment->started_at)) {
            return null;
        }
        if ($experiment->status === Experiment::FINISHED) {
            return $experiment->winner;
        }
        $existing = ExperimentAssignment::query()->where('experiment_id', $experiment->id)->where('user_id', $user->id)->value('variant');
        if (is_string($existing)) {
            return $existing;
        }
        $key = $this->pick($experiment, $user->id);
        ExperimentAssignment::query()->insertOrIgnore([
            'experiment_id' => $experiment->id, 'user_id' => $user->id, 'variant' => $key, 'created_at' => now(),
        ]);

        return (string) (ExperimentAssignment::query()->where('experiment_id', $experiment->id)->where('user_id', $user->id)->value('variant') ?? $key);
    }

    /** Стабільний вибір із вагами: той самий id — той самий варіант. */
    public function pick(Experiment $experiment, int $userId): string
    {
        $variants = $experiment->variants;
        $total = array_sum(array_map(fn (array $v) => max(1, (int) ($v['weight'] ?? 1)), $variants));
        $point = crc32('exp|'.$experiment->id.'|'.$userId) % max(1, $total);
        foreach ($variants as $variant) {
            $point -= max(1, (int) ($variant['weight'] ?? 1));
            if ($point < 0) {
                return $variant['key'];
            }
        }

        return $variants[0]['key'];
    }

    /** Запущений тест місця або завершений з переможцем (останній за часом). */
    public function active(string $slot): ?Experiment
    {
        $id = Cache::remember('experiments:active:'.$slot, 60, fn () => Experiment::query()->where('slot', $slot)
            ->where(fn ($q) => $q->where('status', Experiment::RUNNING)->orWhere(fn ($q) => $q->where('status', Experiment::FINISHED)->whereNotNull('winner')))
            ->orderByRaw("case when status = 'running' then 0 else 1 end")->latest('started_at')->value('id'));

        return $id === null ? null : Experiment::query()->find((int) $id);
    }

    public function forget(string $slot): void
    {
        Cache::forget('experiments:active:'.$slot);
        $this->memo = [];
    }

    /**
     * Утримання за варіантами: скільки людей у варіанті, частка тих, хто повернувся через 1 і 7 днів.
     * День N рахуємо лише серед людей, що в тесті щонайменше N днів.
     *
     * @return list<array{key: string, label: string, users: int, d1: float|null, d7: float|null, d1_base: int, d7_base: int}>
     */
    public function stats(Experiment $experiment): array
    {
        $out = [];
        foreach ($experiment->variants as $variant) {
            $rows = DB::table('experiment_assignments as a')->join('users as u', 'u.id', '=', 'a.user_id')
                ->where('a.experiment_id', $experiment->id)->where('a.variant', $variant['key'])
                ->get(['a.created_at', 'u.last_seen_at']);
            $retention = [];
            $base = [];
            foreach ([1, 7] as $day) {
                $eligible = $rows->filter(fn (object $r) => Carbon::parse((string) $r->created_at)->lte(now()->subDays($day)));
                $back = $eligible->filter(fn (object $r) => $r->last_seen_at !== null
                    && Carbon::parse((string) $r->last_seen_at)->gte(Carbon::parse((string) $r->created_at)->addDays($day)));
                $base[$day] = $eligible->count();
                $retention[$day] = $eligible->count() > 0 ? round($back->count() / $eligible->count() * 100, 1) : null;
            }
            $out[] = [
                'key' => $variant['key'],
                'label' => $variant['label'],
                'users' => $rows->count(),
                'd1' => $retention[1],
                'd7' => $retention[7],
                'd1_base' => $base[1],
                'd7_base' => $base[7],
            ];
        }

        return $out;
    }
}
