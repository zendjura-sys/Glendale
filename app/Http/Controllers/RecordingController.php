<?php

namespace App\Http\Controllers;

use App\Models\BroadcastRecording;
use App\Models\BroadcastRecordingMark;
use App\Services\Broadcasts\Recordings;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Записи ефірів (VOD) LiveCast і GameCast: список, сторінка з плеєром, таймкоди,
 * «Вирізати момент», видалення власником.
 */
class RecordingController extends Controller
{
    public function __construct(private readonly Recordings $recordings) {}

    /** Список: ?kind=livecast|show (розділ), ?user=id (профіль ведучого). */
    public function index(Request $request): JsonResponse
    {
        $this->ensure();
        $data = $request->validate([
            'kind' => ['nullable', Rule::in([BroadcastRecording::LIVECAST, BroadcastRecording::SHOW])],
            'user' => ['nullable', 'integer', 'min:1'],
        ]);
        $kind = $data['kind'] ?? null;
        if ($kind !== null) {
            $this->ensureSection($kind);
        }

        return response()->json([
            'recordings' => $this->recordings->list($kind, isset($data['user']) ? (int) $data['user'] : null, $request->user()),
            'available' => $this->recordings->available(),
        ]);
    }

    public function show(Request $request, BroadcastRecording $recording): Response|JsonResponse
    {
        $this->ensure();
        $this->ensureSection($recording->kind);
        $data = $this->recordings->page($recording, $request->user());

        return $request->expectsJson() ? response()->json($data) : Inertia::render('recordings/show', $data);
    }

    /** Файл запису: тимчасове посилання сховища (JSON для застосунків, переадресація для браузера). */
    public function media(Request $request, BroadcastRecording $recording): RedirectResponse|JsonResponse
    {
        $this->ensure();
        $this->ensureSection($recording->kind);
        abort_unless($recording->status === BroadcastRecording::READY || $recording->user_id === $request->user()->id, 404);
        $url = $this->recordings->mediaUrl($recording);
        abort_if($url === null, 404, 'Файл запису недоступний.');

        return $request->expectsJson() ? response()->json(['url' => $url]) : redirect()->away($url);
    }

    public function mark(Request $request, BroadcastRecording $recording): JsonResponse
    {
        $this->ensure();
        $this->ensureSection($recording->kind);
        $data = $request->validate([
            'at' => ['required', 'integer', 'min:0', 'max:86400'],
            'label' => ['required', 'string', 'min:1', 'max:80'],
        ]);
        $this->recordings->addMark($recording, $request->user(), (int) $data['at'], $data['label']);

        return response()->json($this->recordings->page($recording, $request->user()), 201);
    }

    public function unmark(Request $request, BroadcastRecording $recording, BroadcastRecordingMark $mark): JsonResponse
    {
        $this->ensure();
        $this->recordings->deleteMark($recording, $mark, $request->user());

        return response()->json($this->recordings->page($recording, $request->user()));
    }

    /** «Вирізати момент»: відео → новий Момент (до 90 с), звук → посилання з таймкодом. */
    public function cut(Request $request, BroadcastRecording $recording): JsonResponse
    {
        $this->ensure();
        $this->ensureSection($recording->kind);
        $data = $request->validate([
            'start' => ['required', 'numeric', 'min:0'],
            'end' => ['required', 'numeric', 'gt:start'],
            'title' => ['required', 'string', 'min:2', 'max:140'],
        ]);
        $result = $this->recordings->cut($recording, $request->user(), (float) $data['start'], (float) $data['end'], $data['title']);

        return response()->json([
            ...$result,
            'message' => $result['moment'] !== null
                ? 'Момент вирізаємо — за хвилину з’явиться в Моментах.'
                : 'Посилання на цей момент скопійовано.',
        ], 201);
    }

    /** Видалити запис може лише власник (або персонал — із записом у журнал). */
    public function destroy(Request $request, BroadcastRecording $recording): JsonResponse
    {
        $this->ensure();
        $user = $request->user();
        $owner = $recording->user_id === $user->id;
        $this->recordings->delete($recording, $user);
        if (! $owner) {
            Log::info('admin: recording.delete', ['recording' => $recording->id, 'owner' => $recording->user_id, 'by' => $user->id]);
        }

        return response()->json(['ok' => true]);
    }

    private function ensure(): void
    {
        app(Plugins::class)->ensure('broadcast_recordings');
    }

    /** Запис LiveCast — лише з увімкненим LiveCast, GameCast — з GameCast. */
    private function ensureSection(string $kind): void
    {
        app(Plugins::class)->ensure($kind === BroadcastRecording::SHOW ? 'live_shows' : 'livecast');
    }
}
