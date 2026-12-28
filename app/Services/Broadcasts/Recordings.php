<?php

namespace App\Services\Broadcasts;

use App\Jobs\CutRecordingClip;
use App\Jobs\MakeRecordingCaptions;
use App\Models\BroadcastRecording;
use App\Models\BroadcastRecordingMark;
use App\Models\Livecast;
use App\Models\Moment;
use App\Models\User;
use App\Services\System\S3Storage;
use App\Services\Voice\LiveKit;
use App\Services\Voice\RoomLive;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Записи ефірів (VOD). Ведучий вмикає «Записувати ефір» на старті → рядок «pending»; коли ведучий
 * заходить у кімнату з правом публікації, LiveKit Egress починає запис (RoomComposite: відео для
 * LiveCast, лише звук для GameCast) у S3-сховище з налаштувань (те саме, що для копій бази).
 * Кінець ефіру зупиняє запис, вебхук egress_ended позначає файл готовим.
 * Автоматика записів не видаляє — лише власник кнопкою.
 */
class Recordings
{
    public function __construct(
        private readonly LiveKit $livekit,
        private readonly S3Storage $storage,
    ) {}

    /** Записувати можна: функція увімкнена, є LiveKit і сховище. */
    public function available(): bool
    {
        return app(Plugins::class)->on('broadcast_recordings') && $this->livekit->configured() && $this->storage->configured();
    }

    /** Ведучий попросив записати ефір. Без сховища — просто не пишемо (ефір іде як завжди). */
    public function request(User $host, string $kind, int $sourceId, string $title, bool $audioOnly): ?BroadcastRecording
    {
        if (! $this->available()) {
            return null;
        }

        return BroadcastRecording::query()->firstOrCreate(
            ['kind' => $kind, 'source_id' => $sourceId, 'status' => BroadcastRecording::PENDING],
            ['user_id' => $host->id, 'title' => Str::limit($title, 120, ''), 'audio_only' => $audioOnly],
        );
    }

    /** Ведучий у кімнаті — запускаємо Egress для запитаного запису (повторно, якщо минулого разу не вдалося). */
    public function kick(string $kind, int $sourceId): void
    {
        $recording = BroadcastRecording::query()->where('kind', $kind)->where('source_id', $sourceId)
            ->where('status', BroadcastRecording::PENDING)->whereNull('egress_id')->first();
        if ($recording === null || ! $this->livekit->configured() || ! $this->storage->configured()) {
            return;
        }
        $key = $this->storage->prefix().'recordings/'.$recording->kind.'-'.$recording->source_id.'-'.$recording->id.'-'.Str::lower(Str::random(6))
            .($recording->audio_only ? '.ogg' : '.mp4');
        $egress = $this->livekit->startRecording($recording->room(), $key, $this->storage->egressConfig(), $recording->audio_only);
        if ($egress === null) {
            return;
        }
        $recording->update(['egress_id' => $egress, 'status' => BroadcastRecording::RECORDING, 'file_key' => $key, 'started_at' => now()]);
    }

    /** Ефір завершився: зупиняємо запис; запит, що так і не почався, — «не вдалося». */
    public function stop(string $kind, int $sourceId): void
    {
        $items = BroadcastRecording::query()->where('kind', $kind)->where('source_id', $sourceId)
            ->whereIn('status', [BroadcastRecording::PENDING, BroadcastRecording::RECORDING])->get();
        foreach ($items as $recording) {
            if ($recording->egress_id !== null) {
                $this->livekit->stopEgress($recording->egress_id);
                $recording->update(['ended_at' => now()]);
            } else {
                $recording->update(['status' => BroadcastRecording::FAILED, 'error' => 'Запис не почався: ведучий не вийшов в ефір.', 'ended_at' => now()]);
            }
        }
    }

    /**
     * Подія Egress з вебхука LiveKit (egress_started / egress_updated / egress_ended).
     *
     * @param  array<string, mixed>  $event
     */
    public function webhook(array $event): void
    {
        $info = $event['egressInfo'] ?? $event['egress_info'] ?? null;
        if (! is_array($info)) {
            return;
        }
        $id = $info['egressId'] ?? $info['egress_id'] ?? null;
        $recording = is_string($id) ? BroadcastRecording::query()->where('egress_id', $id)->first() : null;
        if ($recording === null || $recording->status === BroadcastRecording::READY) {
            return;
        }
        $status = (string) ($info['status'] ?? '');
        if (($event['event'] ?? '') !== 'egress_ended' && ! in_array($status, ['EGRESS_COMPLETE', 'EGRESS_FAILED', 'EGRESS_ABORTED', 'EGRESS_LIMIT_REACHED'], true)) {
            return;
        }
        $file = $info['fileResults'][0] ?? $info['file_results'][0] ?? $info['file'] ?? [];
        $file = is_array($file) ? $file : [];
        $ok = in_array($status, ['EGRESS_COMPLETE', 'EGRESS_LIMIT_REACHED'], true) || ($status === '' && $file !== []);
        if (! $ok) {
            $recording->update([
                'status' => BroadcastRecording::FAILED,
                'error' => Str::limit((string) ($info['error'] ?? 'Сервер запису повідомив про помилку.'), 250, ''),
                'ended_at' => $recording->ended_at ?? now(),
            ]);

            return;
        }
        $filename = $file['filename'] ?? null;
        $recording->update([
            'status' => BroadcastRecording::READY,
            'file_key' => is_string($filename) && $filename !== '' ? ltrim($filename, '/') : $recording->file_key,
            // Тривалість у LiveKit — наносекунди (рядком у protojson).
            'duration' => isset($file['duration']) ? (int) round(((float) $file['duration']) / 1e9) : null,
            'size' => isset($file['size']) ? (int) $file['size'] : null,
            'ended_at' => $recording->ended_at ?? now(),
            'error' => null,
        ]);
        // Запис кімнати — у подкасти; запис ефіру — субтитри (і пошук по них).
        if ($recording->kind === BroadcastRecording::VOICE) {
            app(RoomLive::class)->recordingReady($recording);
        } elseif (in_array($recording->kind, [BroadcastRecording::LIVECAST, BroadcastRecording::SHOW], true) && app(Plugins::class)->onForSite('live_captions')) {
            MakeRecordingCaptions::dispatch($recording->id);
        }
        // ШІ-таймкоди ефіру, знайдені раніше за запис, — мітками в запис.
        if ($recording->kind === BroadcastRecording::LIVECAST) {
            $livecast = Livecast::query()->find($recording->source_id);
            if ($livecast instanceof Livecast && $livecast->highlights !== null) {
                app(StreamHighlights::class)->syncMarks($livecast, $recording);
            }
        }
    }

    /** Чи пишеться/запитано запис цього ефіру — для бейджа «REC». */
    public function isRecording(string $kind, int $sourceId): bool
    {
        return BroadcastRecording::query()->where('kind', $kind)->where('source_id', $sourceId)
            ->whereIn('status', [BroadcastRecording::PENDING, BroadcastRecording::RECORDING])->exists();
    }

    /**
     * Готові записи розділу (LiveCast або GameCast) чи ведучого.
     *
     * @return list<array<string, mixed>>
     */
    public function list(?string $kind = null, ?int $userId = null, ?User $viewer = null, int $limit = 30): array
    {
        // Розділ вимкнено — його записи не відкриються, тож і в списку їх немає.
        $plugins = app(Plugins::class);
        $kinds = array_keys(array_filter([
            BroadcastRecording::LIVECAST => $plugins->on('livecast'),
            BroadcastRecording::SHOW => $plugins->on('live_shows'),
        ]));
        $query = BroadcastRecording::query()->with('user')->whereIn('kind', $kinds)->latest('id')->limit($limit);
        if ($kind !== null) {
            $query->where('kind', $kind);
        }
        if ($userId !== null) {
            $query->where('user_id', $userId);
        }
        // Власник бачить і ті, що ще пишуться чи не вдалися; інші — лише готові.
        if ($viewer === null || $viewer->id !== $userId) {
            $query->where('status', BroadcastRecording::READY);
        }

        return array_values($query->get()->map(fn (BroadcastRecording $r) => $this->card($r, $viewer))->all());
    }

    /** @return array<string, mixed> */
    public function card(BroadcastRecording $recording, ?User $viewer = null): array
    {
        return [
            'id' => $recording->id,
            'kind' => $recording->kind,
            'source_id' => $recording->source_id,
            'title' => $recording->title,
            'audio_only' => $recording->audio_only,
            'status' => $recording->status,
            'error' => $recording->status === BroadcastRecording::FAILED ? $recording->error : null,
            'duration' => $recording->duration,
            'size' => $recording->size,
            'views' => $recording->views,
            'created_at' => $recording->created_at?->toIso8601String(),
            'ended_at' => $recording->ended_at?->toIso8601String(),
            'url' => '/recordings/'.$recording->id,
            'mine' => $viewer !== null && $viewer->id === $recording->user_id,
            'host' => $recording->user?->toCard(),
        ];
    }

    /**
     * Сторінка запису: плеєр (тимчасове посилання на файл), мітки.
     *
     * @return array<string, mixed>
     */
    public function page(BroadcastRecording $recording, ?User $viewer): array
    {
        $mine = $viewer !== null && $viewer->id === $recording->user_id;
        abort_unless($recording->status === BroadcastRecording::READY || $mine || (bool) $viewer?->isStaff(), 404);
        if ($recording->status === BroadcastRecording::READY && ! $mine) {
            $recording->increment('views');
        }

        return [
            'recording' => $this->card($recording->loadMissing('user'), $viewer),
            'media' => $this->mediaUrl($recording),
            'marks' => $recording->marks()->with('user')->get()->map(fn (BroadcastRecordingMark $m) => $this->mark($m, $recording, $viewer))->all(),
            'can_mark' => $viewer !== null && $recording->status === BroadcastRecording::READY,
            'can_cut' => $viewer !== null && $recording->status === BroadcastRecording::READY && ! $recording->audio_only
                && app(ModuleManager::class)->enabled('moments'),
            'max_clip' => Moment::MAX_CLIP_SECONDS,
        ];
    }

    public function mediaUrl(BroadcastRecording $recording): ?string
    {
        if ($recording->status !== BroadcastRecording::READY || $recording->file_key === null || ! $this->storage->configured()) {
            return null;
        }

        return $this->storage->presignGet($recording->file_key, 6 * 3600);
    }

    public function addMark(BroadcastRecording $recording, User $user, int $at, string $label): BroadcastRecordingMark
    {
        abort_unless($recording->status === BroadcastRecording::READY, 422, 'Запис ще не готовий.');
        abort_if($recording->duration !== null && $at > $recording->duration, 422, 'Мітка поза межами запису.');
        abort_if(
            BroadcastRecordingMark::query()->where('broadcast_recording_id', $recording->id)->where('user_id', $user->id)->count() >= 50,
            422,
            'Можна поставити щонайбільше 50 міток на запис.',
        );

        return BroadcastRecordingMark::query()->create([
            'broadcast_recording_id' => $recording->id,
            'user_id' => $user->id,
            'at' => $at,
            'label' => Str::limit(trim($label), 80, ''),
        ]);
    }

    /** Мітку прибирає її автор або власник запису. */
    public function deleteMark(BroadcastRecording $recording, BroadcastRecordingMark $mark, User $user): void
    {
        abort_unless($mark->broadcast_recording_id === $recording->id, 404);
        abort_unless($mark->user_id === $user->id || $recording->user_id === $user->id || $user->isStaff(), 403);
        $mark->delete();
    }

    /**
     * «Вирізати момент»: відео — новий Момент (обрізка й стиснення у черзі, до 90 с);
     * для звукових записів — лише посилання з таймкодом.
     *
     * @return array{moment: int|null, link: string}
     */
    public function cut(BroadcastRecording $recording, User $user, float $start, float $end, string $title): array
    {
        abort_unless($recording->status === BroadcastRecording::READY, 422, 'Запис ще не готовий.');
        abort_if($end - $start > Moment::MAX_CLIP_SECONDS + 0.5, 422, 'Момент — до '.Moment::MAX_CLIP_SECONDS.' секунд.');
        abort_if($recording->duration !== null && $start >= $recording->duration, 422, 'Початок поза межами запису.');
        $link = '/recordings/'.$recording->id.'?t='.(int) floor($start);
        if ($recording->audio_only || ! app(ModuleManager::class)->enabled('moments')) {
            return ['moment' => null, 'link' => $link];
        }
        $moment = Moment::query()->create([
            'user_id' => $user->id,
            'provider' => 'upload',
            'external_id' => (string) Str::uuid(),
            'url' => '',
            'embed_url' => null,
            'title' => Str::limit(trim($title), 140, ''),
            'thumbnail' => null,
            'status' => 'processing',
        ]);
        CutRecordingClip::dispatch($moment->id, $recording->id, $start, $end);

        return ['moment' => $moment->id, 'link' => $link];
    }

    /** Видалення власником: файл у сховищі, мітки й сам запис. */
    public function delete(BroadcastRecording $recording, User $user): void
    {
        abort_unless($recording->user_id === $user->id || $user->isStaff(), 403, 'Видалити запис може лише його власник.');
        if ($recording->status === BroadcastRecording::RECORDING && $recording->egress_id !== null) {
            $this->livekit->stopEgress($recording->egress_id);
        }
        if ($recording->file_key !== null && $this->storage->configured()) {
            try {
                $this->storage->delete($recording->file_key);
            } catch (RuntimeException|ConnectionException $e) {
                Log::warning('recordings: file delete failed', ['recording' => $recording->id, 'error' => $e->getMessage()]);
            }
        }
        $recording->delete();
    }

    /** @return array<string, mixed> */
    private function mark(BroadcastRecordingMark $mark, BroadcastRecording $recording, ?User $viewer): array
    {
        return [
            'id' => $mark->id,
            'at' => $mark->at,
            'label' => $mark->label,
            'user' => $mark->user ? ['id' => $mark->user->id, 'name' => $mark->user->name, 'username' => $mark->user->username] : null,
            'host' => $mark->user_id === $recording->user_id,
            'auto' => $mark->auto,
            'can_delete' => $viewer !== null && ($viewer->id === $mark->user_id || $viewer->id === $recording->user_id),
        ];
    }
}
