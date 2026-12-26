<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\ClanLeagueMatch;
use App\Models\ClanLeagueSeason;
use App\Models\ClanMember;
use App\Models\User;
use App\Services\Clans\ClanLeague;
use App\Services\Clans\ClanLeagueLineups;
use App\Services\Clans\ClanLeaguePredictions;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controllers\HasMiddleware;
use Inertia\Inertia;
use Inertia\Response;

/** Ліга кланів: таблиця сезону, заявки, виклики й результати матчів, сезони й спори (персонал). */
class ClanLeagueController extends Controller implements HasMiddleware
{
    public function __construct(private readonly ClanLeague $league) {}

    public static function middleware(): array
    {
        return [function (Request $request, Closure $next) {
            app(Plugins::class)->ensure('clan_league');

            return $next($request);
        }];
    }

    public function index(Request $request): Response
    {
        $user = $this->user($request);
        $seasonId = $request->integer('season');
        $season = $seasonId > 0 ? ClanLeagueSeason::query()->with('game')->findOrFail($seasonId) : $this->league->current();

        // Клани людини, від імені яких вона веде справи в лізі.
        $mine = Clan::query()->whereIn('id', ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('clan_id'))
            ->with('game')->get()
            ->filter(fn (Clan $clan) => $this->league->canManage($clan, $user))
            ->map(fn (Clan $clan) => [...$clan->toCard(), 'league' => $this->league->forClan($clan, $user)])
            ->values()->all();

        return Inertia::render('clans/league', [
            'season' => $season?->toCard(),
            'seasons' => ClanLeagueSeason::query()->latest('starts_at')->limit(12)->get()->map(fn (ClanLeagueSeason $s) => $s->toCard())->all(),
            'table' => $season ? $this->league->table($season) : [],
            'matches' => $season ? $this->league->matches($season) : [],
            'my_clans' => $mine,
            // Прогнози: голоси за кожен матч, мій вибір і таблиця прогнозистів сезону.
            'predictions' => $season && app(Plugins::class)->on('league_predictions') ? [
                'matches' => (object) app(ClanLeaguePredictions::class)->forSeason($season, $user),
                'leaders' => app(ClanLeaguePredictions::class)->leaders($season),
                'points' => ClanLeaguePredictions::POINTS,
            ] : null,
            'can_moderate' => $user->isStaff(),
            'disputes' => $season && $user->isStaff()
                ? ClanLeagueMatch::query()->with(['home', 'away'])->where('season_id', $season->id)->whereIn('status', [ClanLeagueMatch::DISPUTED, ClanLeagueMatch::REPORTED])->latest('updated_at')->limit(30)->get()->map(fn (ClanLeagueMatch $m) => $m->toCard())->all()
                : [],
        ]);
    }

    public function join(Request $request, Clan $clan): RedirectResponse
    {
        $season = $this->league->current();
        abort_unless($season !== null && $season->isOpen(), 404, 'Зараз немає відкритого сезону ліги.');
        $this->league->join($season, $clan, $this->user($request));

        return $this->done('Клан у лізі! Стартовий рейтинг — 1000.');
    }

    public function challenge(Request $request, Clan $clan): RedirectResponse
    {
        $data = $request->validate([
            'opponent_id' => ['required', 'integer', 'exists:clans,id'],
            'scheduled_at' => ['nullable', 'date', 'after:now'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $season = $this->league->current();
        abort_unless($season !== null && $season->isOpen(), 404, 'Зараз немає відкритого сезону ліги.');
        $this->league->challenge(
            $season,
            $clan,
            Clan::query()->findOrFail((int) $data['opponent_id']),
            $this->user($request),
            isset($data['scheduled_at']) ? UserTime::parse($data['scheduled_at']) : null,
            isset($data['note']) ? trim($data['note']) : null,
        );

        return $this->done('Виклик надіслано — чекаємо відповіді суперника.');
    }

    public function report(Request $request, Clan $clan, int $match): RedirectResponse
    {
        $data = $request->validate(['home_score' => ['required', 'integer', 'min:0', 'max:999'], 'away_score' => ['required', 'integer', 'min:0', 'max:999']]);
        $this->league->report($this->match($match), $clan, $this->user($request), (int) $data['home_score'], (int) $data['away_score']);

        return $this->done('Результат внесено — його має підтвердити суперник.');
    }

    /** Матч Faceit — результат зарахується сам, без підтвердження суперника. */
    public function faceit(Request $request, Clan $clan, int $match): RedirectResponse
    {
        app(Plugins::class)->ensure('faceit_results');
        $data = $request->validate(['url' => ['nullable', 'string', 'max:300']]);
        $done = $this->league->linkFaceit($this->match($match), $clan, $this->user($request), $data['url'] ?? null);

        return $this->done($done ? 'Результат підтягнуто з Faceit.' : (blank($data['url'] ?? null) ? 'Матч Faceit відв’язано.' : 'Матч Faceit додано — результат зарахується сам, щойно гра завершиться.'));
    }

    public function lineup(Request $request, Clan $clan, int $match, ClanLeagueLineups $lineups): RedirectResponse
    {
        $data = $request->validate([
            'main' => ['present', 'array', 'max:'.ClanLeagueLineups::MAX_MAIN], 'main.*' => ['integer'],
            'subs' => ['nullable', 'array', 'max:'.ClanLeagueLineups::MAX_SUB], 'subs.*' => ['integer'],
        ]);
        $lineups->save($this->match($match), $clan, $this->user($request), array_values($data['main']), array_values($data['subs'] ?? []));

        return $this->done('Склад збережено — новим гравцям надіслано запрошення.');
    }

    public function respond(Request $request, Clan $clan, int $match, ClanLeagueLineups $lineups): RedirectResponse
    {
        $data = $request->validate(['going' => ['required', 'boolean'], 'note' => ['nullable', 'string', 'max:120']]);
        $lineups->respond($this->match($match), $clan, $this->user($request), (bool) $data['going'], $data['note'] ?? null);

        return $this->done($data['going'] ? 'Участь підтверджено.' : 'Відмову передано лідерам.');
    }

    public function act(Request $request, Clan $clan, int $match, string $action): RedirectResponse
    {
        abort_unless(in_array($action, ['accept', 'decline', 'cancel', 'confirm', 'dispute'], true), 404);
        $this->league->act($this->match($match), $clan, $this->user($request), $action);

        return $this->done(match ($action) {
            'accept' => 'Виклик прийнято.',
            'decline' => 'Виклик відхилено.',
            'cancel' => 'Матч скасовано.',
            'confirm' => 'Результат зараховано, рейтинг оновлено.',
            default => 'Результат оскаржено — рішення ухвалить модератор.',
        });
    }

    // ── Персонал (аудит пише сервіс) ─────────────────────────────────────────

    public function storeSeason(Request $request): RedirectResponse
    {
        $user = $this->staff($request);
        $data = $request->validate([
            'title' => ['required', 'string', 'min:3', 'max:80'],
            'game_id' => ['nullable', 'integer', 'exists:games,id'],
            'starts_at' => ['required', 'date'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
        ]);
        $this->league->createSeason($user, [
            'title' => trim($data['title']),
            'game_id' => isset($data['game_id']) ? (int) $data['game_id'] : null,
            'starts_at' => UserTime::parse($data['starts_at']),
            'ends_at' => UserTime::parse($data['ends_at']),
        ]);

        return $this->done('Сезон створено — клани можуть подавати заявки.');
    }

    public function finishSeason(Request $request, int $season): RedirectResponse
    {
        $this->league->finishSeason($this->staff($request), ClanLeagueSeason::query()->findOrFail($season));

        return $this->done('Сезон завершено, підсумки розіслано кланам.');
    }

    public function resolve(Request $request, int $match): RedirectResponse
    {
        $user = $this->staff($request);
        $data = $request->validate(['home_score' => ['required', 'integer', 'min:0', 'max:999'], 'away_score' => ['required', 'integer', 'min:0', 'max:999']]);
        $this->league->resolve($user, $this->match($match), (int) $data['home_score'], (int) $data['away_score']);

        return $this->done('Результат зараховано.');
    }

    public function predict(Request $request, int $match, ClanLeaguePredictions $predictions): RedirectResponse
    {
        app(Plugins::class)->ensure('league_predictions');
        $data = $request->validate(['clan_id' => ['required', 'integer']]);
        $predictions->predict($this->match($match), $this->user($request), (int) $data['clan_id']);

        return $this->done('Прогноз прийнято. Влучний дасть '.ClanLeaguePredictions::POINTS.' XP.');
    }

    private function match(int $id): ClanLeagueMatch
    {
        return ClanLeagueMatch::query()->with(['home', 'away', 'season'])->findOrFail($id);
    }

    private function staff(Request $request): User
    {
        $user = $this->user($request);
        abort_unless($user->isStaff(), 403);

        return $user;
    }

    private function done(string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
