<?php

namespace App\Services\Broadcasts;

use App\Models\BroadcastRecording;
use App\Models\BroadcastRecordingMark;
use App\Models\Livecast;
use App\Models\LivecastMessage;
use App\Models\User;
use App\Services\Ai\AiClient;
use App\Services\Ai\AiException;
use App\Support\Modules\ModuleManager;
use Illuminate\Support\Str;

/**
 * ШІ-таймкоди ефіру: після стріму шукаємо сплески — чат, подарунки, донати й мітки глядачів у
 * 30-секундних вікнах, — а ШІ дає кожному коротку назву («Клатч 1 проти 4»). Без ключа ШІ назва
 * береться з найяскравішого повідомлення вікна. Таймкоди лягають в ефір і мітками в його запис,
 * звідки їх одним натиском нарізають у «Моменти».
 */
class StreamHighlights
{
    /** Довжина вікна, секунд. */
    public const WINDOW = 30;

    /** Найбільше таймкодів на ефір. */
    public const MAX = 8;

    public function __construct(private readonly AiClient $ai) {}

    /**
     * Знайти й зберегти таймкоди (повторний виклик перераховує — людські мітки не чіпає).
     *
     * @return list<array{at: int, label: string, score: int}>
     */
    public function detect(Livecast $livecast): array
    {
        $start = $livecast->started_at;
        if ($start === null) {
            return [];
        }
        $end = $livecast->ended_at ?? now();
        $recording = $this->recording($livecast);

        /** @var array<int, array{score: int, lines: list<string>}> $windows */
        $windows = [];
        $add = function (int $offset, int $weight, ?string $line) use (&$windows): void {
            if ($offset < 0) {
                return;
            }
            $w = intdiv($offset, self::WINDOW);
            $windows[$w] ??= ['score' => 0, 'lines' => []];
            $windows[$w]['score'] += $weight;
            if ($line !== null && $line !== '' && count($windows[$w]['lines']) < 12) {
                $windows[$w]['lines'][] = $line;
            }
        };
        LivecastMessage::query()->where('livecast_id', $livecast->id)
            ->whereIn('kind', [LivecastMessage::CHAT, LivecastMessage::GIFT, LivecastMessage::DONATION])
            ->where('created_at', '>=', $start)->where('created_at', '<=', $end)
            ->orderBy('id')->limit(5000)->get(['kind', 'body', 'created_at'])
            ->each(function (LivecastMessage $m) use ($add, $start) {
                $weight = match ($m->kind) {
                    LivecastMessage::GIFT => 3,
                    LivecastMessage::DONATION => 4,
                    default => 1,
                };
                $add((int) $start->diffInSeconds($m->created_at), $weight, Str::limit(trim((string) $m->body), 120, '…'));
            });
        // Мітки глядачів у записі — найсильніший сигнал: люди самі позначили момент.
        if ($recording !== null) {
            $shift = $recording->started_at ? (int) $start->diffInSeconds($recording->started_at, false) : 0;
            BroadcastRecordingMark::query()->where('broadcast_recording_id', $recording->id)->where('auto', false)
                ->get(['at', 'label'])->each(fn (BroadcastRecordingMark $m) => $add($m->at + $shift, 4, $m->label));
        }
        if ($windows === []) {
            return $this->save($livecast, $recording, []);
        }

        $average = array_sum(array_column($windows, 'score')) / max(1, (int) ceil($start->diffInSeconds($end) / self::WINDOW));
        $threshold = max(3, (int) ceil($average * 2));
        uasort($windows, fn (array $a, array $b) => $b['score'] <=> $a['score']);
        $picked = [];
        foreach ($windows as $index => $window) {
            if ($window['score'] < $threshold || count($picked) >= self::MAX) {
                break;
            }
            // Сусідні вікна — той самий момент: між таймкодами щонайменше хвилина.
            foreach (array_keys($picked) as $other) {
                if (abs($other - $index) * self::WINDOW < 60) {
                    continue 2;
                }
            }
            $picked[$index] = $window;
        }
        ksort($picked);
        $labels = $this->labels(array_values($picked), $livecast);
        $items = [];
        foreach (array_values($picked) as $i => $window) {
            $index = array_keys($picked)[$i];
            $items[] = ['at' => $index * self::WINDOW, 'label' => $labels[$i], 'score' => $window['score']];
        }

        return $this->save($livecast, $recording, $items);
    }

    /**
     * Таймкоди ефіру для екрана підсумку: з посиланням у запис і чи можна нарізати.
     *
     * @return list<array<string, mixed>>
     */
    public function list(Livecast $livecast): array
    {
        $recording = $this->recording($livecast);
        $ready = $recording !== null && $recording->status === BroadcastRecording::READY && ! $recording->audio_only
            && app(ModuleManager::class)->enabled('moments');
        $shift = $recording?->started_at && $livecast->started_at ? (int) $livecast->started_at->diffInSeconds($recording->started_at, false) : 0;

        return array_values(array_map(fn (array $h, int $i) => [
            'index' => $i,
            'at' => (int) $h['at'],
            'label' => (string) $h['label'],
            'score' => (int) ($h['score'] ?? 0),
            'url' => $recording ? '/recordings/'.$recording->id.'?t='.max(0, (int) $h['at'] - $shift) : null,
            'can_cut' => $ready,
        ], $livecast->highlights ?? [], array_keys($livecast->highlights ?? [])));
    }

    /**
     * Нарізати таймкод у «Момент»: 10 с до піку й 35 с після (обрізка — у черзі).
     *
     * @return array{moment: int|null, link: string}
     */
    public function cut(Livecast $livecast, User $user, int $index): array
    {
        $item = ($livecast->highlights ?? [])[$index] ?? null;
        abort_if($item === null, 404);
        $recording = $this->recording($livecast);
        abort_if($recording === null || $recording->status !== BroadcastRecording::READY, 422, 'Запис ефіру ще не готовий — нарізка з’явиться, щойно він збережеться.');
        $shift = $recording->started_at && $livecast->started_at ? (int) $livecast->started_at->diffInSeconds($recording->started_at, false) : 0;
        $at = max(0, (int) $item['at'] - $shift);

        return app(Recordings::class)->cut($recording, $user, (float) max(0, $at - 10), (float) ($at + 35), (string) $item['label']);
    }

    private function recording(Livecast $livecast): ?BroadcastRecording
    {
        return BroadcastRecording::query()->where('kind', BroadcastRecording::LIVECAST)->where('source_id', $livecast->id)->latest('id')->first();
    }

    /**
     * @param  list<array{at: int, label: string, score: int}>  $items
     * @return list<array{at: int, label: string, score: int}>
     */
    private function save(Livecast $livecast, ?BroadcastRecording $recording, array $items): array
    {
        $livecast->forceFill(['highlights' => $items])->save();
        $this->syncMarks($livecast, $recording);

        return $items;
    }

    /** Таймкоди ефіру → автомітки в записі (коли запис з’явився пізніше за таймкоди). */
    public function syncMarks(Livecast $livecast, ?BroadcastRecording $recording = null): void
    {
        $recording ??= $this->recording($livecast);
        $items = $livecast->highlights ?? [];
        if ($recording !== null) {
            BroadcastRecordingMark::query()->where('broadcast_recording_id', $recording->id)->where('auto', true)->delete();
            $shift = $recording->started_at && $livecast->started_at ? (int) $livecast->started_at->diffInSeconds($recording->started_at, false) : 0;
            foreach ($items as $item) {
                $at = $item['at'] - $shift;
                if ($at < 0 || ($recording->duration !== null && $at > $recording->duration)) {
                    continue;
                }
                BroadcastRecordingMark::query()->create([
                    'broadcast_recording_id' => $recording->id,
                    'user_id' => $recording->user_id,
                    'at' => $at,
                    'label' => Str::limit('✨ '.$item['label'], 80, ''),
                    'auto' => true,
                ]);
            }
        }
    }

    /**
     * Назви моментів: ШІ одним запитом; без ключа чи при помилці — найяскравіше повідомлення вікна.
     *
     * @param  list<array{score: int, lines: list<string>}>  $windows
     * @return list<string>
     */
    private function labels(array $windows, Livecast $livecast): array
    {
        $fallback = array_map(fn (array $w) => $this->fallback($w['lines']), $windows);
        if ($windows === [] || ! $this->ai->configured()) {
            return $fallback;
        }
        $prompt = 'Ефір «'.$livecast->title.'»'.($livecast->category ? ' ('.$livecast->category.')' : '').". Ось фрагменти чату в найгарячіші моменти:\n";
        foreach ($windows as $i => $w) {
            $prompt .= "\n#".($i + 1).': '.implode(' | ', array_slice($w['lines'], 0, 8));
        }
        try {
            $answer = $this->ai->complete(
                'Ти — монтажер стрімів. Для кожного фрагмента дай коротку назву моменту (2–6 слів), як заголовок кліпу. '
                .'Відповідай лише JSON-масивом рядків у тому самому порядку, без пояснень.',
                [['role' => 'user', 'content' => $prompt]],
                400,
                task: 'highlights',
            );
        } catch (AiException) {
            return $fallback;
        }
        $json = json_decode((string) Str::of($answer)->after('[')->beforeLast(']')->prepend('[')->append(']'), true);
        if (! is_array($json)) {
            return $fallback;
        }

        return array_map(fn (int $i) => is_string($json[$i] ?? null) && trim($json[$i]) !== '' ? Str::limit(trim($json[$i]), 70, '') : $fallback[$i], array_keys($windows));
    }

    /** @param  list<string>  $lines */
    private function fallback(array $lines): string
    {
        $best = collect($lines)->sortByDesc(fn (string $l) => mb_strlen($l) + 10 * (preg_match_all('/[!?🔥😱💀👏]/u', $l)))->first();

        return $best ? 'Сплеск чату: «'.Str::limit($best, 50, '…').'»' : 'Сплеск чату';
    }
}
