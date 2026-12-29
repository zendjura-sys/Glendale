<?php

namespace App\Http\Controllers\Developer;

use App\Http\Controllers\Controller;
use App\Support\Plugins\Plugins;
use Inertia\Inertia;
use Inertia\Response;

/** /developers/mods — як робити моди до наших ігор. Формат читає сама гра: гілка game, novel/game/modkit.py. */
class ModsPageController extends Controller
{
    public function index(): Response
    {
        app(Plugins::class)->ensure('developers');

        return Inertia::render('developers/mods', [
            'sample' => '/mods/wrong-system/lantern.zip',
            'files' => app(Plugins::class)->on('community_files'),
        ]);
    }
}
