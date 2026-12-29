<?php

namespace App\Http\Controllers;

use App\Models\GtaServer;
use App\Models\Tournament;
use App\Models\TournamentEntry;
use App\Models\TournamentMatch;
use App\Models\TournamentSubmission;
use App\Services\Servers\TournamentFaceit;
use App\Services\Servers\TournamentPredictions;
use App\Services\Servers\Tournaments;
use App\Services\Servers\TournamentSpectator;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Турніри й челенджі серверів (сайт і міст застосунку — ті самі дії). */
class TournamentController extends Controller implements HasMiddleware
{
    public function __construct(private readonly Tournaments $tournaments) {}

    public static function middleware(): array
    {
        return [function (Request $request, Closure $next) {
            app(Plugins::class)->ensure('server_tournaments');

            return $next($request);
        }];
    }

    public function index(Request $request): Response
    {
        $status = $request->query('status') === 'finished' ? 'finished' : 'active';
        $list = Tournament::query()
            ->with('server')
            ->withCount('entries')
            ->whereHas('server', fn ($q) => $q->where('status', GtaServer::STATUS_PUBLISHED))
            ->when($status === 'active', fn ($q) => $q->whereIn('status', [Tournament::OPEN, Tournament::RUNNING])->orderBy('starts_at'))
            ->when($status === 'finished', fn ($q) => $q->where('status', Tournament::FINISHED)->latest('updated_at'))
            ->limit(60)
            ->get();

        return Inertia::render('tournaments/index', [
            'status' => $status,
            'tournaments' => array_values($list->map(fn (Tournament $t) => $this->tournaments->card($t))->all()),
        ]);
    }

    /** Прогноз «хто переможе» на матч (№260). */
    public function predict(Request $request, Tournament $tournament, TournamentMatch $match, TournamentPredictions $predictions): JsonResponse
    {
        app(Plugins::class)->ensure('tournament_predictions');
        $data = $request->validate(['entry_id' => ['required', 'integer']]);
        $predictions->predict($tournament, $match, $request->user(), (int) $data['entry_id']);
        $picks = $predictions->forMatches($tournament, $request->user());

        return response()->json(['prediction' => $picks[$match->id] ?? ['a' => 0, 'b' => 0, 'mine' => null]]);
    }

    public function show(Request $request, Tournament $tournament): Response
    {
        abort_unless($tournament->server->status === GtaServer::STATUS_PUBLISHED || $request->user()->isStaff(), 404);

        return Inertia::render('tournaments/show', $this->tournaments->present($tournament, $request->user()));
    }

    /** Публічна сторінка турніру за посиланням: сітка, розклад і результати без реєстрації. */
    public function guest(Request $request, Tournament $tournament): Response|RedirectResponse
    {
        abort_unless($tournament->server->status === GtaServer::STATUS_PUBLISHED, 404);
        if ($request->user() !== null) {
            return redirect('/tournaments/'.$tournament->id);
        }

        return Inertia::render('tournaments/show', [...$this->tournaments->present($tournament, null), 'guest' => true]);
    }

    /** Віджет сітки для чужого сайту (iframe): легкий HTML без скриптів, оновлюється сам щохвилини. */
    public function embed(Request $request, Tournament $tournament): HttpResponse
    {
        abort_unless($tournament->server->status === GtaServer::STATUS_PUBLISHED, 404);

        return response()->view('tournaments.embed', [
            ...$this->tournaments->present($tournament, null),
            'light' => $request->query('theme') === 'light',
            'url' => url('/t/'.$tournament->id),
        ])->header('Content-Security-Policy', 'frame-ancestors *')->header('Cache-Control', 'public, max-age=60');
    }

    public function store(Request $request, GtaServer $server): RedirectResponse
    {
        abort_unless($this->tournaments->canHost($server, $request->user()), 403, 'Турніри проводить власник сервера.');
        $data = $request->validate([
            'title' => ['required', 'string', 'min:3', 'max:80'],
            'description' => ['nullable', 'string', 'max:2000'],
            'kind' => ['required', Rule::in([Tournament::BRACKET, Tournament::CHALLENGE])],
            'format' => ['nullable', Rule::in(Tournament::FORMATS)],
            'entry' => ['nullable', Rule::in(['solo', 'family'])],
            'size' => ['required_if:kind,bracket', 'nullable', 'integer', Rule::in(Tournament::SIZES)],
            'metric' => ['required_if:kind,challenge', 'nullable', 'string', 'max:40'],
            'lower_is_better' => ['boolean'],
            'prize' => ['nullable', 'string', 'max:120'],
            'starts_at' => ['required', 'date', 'after:-1 hour'],
            'ends_at' => ['required_if:kind,challenge', 'nullable', 'date', 'after:starts_at'],
        ], [
            'metric.required_if' => 'Вкажіть, що рахуємо (наприклад, «Очки» чи «Час, с»).',
            'ends_at.required_if' => 'Вкажіть, коли челендж завершиться.',
            'ends_at.after' => 'Завершення має бути пізніше за старт.',
            'starts_at.after' => 'Старт не може бути в минулому.',
        ]);
        $data['starts_at'] = UserTime::parse($data['starts_at']);
        $data['ends_at'] = isset($data['ends_at']) ? UserTime::parse($data['ends_at']) : null;
        $tournament = $this->tournaments->create($server, $request->user(), $data);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Турнір створено.']);

        return redirect('/tournaments/'.$tournament->id);
    }

    public function join(Request $request, Tournament $tournament): RedirectResponse
    {
        $data = $request->validate(['family_id' => ['nullable', 'integer']]);
        $this->tournaments->join($tournament, $request->user(), isset($data['family_id']) ? (int) $data['family_id'] : null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Ви в турнірі.']);

        return back();
    }

    public function leave(Request $request, Tournament $tournament): RedirectResponse
    {
        $this->tournaments->leave($tournament, $request->user());

        return back();
    }

    public function start(Request $request, Tournament $tournament): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $this->tournaments->start($tournament, $request->boolean('confirmed_only'));
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Турнір запущено.']);

        return back();
    }

    public function report(Request $request, Tournament $tournament, TournamentMatch $match): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $data = $request->validate([
            'winner_id' => ['required', 'integer'],
            'score' => ['nullable', 'string', 'max:20'],
        ]);
        $this->tournaments->report($tournament, $match, (int) $data['winner_id'], $data['score'] ?? null);

        return back();
    }

    /** «Я буду»: підтвердження участі перед стартом. */
    public function checkIn(Request $request, Tournament $tournament): RedirectResponse
    {
        $this->tournaments->checkIn($tournament, $request->user());
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Участь підтверджено.']);

        return back();
    }

    public function removeEntry(Request $request, Tournament $tournament, TournamentEntry $entry): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $this->tournaments->removeEntry($tournament, $entry);

        return back();
    }

    public function noShow(Request $request, Tournament $tournament, TournamentMatch $match): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $data = $request->validate(['absent' => ['required', Rule::in(['a', 'b', 'both'])]]);
        $this->tournaments->noShow($tournament, $match, $data['absent']);

        return back();
    }

    public function replay(Request $request, Tournament $tournament, TournamentMatch $match): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        abort_unless($match->tournament_id === $tournament->id, 404);
        $this->tournaments->replay($tournament, $match);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Матч чекає перегравання.']);

        return back();
    }

    public function dispute(Request $request, Tournament $tournament, TournamentMatch $match): RedirectResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:500']], ['reason.*' => 'Опишіть коротко, що не так (від 5 символів).']);
        $this->tournaments->dispute($tournament, $match, $request->user(), $data['reason']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Організатор отримав ваше звернення.']);

        return back();
    }

    public function keepResult(Request $request, Tournament $tournament, TournamentMatch $match): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $this->tournaments->keepResult($tournament, $match);

        return back();
    }

    public function prize(Request $request, Tournament $tournament): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $this->tournaments->prizeGiven($tournament);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Позначено: приз передано.']);

        return back();
    }

    public function submit(Request $request, Tournament $tournament): RedirectResponse
    {
        $data = $request->validate([
            'value' => ['required', 'numeric', 'min:0', 'max:9999999999'],
            'proof' => ['nullable', 'image', 'mimes:jpeg,png,webp', 'max:8192'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $this->tournaments->submit($tournament, $request->user(), (float) $data['value'], $request->file('proof'), $data['note'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Результат надіслано на перевірку.']);

        return back();
    }

    public function review(Request $request, Tournament $tournament, TournamentSubmission $submission): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $data = $request->validate(['approve' => ['required', 'boolean']]);
        $this->tournaments->review($tournament, $submission, $request->user(), (bool) $data['approve']);

        return back();
    }

    public function finish(Request $request, Tournament $tournament): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $this->tournaments->finish($tournament);

        return back();
    }

    public function destroy(Request $request, Tournament $tournament): RedirectResponse
    {
        abort_unless($tournament->canManage($request->user()), 403);
        $this->tournaments->cancel($tournament);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Турнір скасовано.']);

        return back();
    }

    /** Ефір турніру: коментатор (нік GameCon) і посилання на Twitch чи YouTube. */
    public function broadcast(Request $request, Tournament $tournament, TournamentSpectator $spectator): RedirectResponse
    {
        app(Plugins::class)->ensure('tournament_spectator');
        abort_unless($tournament->canManage($request->user()), 403);
        $data = $request->validate([
            'commentator' => ['nullable', 'string', 'max:40'],
            'stream_url' => ['nullable', 'string', 'max:500'],
        ]);
        $spectator->broadcast($tournament, $data['commentator'] ?? null, $data['stream_url'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Ефір турніру збережено.']);

        return back();
    }

    /** Матч наживо: позначка й поточний рахунок для глядачів. */
    public function live(Request $request, Tournament $tournament, TournamentMatch $match, TournamentSpectator $spectator): RedirectResponse
    {
        app(Plugins::class)->ensure('tournament_spectator');
        abort_unless($tournament->canManage($request->user()), 403);
        $data = $request->validate(['live' => ['required', 'boolean'], 'score' => ['nullable', 'string', 'max:20']]);
        $spectator->live($tournament, $match, (bool) $data['live'], $data['score'] ?? null);

        return back();
    }

    /** Кліп глядача в «Моменти» турніру. */
    public function moment(Request $request, Tournament $tournament, TournamentSpectator $spectator): RedirectResponse
    {
        app(Plugins::class)->ensure('tournament_spectator');
        $data = $request->validate(['url' => ['required', 'string', 'max:500'], 'title' => ['nullable', 'string', 'max:140']]);
        $spectator->addMoment($tournament, $request->user(), $data['url'], $data['title'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Момент додано в стрічку турніру.']);

        return back();
    }

    /** Сторінка гравця турніру: матчі, статистика, голоси MVP і моменти. */
    public function player(Request $request, Tournament $tournament, TournamentEntry $entry, TournamentSpectator $spectator): Response
    {
        app(Plugins::class)->ensure('tournament_spectator');
        abort_unless($tournament->server->status === GtaServer::STATUS_PUBLISHED || $request->user()->isStaff(), 404);

        return Inertia::render('tournaments/player', $spectator->player($tournament, $entry, $request->user(), $request->getHost()));
    }

    /** Голос глядача за MVP турніру. */
    public function mvp(Request $request, Tournament $tournament, TournamentSpectator $spectator): RedirectResponse
    {
        app(Plugins::class)->ensure('tournament_spectator');
        $data = $request->validate(['entry_id' => ['required', 'integer']]);
        $spectator->vote($tournament, $request->user(), (int) $data['entry_id']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Голос за MVP враховано.']);

        return back();
    }

    /** Матч Faceit для авторезультату: посилання на кімнату; порожнє — відв’язати. */
    public function faceit(Request $request, Tournament $tournament, TournamentMatch $match, TournamentFaceit $faceit): RedirectResponse
    {
        app(Plugins::class)->ensure('faceit_results');
        abort_unless($tournament->canManage($request->user()), 403);
        $data = $request->validate(['url' => ['nullable', 'string', 'max:300']]);
        $done = $faceit->link($tournament, $match, $data['url'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => $done ? 'Результат підтягнуто з Faceit.' : (blank($data['url'] ?? null) ? 'Матч Faceit відв’язано.' : 'Матч Faceit додано — результат з’явиться сам, щойно гра завершиться.')]);

        return back();
    }
}
