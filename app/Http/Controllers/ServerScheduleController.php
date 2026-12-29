<?php

namespace App\Http\Controllers;

use App\Models\GtaServer;
use App\Models\ServerSchedule;
use App\Models\User;
use App\Services\Servers\ServerSchedules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Рестарти й вайпи сервера за планом і згода на нагадування. */
class ServerScheduleController extends Controller
{
    public function __construct(private readonly ServerSchedules $schedules) {}

    public function store(Request $request, GtaServer $server): JsonResponse
    {
        $this->schedules->add($server, $this->user($request), $this->data($request));

        return $this->card($request, $server, 201);
    }

    public function update(Request $request, GtaServer $server, ServerSchedule $schedule): JsonResponse
    {
        $this->schedules->move($server, $schedule, $this->user($request), $this->data($request));

        return $this->card($request, $server);
    }

    public function destroy(Request $request, GtaServer $server, ServerSchedule $schedule): JsonResponse
    {
        $this->schedules->cancel($server, $schedule, $this->user($request));

        return $this->card($request, $server);
    }

    public function alerts(Request $request, GtaServer $server): JsonResponse
    {
        $this->schedules->setAlerts($server, $this->user($request), (bool) $request->validate(['on' => ['required', 'boolean']])['on']);

        return $this->card($request, $server);
    }

    private function card(Request $request, GtaServer $server, int $status = 200): JsonResponse
    {
        return response()->json(['schedule' => $this->schedules->card($server, $this->user($request))], $status);
    }

    /**
     * @return array{kind: string, repeats: string, at: string, note?: string|null}
     */
    private function data(Request $request): array
    {
        /** @var array{kind: string, repeats: string, at: string, note?: string|null} */
        return $request->validate([
            'kind' => ['required', Rule::in(ServerSchedule::KINDS)],
            'repeats' => ['required', Rule::in(ServerSchedule::REPEATS)],
            'at' => ['required', 'date'],
            'note' => ['nullable', 'string', 'max:140'],
        ]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_if($user === null, 401);

        return $user;
    }
}
