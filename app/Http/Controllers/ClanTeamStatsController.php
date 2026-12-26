<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\User;
use App\Services\Clans\ClanLeague;
use App\Services\Clans\ClanService;
use App\Services\Clans\ClanTeamStats;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\Rule;

/** Статистика кіберкоманди: склад, мапи (герої), ролі; звіт для тренера (друк у PDF) і CSV. */
class ClanTeamStatsController extends Controller
{
    public function __construct(private readonly ClanTeamStats $stats, private readonly ClanService $clans) {}

    public function show(Request $request, Clan $clan): JsonResponse
    {
        $this->ensure($clan, $request->user());
        $manage = app(ClanLeague::class)->canManage($clan, $request->user());

        return response()->json([
            ...$this->stats->build($clan),
            'can_manage' => $manage,
            'me' => $this->clans->member($clan, $request->user())?->id,
            // Підписані посилання на 30 хвилин — їх відкриває й застосунок у браузері.
            'report_url' => URL::temporarySignedRoute('clans.team-stats.report', now()->addMinutes(30), ['clan' => $clan->slug]),
            'csv_url' => URL::temporarySignedRoute('clans.team-stats.csv', now()->addMinutes(30), ['clan' => $clan->slug]),
        ]);
    }

    public function role(Request $request, Clan $clan, ClanMember $member): JsonResponse
    {
        $user = $this->ensure($clan, $request->user());
        abort_unless($member->clan_id === $clan->id && $member->status === ClanMember::STATUS_ACTIVE, 404);
        abort_unless($member->user_id === $user->id || app(ClanLeague::class)->canManage($clan, $user), 403, 'Роль іншому гравцю призначає лідер.');
        $game = (string) $this->stats->gameFor($clan);
        $data = $request->validate(['role' => ['nullable', 'string', Rule::in(array_keys(ClanTeamStats::ROLES[$game] ?? []))]]);
        $this->stats->setRole($clan, $member, $data['role'] ?? null);
        $this->clans->log($clan, $user, 'members', 'Роль у команді: '.($member->nickname ?: $member->user->name).' — '.(ClanTeamStats::ROLES[$game][$data['role'] ?? ''] ?? 'без ролі'));

        return response()->json(['role' => $member->game_role]);
    }

    /** Звіт для тренера: сторінка для друку (у браузері — «Зберегти як PDF»). */
    public function report(Clan $clan): Response
    {
        abort_unless($this->stats->available($clan), 404);

        return response()->view('clans.team-stats', ['clan' => $clan, 'data' => $this->stats->build($clan)])
            ->header('X-Robots-Tag', 'noindex');
    }

    public function csv(Clan $clan): Response
    {
        abort_unless($this->stats->available($clan), 404);

        return response($this->stats->csv($clan), 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="'.$clan->slug.'-team-stats.csv"',
        ]);
    }

    private function ensure(Clan $clan, ?User $user): User
    {
        app(Plugins::class)->ensure('clan_team_stats');
        abort_unless($this->stats->gameFor($clan) !== null, 404);
        abort_if($user === null || $this->clans->member($clan, $user) === null, 403, 'Статистику команди бачать її учасники.');

        return $user;
    }
}
