<?php

namespace App\Jobs;

use App\Models\BroadcastRecording;
use App\Models\Podcast;
use App\Models\PodcastEpisode;
use App\Services\System\S3Storage;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Запис голосової кімнати готовий: спільний файл — випуском у подкаст автора «Записи кімнат»
 * (створюється сам). Доріжки кожного лишаються у сховищі — їх видно в записах для монтажу.
 */
class ImportRoomRecording implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $timeout = 600;

    public function __construct(public int $recordingId) {}

    public function handle(S3Storage $storage): void
    {
        $recording = BroadcastRecording::query()->find($this->recordingId);
        if ($recording === null || $recording->kind !== BroadcastRecording::VOICE || $recording->file_key === null || $recording->podcast_episode_id !== null) {
            return;
        }
        $disk = Storage::disk('public');
        $path = 'podcasts/rooms/'.$recording->id.'-'.Str::lower(Str::random(6)).'.ogg';
        $disk->makeDirectory('podcasts/rooms');
        try {
            $response = Http::timeout(300)->sink($disk->path($path))->get($storage->presignGet($recording->file_key, 900));
        } catch (\Throwable $e) {
            Log::warning('voice: room recording import failed', ['recording' => $recording->id, 'error' => $e->getMessage()]);

            return;
        }
        if (! $response->successful() || ! $disk->exists($path)) {
            $disk->delete($path);

            return;
        }
        $podcast = Podcast::query()->firstOrCreate(
            ['user_id' => $recording->user_id, 'title' => 'Записи кімнат'],
            ['description' => 'Розмови з голосових кімнат GameCon.', 'category' => 'talk'],
        );
        $episode = PodcastEpisode::query()->create([
            'podcast_id' => $podcast->id,
            'title' => Str::limit($recording->title.' · '.$recording->started_at?->timezone('Europe/Kyiv')->format('d.m H:i'), 150, ''),
            'description' => 'Окремі доріжки учасників: '.BroadcastRecording::query()->where('kind', BroadcastRecording::VOICE_TRACK)
                ->where('source_id', $recording->source_id)->where('started_at', $recording->started_at)->count().'.',
            'audio_path' => $path,
            'duration' => (int) ($recording->duration ?? 0),
        ]);
        $recording->update(['podcast_episode_id' => $episode->id]);
    }
}
