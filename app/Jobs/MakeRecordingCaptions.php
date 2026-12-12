<?php

namespace App\Jobs;

use App\Models\BroadcastRecording;
use App\Services\Ai\AiException;
use App\Services\Ai\SpeechToText;
use App\Services\System\S3Storage;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Symfony\Component\Process\Process;

/**
 * Субтитри для запису ефіру: звук (16 кГц моно, до 25 МБ) — у розшифровку; фрази з таймкодами —
 * у `captions`. З них же працює пошук по записах.
 */
class MakeRecordingCaptions implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $timeout = 900;

    public function __construct(public int $recordingId) {}

    public function handle(SpeechToText $stt, S3Storage $storage): void
    {
        $recording = BroadcastRecording::query()->find($this->recordingId);
        if ($recording === null || $recording->status !== BroadcastRecording::READY || $recording->file_key === null || $recording->captions !== null || ! $stt->configured()) {
            return;
        }
        $out = sys_get_temp_dir().'/rec-captions-'.$recording->id.'.mp3';
        // ffmpeg читає файл прямо за підписаним посиланням; 32 кбіт/с моно — ~2 години в 25 МБ.
        $process = new Process(['ffmpeg', '-y', '-i', $storage->presignGet($recording->file_key, 1800), '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', '-t', '6600', $out]);
        $process->setTimeout(840)->run();
        if (! $process->isSuccessful() || ! is_file($out)) {
            Log::warning('recordings: captions audio failed', ['recording' => $recording->id, 'error' => mb_substr($process->getErrorOutput(), -300)]);
            @unlink($out);

            return;
        }
        try {
            $segments = $stt->segments($out);
        } catch (AiException $e) {
            Log::warning('recordings: captions failed', ['recording' => $recording->id, 'error' => $e->getMessage()]);
            $segments = null;
        } finally {
            @unlink($out);
        }
        if ($segments !== null) {
            $recording->update(['captions' => array_map(fn (array $s) => ['start' => round($s['start'], 1), 'end' => round($s['end'], 1), 'text' => $s['text']], $segments)]);
        }
    }
}
