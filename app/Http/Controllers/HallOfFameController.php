<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\HallOfFame;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Зал слави: сім’ї місяця, чемпіони ліги кланів і сезони власних сімей. */
class HallOfFameController extends Controller
{
    public function __invoke(Request $request, HallOfFame $hall, ModuleManager $modules, Plugins $plugins): Response
    {
        $plugins->ensure('hall_of_fame');
        abort_unless($modules->enabled('families') || $modules->enabled('clans'), 404);
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return Inertia::render('hall-of-fame', $hall->board($user));
    }
}
