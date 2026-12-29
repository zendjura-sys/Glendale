<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\ClanLeagueMatch;
use App\Services\Clans\ClanFollows;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Підписка на кіберкоманди: стежити за кланом, розклад і результати, обговорення матчу. */
class ClanFollowController extends Controller
{
    public function __construct(private readonly ClanFollows $follows) {}

    public function toggle(Request $request, Clan $clan): RedirectResponse
    {
        app(Plugins::class)->ensure('clan_follow');
        $on = $this->follows->toggle($clan, $request->user());
        Inertia::flash('toast', ['type' => 'success', 'message' => $on ? 'Ви стежите за командою: розклад, результати й нагадування перед грою.' : 'Більше не стежите за командою.']);

        return back();
    }

    public function index(Request $request): Response
    {
        app(Plugins::class)->ensure('clan_follow');

        return Inertia::render('clans/following', $this->follows->feed($request->user()));
    }

    public function comments(ClanLeagueMatch $match): JsonResponse
    {
        app(Plugins::class)->ensure('clan_follow');

        return response()->json(['comments' => $this->follows->comments($match)]);
    }

    public function comment(Request $request, ClanLeagueMatch $match): JsonResponse
    {
        app(Plugins::class)->ensure('clan_follow');
        $data = $request->validate(['body' => ['required', 'string', 'min:1', 'max:500']]);
        $this->follows->comment($match, $request->user(), $data['body']);

        return response()->json(['comments' => $this->follows->comments($match)]);
    }
}
