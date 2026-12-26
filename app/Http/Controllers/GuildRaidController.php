<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\GuildRaid;
use App\Models\User;
use App\Services\Clans\GuildRaids;
use App\Support\UserTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Рейди гільдії: розклад зі слотами, запис, DKP за участь і здобич. */
class GuildRaidController extends Controller
{
    public function __construct(private readonly GuildRaids $raids) {}

    public function index(Request $request, Clan $clan): JsonResponse
    {
        return response()->json($this->raids->state($clan, $this->user($request)));
    }

    public function store(Request $request, Clan $clan): JsonResponse
    {
        /** @var array{title: string, note?: string|null, starts_at: string, tanks: int, healers: int, dps: int, dkp: int} $data */
        $data = $request->validate([
            'title' => ['required', 'string', 'max:80'],
            'note' => ['nullable', 'string', 'max:300'],
            'starts_at' => ['required', 'date', 'after:now', 'before:+60 days'],
            'tanks' => ['required', 'integer', 'min:0', 'max:10'],
            'healers' => ['required', 'integer', 'min:0', 'max:15'],
            'dps' => ['required', 'integer', 'min:0', 'max:40'],
            'dkp' => ['required', 'integer', 'min:0', 'max:1000'],
        ]);
        abort_if($data['tanks'] + $data['healers'] + $data['dps'] === 0, 422, 'Додайте хоча б один слот.');
        $data['starts_at'] = UserTime::parse($data['starts_at'])->toIso8601ZuluString();
        $raid = $this->raids->create($clan, $this->user($request), $data);

        return response()->json(['id' => $raid->id], 201);
    }

    public function signup(Request $request, Clan $clan, GuildRaid $raid): JsonResponse
    {
        $this->own($clan, $raid);
        $data = $request->validate([
            'role' => ['required', 'string', Rule::in(array_keys(GuildRaid::ROLES))],
            'note' => ['nullable', 'string', 'max:120'],
        ]);
        $s = $this->raids->signup($raid, $this->user($request), $data['role'], $data['note'] ?? null);

        return response()->json(['slot' => $s->slot]);
    }

    public function leave(Request $request, Clan $clan, GuildRaid $raid): JsonResponse
    {
        $this->own($clan, $raid);
        $this->raids->leave($raid, $this->user($request));

        return response()->json(['ok' => true]);
    }

    public function complete(Request $request, Clan $clan, GuildRaid $raid): JsonResponse
    {
        $this->own($clan, $raid);
        $data = $request->validate(['attended' => ['present', 'array'], 'attended.*' => ['integer']]);
        $count = $this->raids->complete($raid, $this->user($request), array_values(array_map('intval', $data['attended'])));

        return response()->json(['awarded' => $count]);
    }

    public function loot(Request $request, Clan $clan, GuildRaid $raid): JsonResponse
    {
        $this->own($clan, $raid);
        $data = $request->validate([
            'user_id' => ['required', 'integer'],
            'item' => ['required', 'string', 'max:80'],
            'cost' => ['required', 'integer', 'min:0', 'max:100000'],
        ]);
        $this->raids->loot($raid, $this->user($request), (int) $data['user_id'], $data['item'], (int) $data['cost']);

        return response()->json(['ok' => true]);
    }

    public function cancel(Request $request, Clan $clan, GuildRaid $raid): JsonResponse
    {
        $this->own($clan, $raid);
        $this->raids->cancel($raid, $this->user($request));

        return response()->json(['ok' => true]);
    }

    public function adjust(Request $request, Clan $clan): JsonResponse
    {
        $data = $request->validate([
            'user_id' => ['required', 'integer'],
            'amount' => ['required', 'integer', 'between:-10000,10000', 'not_in:0'],
            'reason' => ['required', 'string', 'max:120'],
        ]);
        $this->raids->adjust($clan, $this->user($request), (int) $data['user_id'], (int) $data['amount'], $data['reason']);

        return response()->json(['ok' => true]);
    }

    private function own(Clan $clan, GuildRaid $raid): void
    {
        abort_unless($raid->clan_id === $clan->id, 404);
        $raid->setRelation('clan', $clan);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_if($user === null, 401);

        return $user;
    }
}
