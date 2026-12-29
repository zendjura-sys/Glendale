<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\GtaServer;
use App\Models\VoiceGuest;
use App\Models\VoiceGuestLink;
use App\Models\VoiceRoom;
use App\Services\Antispam\HumanCheck;
use App\Services\Voice\VoiceGuests;
use App\Services\Voice\VoiceRooms;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/** Гість у голосовій (T118): посилання господаря й сторінка входу для людини без акаунта. */
class VoiceGuestController extends Controller
{
    public function __construct(private readonly VoiceGuests $guests, private readonly VoiceRooms $rooms) {}

    public function store(Request $request, VoiceRoom $room): JsonResponse
    {
        $this->authorizeHost($request, $room);
        $link = $this->guests->open($room, $request->user());

        return response()->json(['url' => VoiceGuests::url($link), 'expires_at' => $link->expires_at->toIso8601String()]);
    }

    public function destroy(Request $request, VoiceRoom $room): JsonResponse
    {
        $this->authorizeHost($request, $room);
        $this->guests->close($room, $request->user());

        return response()->json($this->rooms->state($this->rooms->ownerOf($room), $request->user()));
    }

    public function kick(Request $request, VoiceRoom $room, VoiceGuest $guest): JsonResponse
    {
        $this->authorizeHost($request, $room);
        abort_unless($guest->voice_room_id === $room->id, 404);
        $this->guests->kick($room, $guest, $request->user());

        return response()->json($this->rooms->state($this->rooms->ownerOf($room), $request->user()));
    }

    public function show(Request $request, string $token): Response
    {
        app(Plugins::class)->ensure(VoiceGuests::PLUGIN);
        $link = $this->find($token);
        $refusal = $this->guests->refusal($link, $request);
        $room = $link?->room;
        $owner = $refusal === null && $room instanceof VoiceRoom ? $this->rooms->ownerOf($room) : null;

        $response = Inertia::render('join/voice-guest', [
            'token' => $token,
            // Не чинне посилання не розповідає, куди воно вело.
            'room' => $owner === null ? null : [
                'name' => $room->name,
                'place' => $owner instanceof Family || $owner instanceof Community || $owner instanceof Clan || $owner instanceof GtaServer ? $owner->name : null,
                'host' => $link->host?->name,
                'stage' => $room->is_stage,
                'quiet' => (bool) $room->is_quiet,
                'expires_at' => $link->expires_at->toIso8601String(),
            ],
            'refusal' => $refusal,
        ])->toResponse($request);
        $response->headers->set('X-Robots-Tag', 'noindex, nofollow');
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }

    public function join(Request $request, string $token, HumanCheck $human): JsonResponse
    {
        app(Plugins::class)->ensure(VoiceGuests::PLUGIN);
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:24', 'regex:/^[\p{L}\p{N} _.\-]+$/u'],
            'human' => ['nullable', 'string', 'max:200'],
        ], ['name.regex' => 'Ім’я — лише літери, цифри, пробіл, «_», «.» і «-».']);
        $name = trim(preg_replace('/\s+/u', ' ', $data['name']) ?? '');
        if (mb_strlen($name) < 2) {
            throw ValidationException::withMessages(['name' => 'Напишіть ім’я, щоб вас упізнали.']);
        }
        $link = $this->find($token);
        $refusal = $this->guests->refusal($link, $request);
        abort_if($refusal !== null || $link === null, 403, (string) $refusal);
        if ($human->enabled() && ! $human->passes($data['human'] ?? null)) {
            throw ValidationException::withMessages(['human' => 'Не вдалося перевірити браузер. Оновіть сторінку й спробуйте ще раз.']);
        }

        return response()->json($this->guests->join($link, $name, $request));
    }

    private function find(string $token): ?VoiceGuestLink
    {
        return VoiceGuestLink::query()->with(['room', 'host'])->where('token', $token)->first();
    }

    private function authorizeHost(Request $request, VoiceRoom $room): void
    {
        app(Plugins::class)->ensure(VoiceGuests::PLUGIN);
        abort_unless($this->guests->canInvite($request->user(), $room), 403, 'Кликати гостей може лише той, хто керує кімнатою.');
    }
}
