<?php

namespace App\Http\Controllers;

use App\Jobs\MakeVerticalMoment;
use App\Jobs\ProcessMomentClip;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\Moment;
use App\Models\MomentLike;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Moments\ClipLinks;
use App\Services\Moments\ClipOfWeek;
use App\Services\Moments\MomentFiles;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Моменти: кліпи гравців із YouTube, Twitch і Medal — стрічка, найкраще за тиждень, кліпи друзів. */
class MomentController extends Controller
{
    public function index(Request $request, FriendshipService $friendships): Response
    {
        $filters = $request->validate([
            'tab' => ['nullable', Rule::in(['new', 'week', 'friends', 'vote'])],
            'game' => ['nullable', 'string', 'max:120'],
            'page' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);
        $user = $request->user();
        $tab = $filters['tab'] ?? 'new';
        $page = (int) ($filters['page'] ?? 1);
        $game = ($filters['game'] ?? null) ? Game::query()->where('slug', $filters['game'])->first() : null;

        $query = Moment::query()->with(['user', 'game', 'server'])
            // Кліп у обробці чи з помилкою бачить лише автор.
            ->where(fn (Builder $q) => $q->where('status', 'ready')->orWhere('user_id', $request->user()->id))
            ->visibleTo($user)
            ->when($game, fn (Builder $q, Game $g) => $q->where('game_id', $g->id))
            ->when($tab === 'week', fn (Builder $q) => $q->where('created_at', '>=', now()->subDays(7))->orderByDesc('likes_count'))
            ->when($tab === 'friends', fn (Builder $q) => $q->whereIn('user_id', $friendships->friendIds($user) ?: [0]))
            ->latest('id');
        $items = $query->skip(($page - 1) * 24)->take(25)->get();

        return Inertia::render('moments/index', [
            'vote' => $game !== null && app(Plugins::class)->on('clip_of_week_games') ? $this->board($game, $user, $request, app(ClipOfWeek::class)) : null,
            'clip_of_week' => $page === 1 && $game === null && app(Plugins::class)->on('clip_of_week') ? $this->clipOfWeek($user, $request) : null,
            'moments' => $this->cards($items->take(24), $user, $request),
            'more' => $items->count() > 24,
            'filters' => ['tab' => $tab, 'game' => $game?->slug, 'page' => $page],
            'game' => $game ? ['slug' => $game->slug, 'name' => $game->name] : null,
            'games' => array_values(Game::query()->published()->whereIn('id', Moment::query()->open()->whereNotNull('game_id')->select('game_id'))
                ->orderBy('name')->limit(60)->get(['slug', 'name'])->map(fn (Game $g) => ['slug' => $g->slug, 'name' => $g->name])->all()),
            'options' => [
                'games' => array_values(Game::query()->published()->orderByDesc('popularity')->limit(100)->get(['slug', 'name'])
                    ->sortBy('name')->map(fn (Game $g) => ['slug' => $g->slug, 'name' => $g->name])->values()->all()),
                'servers' => array_values(GtaServer::query()->published()->orderBy('name')->limit(300)->get(['slug', 'name'])
                    ->map(fn (GtaServer $s) => ['slug' => $s->slug, 'name' => $s->name])->all()),
            ],
        ]);
    }

    public function store(Request $request, ClipLinks $links): RedirectResponse
    {
        $data = $request->validate([
            'url' => ['required', 'string', 'max:500'],
            'title' => ['nullable', 'string', 'max:140'],
            'game' => ['nullable', 'string', 'max:120'],
            'server' => ['nullable', 'string', 'max:80'],
        ]);
        $clip = $links->parse($data['url']);
        abort_if($clip === null, 422, 'Підтримуються посилання на кліпи YouTube, Twitch і Medal.');
        $existing = Moment::query()->where('provider', $clip['provider'])->where('external_id', $clip['external_id'])->first();
        if ($existing instanceof Moment) {
            Inertia::flash('toast', ['type' => 'info', 'message' => 'Цей кліп уже є в Моментах.']);

            return redirect('/moments?'.http_build_query(['game' => $existing->game?->slug]));
        }

        $title = trim((string) ($data['title'] ?? '')) ?: ($clip['title'] ?? null) ?: Moment::PROVIDERS[$clip['provider']].' кліп';
        Moment::query()->create([
            'user_id' => $request->user()->id,
            'game_id' => ($data['game'] ?? null) ? Game::query()->where('slug', $data['game'])->value('id') : null,
            'gta_server_id' => ($data['server'] ?? null) ? GtaServer::query()->published()->where('slug', $data['server'])->value('id') : null,
            'provider' => $clip['provider'],
            'external_id' => $clip['external_id'],
            'url' => $clip['url'],
            'embed_url' => $clip['embed'],
            'title' => Str::limit($title, 140, ''),
            'thumbnail' => $clip['thumbnail'],
        ]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Момент додано.']);

        return redirect('/moments');
    }

    /**
     * Власний кліп: файл + початок і кінець (обрані в браузері) + обкладинка-кадр (необов’язково).
     * Обрізка й стиснення — у черзі (ProcessMomentClip); до готовності кліп бачить лише автор.
     */
    public function upload(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'video' => ['required', 'file', 'mimetypes:video/mp4,video/webm,video/quicktime,video/x-matroska', 'max:307200'],
            'start' => ['required', 'numeric', 'min:0'],
            'end' => ['required', 'numeric', 'gt:start'],
            'poster' => ['nullable', 'image', 'max:2048'],
            'title' => ['required', 'string', 'min:2', 'max:140'],
            'game' => ['nullable', 'string', 'max:120'],
            'server' => ['nullable', 'string', 'max:80'],
        ], ['video.max' => 'Файл до 300 МБ.', 'video.mimetypes' => 'Підтримуються MP4, WebM, MOV і MKV.']);
        abort_if((float) $data['end'] - (float) $data['start'] > Moment::MAX_CLIP_SECONDS + 0.5, 422, 'Кліп — до '.Moment::MAX_CLIP_SECONDS.' секунд. Обріжте довше відео.');

        $source = $request->file('video')->store('moments/incoming', 'public');
        $poster = $request->file('poster')?->store('moments', 'public');
        $moment = Moment::query()->create([
            'user_id' => $request->user()->id,
            'game_id' => ($data['game'] ?? null) ? Game::query()->where('slug', $data['game'])->value('id') : null,
            'gta_server_id' => ($data['server'] ?? null) ? GtaServer::query()->published()->where('slug', $data['server'])->value('id') : null,
            'provider' => 'upload',
            'external_id' => (string) Str::uuid(),
            'url' => '',
            'embed_url' => null,
            'title' => Str::limit(trim($data['title']), 140, ''),
            'thumbnail' => $poster ? Storage::disk('public')->url($poster) : null,
            'status' => 'processing',
        ]);
        ProcessMomentClip::dispatch($moment->id, (string) $source, (float) $data['start'], (float) $data['end']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Кліп завантажено — обрізаємо й стискаємо, за хвилину з’явиться в Моментах.']);

        return redirect('/moments');
    }

    public function like(Request $request, Moment $moment): JsonResponse
    {
        $this->ensureVisible($moment, $request->user());
        $userId = $request->user()->id;
        $liked = DB::transaction(function () use ($moment, $userId) {
            $deleted = MomentLike::query()->where('moment_id', $moment->id)->where('user_id', $userId)->delete();
            if ($deleted === 0) {
                MomentLike::query()->create(['moment_id' => $moment->id, 'user_id' => $userId]);
            }
            $moment->forceFill(['likes_count' => MomentLike::query()->where('moment_id', $moment->id)->count()])->saveQuietly();

            return $deleted === 0;
        });

        return response()->json(['liked' => $liked, 'likes' => $moment->likes_count]);
    }

    public function destroy(Request $request, Moment $moment): RedirectResponse
    {
        abort_unless($moment->user_id === $request->user()->id || $request->user()->isStaff(), 403);
        app(MomentFiles::class)->delete($moment);
        $moment->delete();
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Момент видалено.']);

        return back();
    }

    /**
     * «Кліп тижня» в грі: голосування (кандидати з голосами, мій голос, минулий переможець).
     * Без гри — ігри, де цього тижня є за кого голосувати.
     */
    public function votes(Request $request, ClipOfWeek $clips): JsonResponse
    {
        app(Plugins::class)->ensure('clip_of_week_games');
        $data = $request->validate(['game' => ['nullable', 'string', 'max:120']]);
        $user = $request->user();
        if (($data['game'] ?? null) === null) {
            $week = ClipOfWeek::weekStart();
            $games = Moment::query()->open()->whereNotNull('game_id')->where('status', 'ready')
                ->where('created_at', '>=', $week->subWeek()->utc())
                ->groupBy('game_id')->selectRaw('game_id, COUNT(*) as total')->orderByDesc('total')->limit(20)->pluck('total', 'game_id');
            $names = Game::query()->whereIn('id', $games->keys())->get(['id', 'slug', 'name'])->keyBy('id');

            return response()->json(['games' => array_values($games->map(fn ($total, $id) => $names->has($id)
                ? ['slug' => $names[$id]->slug, 'name' => $names[$id]->name, 'moments' => (int) $total] : null)->filter()->all())]);
        }
        $game = Game::query()->where('slug', $data['game'])->firstOrFail();

        return response()->json($this->board($game, $user, $request, $clips));
    }

    public function vote(Request $request, Moment $moment, ClipOfWeek $clips): JsonResponse
    {
        app(Plugins::class)->ensure('clip_of_week_games');
        $clips->vote($request->user(), $moment);

        return response()->json($this->board(Game::query()->findOrFail($moment->game_id), $request->user(), $request, $clips));
    }

    public function unvote(Request $request, Game $game, ClipOfWeek $clips): JsonResponse
    {
        app(Plugins::class)->ensure('clip_of_week_games');
        $clips->unvote($request->user(), $game);

        return response()->json($this->board($game, $request->user(), $request, $clips));
    }

    /** Хто бачить кліп: усі, друзі чи лише автор. Прихований сам зникає зі стрічок, рейтингів і вітрини. */
    public function visibility(Request $request, Moment $moment): JsonResponse
    {
        $data = $request->validate(['visibility' => ['required', Rule::in(array_keys(Moment::VISIBILITY))]]);
        abort_unless($moment->user_id === $request->user()->id, 403, 'Хто бачить кліп, вирішує лише його автор.');
        $moment->update(['visibility' => $data['visibility']]);
        // Файли прихованого кліпу не лежать у відкритому доступі: за прямим посиланням їх не відкрити.
        app(MomentFiles::class)->sync($moment);
        // Блок «Кліп тижня в іграх» у лобі спільний для всіх і кешується.
        Cache::forget('widgets:clip-games');

        return response()->json(['visibility' => $moment->visibility]);
    }

    /** Файл прихованого кліпу за особистим тимчасовим посиланням. */
    public function file(Request $request, Moment $moment, string $kind, MomentFiles $files): BinaryFileResponse
    {
        abort_unless($files->allowed($moment, $request->integer('u')), 404);
        $path = $files->locate($moment, $kind);
        abort_if($path === null, 404);

        return response()->file($path, ['Cache-Control' => 'no-store', 'X-Content-Type-Options' => 'nosniff'])->setPrivate();
    }

    private function ensureVisible(Moment $moment, User $viewer): void
    {
        abort_unless(Moment::query()->whereKey($moment->id)->visibleTo($viewer)->exists(), 404);
    }

    /** Вертикальна версія 9:16 (TikTok, Shorts): автообрізка чи весь кадр на розмитому тлі, субтитри й посилання. */
    public function vertical(Request $request, Moment $moment): JsonResponse
    {
        app(Plugins::class)->ensure('moment_vertical');
        $data = $request->validate(['mode' => ['nullable', Rule::in(['crop', 'fit'])], 'subtitles' => ['nullable', 'boolean']]);
        abort_unless($moment->user_id === $request->user()->id, 403, 'Вертикальну версію робить автор «Моменту».');
        abort_unless($moment->provider === 'upload' && $moment->status === 'ready' && $moment->video_path !== null, 422, 'Вертикальна версія — для кліпів, завантажених чи нарізаних у GameCon.');
        abort_if($moment->vertical_status === 'processing', 422, 'Вертикальна версія вже готується.');
        $moment->update(['vertical_status' => 'processing']);
        MakeVerticalMoment::dispatch($moment->id, $data['mode'] ?? 'crop', (bool) ($data['subtitles'] ?? true));

        return response()->json(['vertical_status' => $moment->fresh()?->vertical_status, 'vertical' => $this->verticalUrl($moment->fresh() ?? $moment)]);
    }

    /**
     * @return array<string, mixed>
     */
    private function board(Game $game, User $user, Request $request, ClipOfWeek $clips): array
    {
        $board = $clips->board($game, $user);
        $ids = array_values(array_filter([...$board['candidates'], $board['winner']['moment_id'] ?? null]));
        $cards = collect($this->cards(Moment::query()->with(['user', 'game', 'server'])->visibleTo($user)->whereIn('id', $ids)->get(), $user, $request))->keyBy('id');
        $candidates = [];
        foreach ($board['candidates'] as $id) {
            $card = $cards->get($id);
            if (is_array($card)) {
                $card['votes'] = $board['votes'][$id] ?? 0;
                $candidates[] = $card;
            }
        }

        return [
            'game' => ['id' => $game->id, 'slug' => $game->slug, 'name' => $game->name],
            'week' => $board['week'],
            'ends_at' => $board['ends_at'],
            'mine' => $board['mine'],
            'candidates' => $candidates,
            'winner' => $board['winner'] && $board['winner']['moment_id'] !== null && $cards->has($board['winner']['moment_id'])
                ? ['week' => $board['winner']['week'], 'votes' => $board['winner']['votes'], 'moment' => $cards->get($board['winner']['moment_id'])] : null,
        ];
    }

    private function verticalUrl(Moment $moment): ?string
    {
        return $moment->vertical_status === 'ready' && $moment->vertical_path !== null ? app(MomentFiles::class)->url($moment, 'vertical') : null;
    }

    /**
     * Найкращі моменти гри за місяць (для сторінки гри).
     *
     * @return list<array<string, mixed>>
     */
    public static function forGame(Game $game, User $viewer, Request $request, int $limit = 6): array
    {
        $items = Moment::query()->with(['user', 'game', 'server'])->where('game_id', $game->id)->visibleTo($viewer)
            ->where('created_at', '>=', now()->subDays(30))->orderByDesc('likes_count')->latest('id')->limit($limit)->get();

        return (new self)->cards($items, $viewer, $request);
    }

    /**
     * «Кліп тижня»: переможець минулого тижня, лідер поточного й архів переможців.
     *
     * @return array<string, mixed>|null
     */
    private function clipOfWeek(User $viewer, Request $request): ?array
    {
        $clips = app(ClipOfWeek::class);
        $history = $clips->history(7);
        $leader = $clips->leader(ClipOfWeek::weekStart());
        $ids = array_values(array_filter([...array_column($history, 'moment_id'), $leader['moment_id'] ?? null]));
        if ($ids === []) {
            return null;
        }
        $cards = collect($this->cards(Moment::query()->with(['user', 'game', 'server'])->visibleTo($viewer)->whereIn('id', $ids)->get(), $viewer, $request))->keyBy('id');
        $past = array_values(array_filter(array_map(fn (array $h) => $h['moment_id'] !== null && $cards->has($h['moment_id'])
            ? ['week' => $h['week'], 'likes' => $h['likes'], 'moment' => $cards->get($h['moment_id'])]
            : null, $history)));
        // Переможець — лише за минулий тиждень; старіші — в архіві.
        $winner = ($past[0]['week'] ?? null) === ClipOfWeek::weekStart()->subWeek()->toDateString() ? array_shift($past) : null;

        return [
            'winner' => $winner,
            'leader' => $leader && $cards->has($leader['moment_id']) ? ['likes' => $leader['likes'], 'moment' => $cards->get($leader['moment_id'])] : null,
            'history' => $past,
        ];
    }

    /**
     * @param  iterable<Moment>  $items
     * @return list<array<string, mixed>>
     */
    private function cards(iterable $items, User $viewer, Request $request): array
    {
        $items = collect($items);
        $liked = MomentLike::query()->where('user_id', $viewer->id)->whereIn('moment_id', $items->pluck('id'))->pluck('moment_id')->all();
        $host = $request->getHost();

        return array_values($items->map(fn (Moment $m) => [
            'id' => $m->id,
            'title' => $m->title,
            'provider' => $m->provider,
            'provider_label' => Moment::PROVIDERS[$m->provider] ?? $m->provider,
            'url' => $m->url,
            'player' => ClipLinks::player($m->embed_url, $host),
            // Власний кліп: пряме відео (MP4) і стан обробки.
            'video' => $m->provider === 'upload' && $m->status === 'ready' ? $m->url : null,
            'status' => $m->status,
            'duration' => $m->duration_ms ? (int) round($m->duration_ms / 1000) : null,
            'thumbnail' => $m->thumbnail,
            'likes' => $m->likes_count,
            'liked' => in_array($m->id, $liked, true),
            'can_delete' => $m->user_id === $viewer->id || $viewer->isStaff(),
            'mine' => $m->user_id === $viewer->id,
            'visibility' => $m->user_id === $viewer->id ? $m->visibility : null,
            'user' => $m->user->toCard(),
            'game' => $m->game ? ['id' => $m->game->id, 'slug' => $m->game->slug, 'name' => $m->game->name] : null,
            'vertical' => $this->verticalUrl($m),
            'vertical_status' => $m->vertical_status,
            'can_vertical' => $m->user_id === $viewer->id && $m->provider === 'upload' && $m->status === 'ready' && app(Plugins::class)->on('moment_vertical'),
            'can_vote' => $m->visibility === Moment::VISIBLE_ALL && $m->game_id !== null && $m->user_id !== $viewer->id && app(Plugins::class)->on('clip_of_week_games'),
            'server' => $m->server ? ['slug' => $m->server->slug, 'name' => $m->server->name] : null,
            'created_at' => $m->created_at->toIso8601String(),
        ])->all());
    }
}
