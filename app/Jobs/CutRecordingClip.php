<?php

namespace App\Jobs;

use App\Models\BroadcastRecording;
use App\Models\Moment;
use App\Services\Broadcasts\Recordings;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\Process\Process;

/**
 * «Вирізати момент» із запису ефіру: ffmpeg читає лише потрібний шматок файлу зі сховища
 * (тимчасове посилання, перемотка запитами Range), кладе його в moments/incoming — далі звична
 * обрізка й стиснення ProcessMomentClip. Сам запис не змінюється.
 */
class CutRecordingClip implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $timeout = 600;

    public function __construct(public int $momentId, public int $recordingId, public float $start, public float $end) {}

    public function handle(Recordings $recordings): void
    {
        $moment = Moment::query()->find($this->momentId);
        $recording = BroadcastRecording::query()->find($this->recordingId);
        if ($moment === null) {
            return;
        }
        $url = $recording ? $recordings->mediaUrl($recording) : null;
        if ($url === null) {
            $moment->update(['status' => 'failed']);

            return;
        }
        $disk = Storage::disk('public');
        $disk->makeDirectory('moments/incoming');
        $part = 'moments/incoming/rec-'.$recording->id.'-'.bin2hex(random_bytes(4)).'.mp4';
        $length = max(1.0, min(Moment::MAX_CLIP_SECONDS, $this->end - $this->start));
        $process = new Process(['ffmpeg', '-y', '-ss', (string) max(0.0, $this->start), '-i', $url, '-t', (string) $length, '-c', 'copy', $disk->path($part)]);
        $process->setTimeout(540)->run();
        if (! $process->isSuccessful() || ! $disk->exists($part)) {
            Log::warning('recordings: cut failed', ['recording' => $recording->id, 'error' => mb_substr($process->getErrorOutput(), -500)]);
            $moment->update(['status' => 'failed']);
            $disk->delete($part);

            return;
        }
        ProcessMomentClip::dispatch($moment->id, $part, 0.0, $length);
    }
}
