<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\Follow;
use App\Models\Game;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Search\QuickActions;
use App\Services\Search\SiteSearch;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use App\Support\RecentSearches;
use App\Support\TeenMode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class PeopleController extends Controller
{
    public function __construct(private readonly FriendshipService $friendships) {}

    public function index(Request $request): Response
    {
        $filters = $request->validate([
            'q' => ['nullable', 'string', 'max:80'],
            'city' => ['nullable', 'string', 'max:80'],
            'gender' => ['nullable', Rule::in(['male', 'female'])],
            'online' => ['nullable', 'boolean'],
            'language' => ['nullable', 'string', 'max:16'],
            'country' => ['nullable', 'string', 'max:80'],
            'game' => ['nullable', 'string', 'max:80'],
        ]);
        $viewer = $request->user();
        if (! app(Plugins::class)->on('people_filters')) {
            $filters['language'] = null;
            $filters['country'] = null;
            $filters['game'] = null;
            $filters['online'] = null;
        }

        $users = $this->search($filters)
            ->whereKeyNot($viewer->id)
            ->orderByDesc('last_seen_at')
            ->paginate(20)
            ->withQueryString();

        return Inertia::render('people/index', [
            'saved' => $this->savedFilters($viewer),
            'filters' => [
                'q' => $filters['q'] ?? '',
                'city' => $filters['city'] ?? '',
                'gender' => $filters['gender'] ?? '',
                'online' => (bool) ($filters['online'] ?? false),
                'language' => $filters['language'] ?? '',
                'country' => $filters['country'] ?? '',
                'game' => $filters['game'] ?? '',
            ],
            'total' => $users->total(),
            'users' => Inertia::scroll(function () use ($users, $viewer) {
                $relations = $this->friendships->relations($viewer, $users->getCollection());

                return $users->through(fn (User $u) => [
                    ...$u->toCard(),
                    'city' => $u->city,
                    ...$relations[$u->id],
                ]);
            }),
        ]);
    }

    /**
     * Швидкий пошук для рядка в шапці.
     */
    public function quick(Request $request): JsonResponse
    {
        $q = trim((string) $request->query('q', ''));

        $user = $request->user();
        $recent = RecentSearches::list($user);

        if (mb_strlen($q) < 2) {
            return response()->json([
                'users' => [],
                'communities' => [],
                'hits' => [],
                'recent' => $recent,
                'popular' => app(SiteSearch::class)->popular(),
                'trending' => RecentSearches::trending(),
                // Дії для Ctrl+K — лише з розділів поточного режиму.
                'actions' => app(QuickActions::class)->for(),
            ]);
        }

        $found = app(SiteSearch::class)->search($q, $request->user());

        return response()->json([
            'users' => $this->search(['q' => $q])->limit(8)->get()->map->toCard()->values(),
            'communities' => app(ModuleManager::class)->enabled('communities')
                ? Community::query()->where('is_listed', true)->search($q)->orderByDesc('members_count')->limit(4)->get()->map->toCard()->values()
                : [],
            'hits' => $found['hits'],
            // Набрано не в тій розкладці («ghbdsn»): шукали «привіт» — підказка «Можливо, ви мали на увазі».
            'fixed' => $found['fixed'],
            'recent' => $recent,
            'suggest' => RecentSearches::trending($q, 4),
            'actions' => app(QuickActions::class)->for($q),
        ]);
    }

    /** Прибрати запит з історії пошуку (без q — очистити всю). */
    public function forgetSearch(Request $request): JsonResponse
    {
        $q = $request->input('q');
        RecentSearches::forget($request->user(), is_string($q) ? $q : null);

        return response()->json(['recent' => RecentSearches::list($request->user())]);
    }

    public function saveSearch(Request $request): RedirectResponse
    {
        app(Plugins::class)->ensure('saved_search');
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:80'],
            'city' => ['nullable', 'string', 'max:80'],
            'gender' => ['nullable', Rule::in(['male', 'female', ''])],
            'online' => ['nullable', 'boolean'],
            'language' => ['nullable', 'string', 'max:16'],
            'country' => ['nullable', 'string', 'max:80'],
            'game' => ['nullable', 'string', 'max:80'],
        ]);
        $saved = [
            'q' => trim((string) ($data['q'] ?? '')),
            'city' => trim((string) ($data['city'] ?? '')),
            'gender' => (string) ($data['gender'] ?? ''),
            'online' => $request->boolean('online'),
            'language' => trim((string) ($data['language'] ?? '')),
            'country' => trim((string) ($data['country'] ?? '')),
            'game' => trim((string) ($data['game'] ?? '')),
        ];
        $request->user()->mergePref(['saved_search' => $saved]);

        return back();
    }

    public function remember(Request $request): JsonResponse
    {
        $data = $request->validate(['q' => ['required', 'string', 'min:2', 'max:80']]);
        RecentSearches::remember($request->user(), $data['q']);

        return response()->json(['recent' => RecentSearches::list($request->user())]);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<User>
     */
    private function search(array $filters): Builder
    {
        return TeenMode::hideFrom(User::query(), request()->user())
            ->whereNull('banned_at')->whereNull('frozen_at')
            ->when($filters['q'] ?? null, function (Builder $query, string $q) {
                $words = preg_split('/\s+/', trim($q));
                if ($words === false) {
                    return $query;
                }
                foreach ($words as $word) {
                    $query->where(fn (Builder $w) => $w
                        ->where('first_name', 'like', "{$word}%")
                        ->orWhere('last_name', 'like', "{$word}%")
                        ->orWhere('username', 'like', "{$word}%"));
                }

                return $query;
            })
            ->when($filters['city'] ?? null, fn (Builder $q, string $city) => $q->where('city', 'like', "{$city}%"))
            ->when($filters['gender'] ?? null, fn (Builder $q, string $gender) => $q->where('gender', $gender))
            ->when($filters['online'] ?? false, fn (Builder $q) => $q->where('last_seen_at', '>=', now()->subMinutes(5)))
            ->when($filters['language'] ?? null, fn (Builder $q, string $code) => $q->whereJsonContains('preferences->languages', $code))
            ->when($filters['country'] ?? null, fn (Builder $q, string $country) => $q->where('country', 'like', $country.'%'))
            ->when($filters['game'] ?? null, function (Builder $q, string $game) {
                $like = '%'.addcslashes($game, '%_\\').'%';
                $ids = Game::query()->where('name', 'like', $like)->pluck('id');
                $q->where(function (Builder $inner) use ($like, $ids) {
                    $inner->where(fn (Builder $playing) => $playing->where('playing_kind', 'game')->where('playing_label', 'like', $like));
                    if ($ids->isNotEmpty()) {
                        $inner->orWhereExists(fn ($sub) => $sub->from('follows')
                            ->whereColumn('follows.user_id', 'users.id')
                            ->where('kind', Follow::GAME)
                            ->whereIn('subject_id', $ids));
                    }
                });
            });
    }

    /**
     * @return array{q: string, city: string, gender: string, online: bool, language: string, country: string, game: string}|null
     */
    private function savedFilters(User $user): ?array
    {
        if (! app(Plugins::class)->on('saved_search')) {
            return null;
        }
        $saved = $user->pref('saved_search');
        if (! is_array($saved)) {
            return null;
        }

        return [
            'q' => (string) ($saved['q'] ?? ''),
            'city' => (string) ($saved['city'] ?? ''),
            'gender' => (string) ($saved['gender'] ?? ''),
            'online' => (bool) ($saved['online'] ?? false),
            'language' => (string) ($saved['language'] ?? ''),
            'country' => (string) ($saved['country'] ?? ''),
            'game' => (string) ($saved['game'] ?? ''),
        ];
    }
}
