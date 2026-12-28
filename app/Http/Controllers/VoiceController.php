<?php

namespace App\Http\Controllers;

use App\Models\Call;
use App\Models\User;
use App\Models\VoiceRoom;
use App\Services\Broadcasts\Recordings;
use App\Services\Voice\Calls;
use App\Services\Voice\LiveKit;
use App\Services\Voice\VoiceRooms;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

/**
 * Голосові кімнати для сайту й застосунку (JSON): список, вхід, керування.
 */
class VoiceController extends Controller
{
    public function __construct(
        private readonly VoiceRooms $voice,
        private readonly LiveKit $livekit,
    ) {}

    public function index(Request $request, string $type, int $id): JsonResponse
    {
        $owner = $this->voice->owner($type, $id);
        abort_unless($this->voice->canJoin($request->user(), $owner) || $this->voice->canManage($request->user(), $owner), 403, 'Голосові кімнати — лише для учасників.');

        return response()->json($this->voice->state($owner, $request->user()));
    }

    public function store(Request $request, string $type, int $id): JsonResponse
    {
        $owner = $this->voice->owner($type, $id);
        abort_unless($this->voice->canManage($request->user(), $owner), 403, 'Недостатньо прав, щоб керувати голосовими кімнатами.');
        $data = $request->validate(['name' => ['required', 'string', 'max:60']]);

        $this->voice->create($owner, $request->user(), trim($data['name']));

        return response()->json($this->voice->state($owner, $request->user()), 201);
    }

    public function update(Request $request, VoiceRoom $room): JsonResponse
    {
        $owner = $this->voice->ownerOf($room);
        abort_unless($this->voice->canManage($request->user(), $owner), 403, 'Недостатньо прав, щоб керувати голосовими кімнатами.');
        $data = $request->validate(['name' => ['nullable', 'string', 'max:60'], 'stage' => ['nullable', 'boolean'], 'quiet' => ['nullable', 'boolean'], 'join_sounds' => ['nullable', 'boolean']]);

        if (isset($data['name']) && trim($data['name']) !== '') {
            $this->voice->rename($room, trim($data['name']));
        }
        if (array_key_exists('stage', $data) && $data['stage'] !== null) {
            app(Plugins::class)->ensure('voice_stage');
            $this->voice->setStage($room, (bool) $data['stage']);
            Log::info('voice: stage', ['room' => $room->id, 'stage' => (bool) $data['stage'], 'by' => $request->user()->id]);
        }
        // «Тиха кімната»: лише текст і рація (PTT), без відкритого мікрофона.
        if (array_key_exists('quiet', $data) && $data['quiet'] !== null) {
            app(Plugins::class)->ensure('voice_quiet');
            $room->update(['is_quiet' => (bool) $data['quiet']]);
            Log::info('voice: quiet', ['room' => $room->id, 'quiet' => (bool) $data['quiet'], 'by' => $request->user()->id]);
        }
        if (isset($data['join_sounds'])) {
            app(Plugins::class)->ensure('voice_join_sound');
            $room->update(['join_sounds_off' => ! $data['join_sounds']]);
            Log::info('voice: join sounds', ['room' => $room->id, 'on' => (bool) $data['join_sounds'], 'by' => $request->user()->id]);
        }

        return response()->json($this->voice->state($owner, $request->user()));
    }

    public function destroy(Request $request, VoiceRoom $room): JsonResponse
    {
        $owner = $this->voice->ownerOf($room);
        abort_unless($this->voice->canManage($request->user(), $owner), 403, 'Недостатньо прав, щоб керувати голосовими кімнатами.');

        $this->voice->delete($room);

        return response()->json($this->voice->state($owner, $request->user()));
    }

    public function join(Request $request, VoiceRoom $room): JsonResponse
    {
        $owner = $this->voice->ownerOf($room);
        abort_unless($this->voice->canJoin($request->user(), $owner), 403, 'Голосові кімнати — лише для учасників.');
        abort_unless($this->voice->canEnter($request->user(), $room, $owner), 403, 'Ця кімната закрита для вашого рангу.');
        abort_unless($this->livekit->configured(), 503, 'Голосові кімнати ще не налаштовані адміністратором.');

        return response()->json($this->voice->join($room, $request->user()));
    }

    public function moderate(Request $request, VoiceRoom $room, User $user): JsonResponse
    {
        $owner = $this->voice->ownerOf($room);
        abort_unless($this->voice->canManage($request->user(), $owner), 403, 'Недостатньо прав, щоб керувати голосовими кімнатами.');
        $data = $request->validate(['action' => ['required', Rule::in(['mute', 'unmute', 'kick', 'speaker', 'listener'])]]);

        match ((string) $data['action']) {
            'mute' => $this->voice->mute($room, $user, true),
            'unmute' => $this->voice->mute($room, $user, false),
            'speaker' => $this->voice->speaker($room, $user, true),
            'listener' => $this->voice->speaker($room, $user, false),
            default => $this->voice->kick($room, $user),
        };

        return response()->json($this->voice->state($owner, $request->user()));
    }

    /** Слухач на «сцені» піднімає чи опускає руку. */
    public function hand(Request $request, VoiceRoom $room): JsonResponse
    {
        app(Plugins::class)->ensure('voice_stage');
        $data = $request->validate(['raised' => ['required', 'boolean']]);
        $this->voice->hand($room, $request->user(), (bool) $data['raised']);

        return response()->json($this->voice->state($this->voice->ownerOf($room), $request->user()));
    }

    /** Вебхук LiveKit: хто зайшов і вийшов. Без сесії — справжність перевіряє підпис. */
    public function webhook(Request $request, Calls $calls): JsonResponse
    {
        $event = $this->livekit->webhook($request->getContent(), $request->header('Authorization'));
        abort_if($event === null, 401);

        // Записи ефірів (LiveKit Egress): egress_started / egress_updated / egress_ended.
        if (str_starts_with((string) ($event['event'] ?? ''), 'egress_')) {
            app(Recordings::class)->webhook($event);

            return response()->json(['ok' => true]);
        }

        // Кімнати дзвінків (call-{id}) і голосові кімнати сімей та спільнот (gc-{id}) — один вебхук LiveKit.
        $callId = Call::idFromLivekit((string) ($event['room']['name'] ?? ''));
        if ($callId !== null) {
            $call = Call::query()->find($callId);
            if ($call) {
                $calls->webhook($call, $event);
            }

            return response()->json(['ok' => true]);
        }

        $this->voice->webhook($event);

        return response()->json(['ok' => true]);
    }
}
