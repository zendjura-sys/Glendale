<?php

namespace App\Http\Controllers;

use App\Models\GtaServer;
use App\Services\Servers\ServerSlots;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «Сповістити, коли буде місце» на повному сервері. */
class ServerSlotController extends Controller
{
    public function __construct(private readonly ServerSlots $slots) {}

    public function store(Request $request, GtaServer $server): JsonResponse
    {
        app(Plugins::class)->ensure('server_slots');
        $this->slots->wait($server, $request->user());

        return response()->json(['slot' => $this->slots->card($server, $request->user()), 'message' => 'Скажемо, щойно буде місце. Запит діє 3 години.']);
    }

    public function destroy(Request $request, GtaServer $server): JsonResponse
    {
        $this->slots->cancel($server, $request->user());

        return response()->json(['slot' => $this->slots->card($server, $request->user())]);
    }
}
