<?php

namespace App\Jobs;

use App\Models\Moment;
use App\Services\Ai\AiException;
use App\Services\Ai\SpeechToText;
use App\Services\Moments\MomentFiles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\Process\Process;

/**
 * «Момент» вертикально для TikTok і Shorts: 1080×1920. Режим «crop» — автообрізка по центру кадру,
 * «fit» — увесь кадр на розмитому тлі. Субтитри — з розшифровки мови (Whisper-сумісний ключ), а без
 * ключа — назва кліпу вгорі. Унизу — посилання на автора в GameCon. Оригінал не змінюється.
 */
class MakeVerticalMoment implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $timeout = 600;

    public function __construct(public int $momentId, public string $mode = 'crop', public bool $subtitles = true) {}

    public function handle(SpeechToText $stt): void
    {
        $moment = Moment::query()->with('user')->find($this->momentId);
        $files = app(MomentFiles::class);
        $in = $moment === null ? null : $files->locate($moment, 'video');
        if ($moment === null || $in === null) {
            $moment?->update(['vertical_status' => 'failed']);

            return;
        }
        $disk = $files->disk($moment);
        $disk->makeDirectory('moments/vertical');
        $out = 'moments/vertical/'.$moment->id.'-'.bin2hex(random_bytes(4)).'.mp4';
        $font = resource_path('fonts/Montserrat-Bold.ttf');
        $host = (string) (parse_url((string) config('app.url'), PHP_URL_HOST) ?: 'gamecon.online');
        $link = $host.'/'.$moment->user->username;

        $base = $this->mode === 'fit'
            ? '[0:v]split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=24:2[bg];'
                .'[b]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2'
            : '[0:v]scale=-2:1920,crop=1080:1920';
        $filters = [$base];
        $srt = $this->subtitles ? $this->srt($stt, $in, $moment->id) : null;
        if ($srt !== null) {
            $filters[] = 'subtitles='.$this->escape($srt).":force_style='FontName=Montserrat,FontSize=13,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=1,Outline=2,Shadow=0,MarginV=56'"
                .':fontsdir='.$this->escape(dirname($font));
        } else {
            $filters[] = 'drawtext=fontfile='.$this->escape($font).":text='".$this->text($moment->title)."':fontsize=54:fontcolor=white:borderw=3:bordercolor=black@0.6:x=(w-text_w)/2:y=160";
        }
        $filters[] = 'drawtext=fontfile='.$this->escape($font).":text='".$this->text($link)."':fontsize=40:fontcolor=white:box=1:boxcolor=black@0.45:boxborderw=18:x=(w-text_w)/2:y=h-220";

        $process = new Process([
            'ffmpeg', '-y', '-i', $in, '-filter_complex', implode(',', $filters),
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
            $disk->path($out),
        ]);
        $process->setTimeout(540)->run();
        if ($srt !== null) {
            @unlink($srt);
        }
        if (! $process->isSuccessful() || ! $disk->exists($out)) {
            Log::warning('moments: vertical failed', ['moment' => $moment->id, 'error' => mb_substr($process->getErrorOutput(), -500)]);
            $moment->update(['vertical_status' => 'failed']);
            $disk->delete($out);

            return;
        }
        if ($moment->vertical_path !== null && $moment->vertical_path !== $out) {
            Storage::disk('public')->delete($moment->vertical_path);
            Storage::disk('local')->delete($moment->vertical_path);
        }
        $moment->update(['vertical_path' => $out, 'vertical_status' => 'ready']);
        // Видимість могли змінити, поки відео готувалося.
        $files->sync($moment);
    }

    /** Субтитри SRT з розшифровки звуку кліпу; без ключа чи мови — null. */
    private function srt(SpeechToText $stt, string $in, int $id): ?string
    {
        if (! $stt->configured()) {
            return null;
        }
        $audio = sys_get_temp_dir().'/moment-'.$id.'-'.bin2hex(random_bytes(3)).'.mp3';
        (new Process(['ffmpeg', '-y', '-i', $in, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', $audio]))->setTimeout(120)->run();
        if (! is_file($audio)) {
            return null;
        }
        try {
            $segments = $stt->segments($audio);
        } catch (AiException) {
            $segments = [];
        } finally {
            @unlink($audio);
        }
        if ($segments === []) {
            return null;
        }
        $lines = [];
        foreach ($segments as $i => $s) {
            $lines[] = ($i + 1)."\n".$this->time($s['start']).' --> '.$this->time($s['end'])."\n".$s['text']."\n";
        }
        $path = sys_get_temp_dir().'/moment-'.$id.'-'.bin2hex(random_bytes(3)).'.srt';
        file_put_contents($path, implode("\n", $lines));

        return $path;
    }

    private function time(float $seconds): string
    {
        $ms = (int) round($seconds * 1000);

        return sprintf('%02d:%02d:%02d,%03d', intdiv($ms, 3600000), intdiv($ms, 60000) % 60, intdiv($ms, 1000) % 60, $ms % 1000);
    }

    /** Шлях у фільтрі ffmpeg: двокрапки й лапки екрануються. */
    private function escape(string $path): string
    {
        return str_replace([':', "'"], ['\\:', "\\'"], $path);
    }

    /** Текст для drawtext: без лапок і двокрапок, що ламають фільтр. */
    private function text(string $text): string
    {
        return str_replace(['\\', "'", ':', '%', ','], ['', '’', '\\:', '\\%', '\\,'], mb_substr($text, 0, 60));
    }
}
