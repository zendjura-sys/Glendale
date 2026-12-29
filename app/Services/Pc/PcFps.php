<?php

namespace App\Services\Pc;

use App\Models\Game;
use App\Models\PcFpsReport;
use App\Models\User;
use App\Services\Games\Hardware;
use App\Services\Presence\PlayingStatus;
use Illuminate\Support\Collection;

/**
 * «Чи потягне мій ПК» за живими даними: ПК-програма міряє FPS у грі й шле середнє разом із залізом.
 * Порівнюємо з людьми з тією самою відеокартою й схожим процесором (±20 %), інакше — зі схожою відеокартою (±12 %).
 */
class PcFps
{
    /** Скільки днів даних беремо. */
    public const DAYS = 180;

    public function __construct(private readonly PlayingStatus $status) {}

    /**
     * Звіт за сесію: середнє за день зважуємо хвилинами.
     */
    public function report(User $user, string $title, int $avg, ?int $low, int $minutes): ?PcFpsReport
    {
        $title = trim($title);
        if ($title === '' || $avg < 1 || $minutes < 1) {
            return null;
        }
        $pc = $this->pc($user);
        $day = now()->toDateString();
        $row = PcFpsReport::query()->where('user_id', $user->id)->where('title', $title)->whereDate('day', $day)->first();
        if ($row instanceof PcFpsReport) {
            $total = $row->minutes + $minutes;
            $row->avg_fps = (int) round(($row->avg_fps * $row->minutes + $avg * $minutes) / $total);
            $row->low_fps = $low !== null ? (int) round((($row->low_fps ?? $low) * $row->minutes + $low * $minutes) / $total) : $row->low_fps;
            $row->minutes = min(65535, $total);
            $row->fill($pc)->save();

            return $row;
        }

        return PcFpsReport::query()->create([
            'user_id' => $user->id,
            'game_id' => $this->status->matchGame($title)?->id,
            'title' => $title,
            ...$pc,
            'avg_fps' => min(1000, $avg),
            'low_fps' => $low !== null ? min(1000, $low) : null,
            'minutes' => min(65535, $minutes),
            'day' => $day,
        ]);
    }

    /**
     * FPS у грі в людей з таким самим залізом, як у мене, і за відеокартами загалом.
     *
     * @param  array{cpu: string|null, gpu: string|null, ram: int|null}  $pc
     * @return array<string, mixed>|null
     */
    public function forGame(Game $game, array $pc): ?array
    {
        $rows = PcFpsReport::query()->where('game_id', $game->id)->where('day', '>=', now()->subDays(self::DAYS)->toDateString())
            ->get(['user_id', 'gpu', 'gpu_score', 'cpu_score', 'avg_fps', 'low_fps', 'minutes']);
        if ($rows->isEmpty()) {
            return null;
        }
        $gpu = $pc['gpu'] !== null ? Hardware::gpuName($pc['gpu']) : null;
        $gpuScore = $gpu !== null ? Hardware::GPUS[$gpu] : null;
        $cpuScore = $pc['cpu'] !== null ? Hardware::cpu($pc['cpu']) : null;

        $same = $gpu === null ? collect() : $rows->filter(fn (PcFpsReport $r) => $r->gpu === $gpu
            && ($cpuScore === null || $r->cpu_score === null || abs($r->cpu_score - $cpuScore) <= $cpuScore * 0.2));
        $similar = $gpuScore === null ? collect() : $rows->filter(fn (PcFpsReport $r) => $r->gpu_score !== null && abs($r->gpu_score - $gpuScore) <= $gpuScore * 0.12);

        $byGpu = $rows->filter(fn (PcFpsReport $r) => $r->gpu !== null)->groupBy('gpu')
            ->map(fn (Collection $g, string $name) => ['gpu' => $name, ...$this->average($g)])
            ->sortByDesc('people')->take(8)->sortByDesc('fps')->values()->all();

        return [
            'gpu' => $gpu,
            'same' => $same->isNotEmpty() ? $this->average($same) : null,
            'similar' => $similar->isNotEmpty() ? $this->average($similar) : null,
            'by_gpu' => $byGpu,
            'people' => $rows->pluck('user_id')->unique()->count(),
        ];
    }

    /**
     * @param  Collection<int, PcFpsReport>  $rows
     * @return array{fps: int, low: int|null, people: int}
     */
    private function average(Collection $rows): array
    {
        $minutes = max(1, (int) $rows->sum('minutes'));
        $lows = $rows->filter(fn (PcFpsReport $r) => $r->low_fps !== null);
        $lowMinutes = (int) $lows->sum('minutes');

        return [
            'fps' => (int) round($rows->sum(fn (PcFpsReport $r) => $r->avg_fps * $r->minutes) / $minutes),
            'low' => $lowMinutes > 0 ? (int) round($lows->sum(fn (PcFpsReport $r) => (int) $r->low_fps * $r->minutes) / $lowMinutes) : null,
            'people' => $rows->pluck('user_id')->unique()->count(),
        ];
    }

    /**
     * Залізо людини (з «Мого ПК», яке ПК-програма заповнює сама).
     *
     * @return array{cpu: string|null, gpu: string|null, cpu_score: int|null, gpu_score: int|null, ram: int|null}
     */
    private function pc(User $user): array
    {
        $pc = $user->pref('pc');
        $pc = is_array($pc) ? $pc : [];
        $cpu = is_string($pc['cpu'] ?? null) ? $pc['cpu'] : null;
        $gpu = is_string($pc['gpu'] ?? null) ? Hardware::gpuName($pc['gpu']) : null;

        return [
            'cpu' => $cpu !== null ? mb_substr($cpu, 0, 80) : null,
            'gpu' => $gpu,
            'cpu_score' => $cpu !== null ? Hardware::cpu($cpu) : null,
            'gpu_score' => $gpu !== null ? Hardware::GPUS[$gpu] : null,
            'ram' => is_numeric($pc['ram'] ?? null) ? (int) $pc['ram'] : null,
        ];
    }
}
