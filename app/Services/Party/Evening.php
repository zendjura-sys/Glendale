<?php

namespace App\Services\Party;

use App\Models\Follow;
use App\Models\Game;
use App\Models\GameBacklog;
use App\Models\GameNight;
use App\Models\Movie;
use App\Models\ReadyToPlay;
use App\Models\TeammateProfile;
use App\Models\User;
use App\Notifications\GameNightNotice;
use App\Notifications\MovieNightNotice;
use App\Services\Cinema\MovieNights;
use App\Services\Cinema\WatchParties;
use App\Services\Friends\FriendCall;
use App\Services\Friends\FriendList;
use App\Services\FriendshipService;
use App\Services\Moderation\ContentFilter;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

/**
 * «Пограти разом»: хто з друзів вільний, спільна гра чи фільм і час — на одному екрані.
 * Свого тут нічого не зберігаємо: «зараз» — це паті або спільний перегляд, «пізніше» — ігровий чи кіновечір.
 *
 * @phpstan-type Pick array{id: int, title: string, image: string|null, friends: list<int>}
 */
class Evening
{
    public const MAX_FRIENDS = 19;

    /** За скільки хвилин до початку нагадуємо. */
    public const REMIND_MINUTES = 15;

    private const SHOWN = 16;

    private const OTHERS = 200;

    private const PICKS = 8;

    /** Скільки друзів обрано наперед. */
    private const PRESET = 5;

    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly FriendList $list,
        private readonly Plugins $plugins,
        private readonly ModuleManager $modules,
        private readonly NetworkModes $modes,
    ) {}

    /**
     * Що можна зібрати в режимі глядача: гру, фільм чи нічого (тоді й кнопки немає).
     *
     * @return list<'game'|'movie'>
     */
    public function kinds(): array
    {
        if (! $this->plugins->on('evening')) {
            return [];
        }

        return array_values(array_filter([
            $this->modules->enabled('party') && $this->plugins->on('game_nights') ? 'game' : null,
            $this->modules->enabled('cinema') && $this->plugins->on('movie_night') ? 'movie' : null,
        ]));
    }

    /** @return array<string, mixed> */
    public function state(User $user): array
    {
        $kinds = $this->kinds();
        $friends = $this->friends($user);
        $ids = array_column($friends, 'id');

        return [
            'kinds' => $kinds,
            'friends' => $friends,
            'others' => $this->others($user, $ids),
            'games' => in_array('game', $kinds, true) ? $this->games($user, $ids) : [],
            'movies' => in_array('movie', $kinds, true) ? $this->movies($user, $ids) : [],
            'times' => $this->times($user),
        ];
    }

    /**
     * @param  list<int>  $friendIds
     * @param  string  $title  назва гри, якої немає в каталозі (тоді $subject — null)
     * @return array{href: string, invited: int, message: string}
     */
    public function start(User $user, string $kind, ?int $subject, array $friendIds, ?CarbonInterface $at, string $title = ''): array
    {
        abort_unless(in_array($kind, $this->kinds(), true), 404);
        app(ContentFilter::class)->ensureCanPost($user);
        $friends = $this->invitable($user, $friendIds, $kind);
        abort_if($friends === [], 422, 'Оберіть друзів, яких хочете покликати.');

        if ($kind === 'game') {
            $game = $subject === null ? null : Game::query()->published()->findOrFail($subject);
            $title = $game !== null ? $game->name : trim((string) app(ContentFilter::class)->clean($title));
            abort_if($title === '', 422, 'Оберіть гру.');

            return $at === null ? $this->playNow($user, $game, $title, $friends) : $this->playLater($user, $game, $title, $friends, $at);
        }
        $movie = Movie::query()->published()->findOrFail($subject);

        return $at === null ? $this->watchNow($user, $movie, $friends) : $this->watchLater($user, $movie, $friends, $at);
    }

    /** Щохвилини: нагадування про призначені ігрові вечори (кіновечори нагадують самі). */
    public function remind(): int
    {
        $soon = GameNight::query()->with(['user', 'game'])->where('status', 'set')->whereNull('reminded_at')
            ->whereBetween('starts_at', [now(), now()->addMinutes(self::REMIND_MINUTES)])
            // Щойно призначене «за 5 хвилин» — запрошення вже й так нагадало.
            ->where('updated_at', '<=', now()->subMinutes(self::REMIND_MINUTES))->get();
        foreach ($soon as $night) {
            DB::table('game_nights')->where('id', $night->id)->update(['reminded_at' => now()]);
            $people = $night->members()->wherePivot('status', '!=', 'declined')->get()->push($night->user)->filter();
            foreach ($people as $person) {
                $person->notify(new GameNightNotice($night->user, $night, 'soon'));
            }
        }

        return $soon->count();
    }

    /**
     * Спершу ті, хто сам сказав «готовий», далі — хто в мережі, хто грає, і хто позначив цей вечір вільним.
     * «Невидимку» в мережі не видаємо, а «Не турбувати» й тихі години — не чіпаємо.
     *
     * @return list<array<string, mixed>>
     */
    private function friends(User $user): array
    {
        $ids = array_values(array_diff($this->friendships->friendIds($user), Reputation::blockedIds($user)));
        if ($ids === []) {
            return [];
        }
        $zones = $this->list->zones($user);
        $why = [];
        $local = now()->setTimezone(UserTime::zone($user));
        if ($this->plugins->on('free_time')) {
            $why = array_fill_keys(DB::table('play_hours')->whereIn('user_id', $ids)->where('weekday', $local->dayOfWeekIso - 1)
                ->where('hour', '>=', max(17, $local->hour))->distinct()->pluck('user_id')->map(fn ($id) => (int) $id)->all(), 'hours');
        }
        $why = array_replace($why, array_fill_keys($zones['playing'], 'playing'), array_fill_keys($zones['online'], 'online'));
        if ($this->plugins->on('ready_to_play')) {
            $why = array_replace($why, array_fill_keys(ReadyToPlay::query()->whereIn('user_id', $ids)->where('until', '>', now())->pluck('user_id')->map(fn ($id) => (int) $id)->all(), 'ready'));
        }
        $order = ['ready' => 0, 'online' => 1, 'playing' => 2, 'hours' => 3];
        $rows = User::query()->whereIn('id', array_intersect($ids, array_keys($why)))->whereNull('banned_at')->whereNull('frozen_at')
            ->orderByDesc('last_seen_at')->limit(80)->get()
            ->reject(fn (User $f) => $f->doNotDisturb() || $f->inQuietHours())
            ->sortBy(fn (User $f) => $order[$why[$f->id]])->take(self::SHOWN)->values();
        $preset = 0;

        return array_values($rows->map(function (User $f) use ($why, &$preset) {
            $free = in_array($why[$f->id], ['ready', 'online'], true) && $preset < self::PRESET;
            $preset += $free ? 1 : 0;

            return [...$f->toCard(), 'why' => $why[$f->id], 'picked' => $free];
        })->all());
    }

    /**
     * Решта друзів за абеткою — покликати вручну. Чому їх немає серед вільних, не кажемо.
     *
     * @param  list<int>  $shown
     * @return list<array<string, mixed>>
     */
    private function others(User $user, array $shown): array
    {
        $ids = array_diff($this->friendships->friendIds($user), Reputation::blockedIds($user), $shown);

        return array_values(User::query()->whereIn('id', $ids)->whereNull('banned_at')->whereNull('frozen_at')
            ->orderBy('name')->limit(self::OTHERS)->get()->map(fn (User $f) => $f->toCard())->all());
    }

    /**
     * Ігри, у які грають і я, і ці друзі; спільних немає — просто мої.
     *
     * @param  list<int>  $friendIds
     * @return list<Pick>
     */
    private function games(User $user, array $friendIds): array
    {
        $shared = [];
        if ($friendIds !== []) {
            foreach (GameBacklog::query()->whereIn('user_id', $friendIds)->whereIn('status', [GameBacklog::PLAYING, GameBacklog::WANT])->get(['user_id', 'game_id']) as $row) {
                $shared[$row->game_id][$row->user_id] = true;
            }
            foreach (Follow::query()->whereIn('user_id', $friendIds)->where('kind', Follow::GAME)->get(['user_id', 'subject_id']) as $row) {
                $shared[$row->subject_id][$row->user_id] = true;
            }
            foreach (TeammateProfile::query()->whereIn('user_id', $friendIds)->where('visible', true)->get(['user_id', 'games']) as $row) {
                foreach ($row->games ?? [] as $id) {
                    $shared[(int) $id][$row->user_id] = true;
                }
            }
        }
        $options = app(PartyStart::class)->games($user);
        $games = Game::query()->published()->whereIn('slug', array_column($options, 'slug'))->get()->keyBy('slug');
        $out = [];
        foreach ($options as $option) {
            $game = $games->get($option['slug']);
            if ($game !== null) {
                $out[] = ['id' => $game->id, 'title' => $game->name, 'image' => $option['cover'], 'friends' => array_keys($shared[$game->id] ?? [])];
            }
        }

        return $this->top($out);
    }

    /**
     * Фільми з мого «Буду дивитися», які планують і друзі; далі — решта мого списку й популярне.
     *
     * @param  list<int>  $friendIds
     * @return list<Pick>
     */
    private function movies(User $user, array $friendIds): array
    {
        $open = $friendIds === [] ? [] : User::query()->whereIn('id', $friendIds)->get()
            ->reject(fn (User $f) => $f->pref('show_watching', true) === false)->modelKeys();
        $planned = DB::table('movie_user')->whereIn('user_id', $open)->where('status', 'planned')->get(['user_id', 'movie_id'])
            ->groupBy('movie_id')->map(fn ($rows) => array_values($rows->map(fn (object $r) => (int) $r->user_id)->all()))->all();
        $mine = Movie::query()->published()->whereIn('id', DB::table('movie_user')->where('user_id', $user->id)->where('status', 'planned')->orderByDesc('updated_at')->limit(60)->pluck('movie_id'))->get();
        $rest = $mine->count() >= self::PICKS ? collect() : Movie::query()->published()->whereNotIn('id', $mine->modelKeys())->orderByDesc('views_count')->limit(self::PICKS)->get();

        return $this->top(array_values($mine->concat($rest)->map(fn (Movie $m) => ['id' => $m->id, 'title' => $m->title, 'image' => $m->poster, 'friends' => $planned[$m->id] ?? []])->all()));
    }

    /**
     * @param  list<Pick>  $picks
     * @return list<Pick>
     */
    private function top(array $picks): array
    {
        usort($picks, fn (array $a, array $b) => count($b['friends']) <=> count($a['friends']));

        return array_slice($picks, 0, self::PICKS);
    }

    /**
     * «Зараз» — порожній час; далі найближчі зручні години за годинником людини.
     *
     * @return list<string|null>
     */
    private function times(User $user): array
    {
        $now = now()->setTimezone(UserTime::zone($user));
        $times = [null];
        foreach ([[0, 19], [0, 20], [0, 21], [0, 22], [1, 19], [1, 20], [1, 21]] as [$day, $hour]) {
            $at = $now->copy()->addDays($day)->setTime($hour, 0);
            if ($at->gt($now->copy()->addMinutes(20)) && count($times) < 5) {
                $times[] = $at->copy()->utc()->toIso8601String();
            }
        }

        return $times;
    }

    /**
     * Лише друзі, у чиєму режимі є цей розділ: інакше запрошення вело б на закриту сторінку.
     *
     * @param  list<int>  $ids
     * @return list<int>
     */
    private function invitable(User $user, array $ids, string $kind): array
    {
        $ids = array_diff(array_intersect($ids, $this->friendships->friendIds($user)), Reputation::blockedIds($user));
        $module = $kind === 'game' ? 'party' : 'cinema';

        return array_slice(array_values(User::query()->whereIn('id', $ids)->whereNull('banned_at')->whereNull('frozen_at')->get()
            ->filter(fn (User $f) => in_array($module, $this->modes->modulesFor($f), true))->modelKeys()), 0, self::MAX_FRIENDS);
    }

    /**
     * @param  list<int>  $friends
     * @return array{href: string, invited: int, message: string}
     */
    private function playNow(User $user, ?Game $game, string $title, array $friends): array
    {
        ['party' => $party, 'invited' => $invited] = app(FriendCall::class)->gather($user, $game, $friends, $title);
        $room = app(PartyBoard::class)->voiceRoom($party);

        return ['href' => '/party/'.$party->id.'?voice='.$room['id'], 'invited' => $invited,
            'message' => $invited > 0 ? 'Паті зібрано — друзі отримали запрошення.' : 'Цих друзів ви вже кликали.'];
    }

    /**
     * @param  list<int>  $friends
     * @return array{href: string, invited: int, message: string}
     */
    private function playLater(User $user, ?Game $game, string $title, array $friends, CarbonInterface $at): array
    {
        $this->limit($user);
        $night = DB::transaction(function () use ($user, $game, $title, $friends, $at) {
            $night = GameNight::query()->create(['user_id' => $user->id, 'title' => 'Вечір: '.mb_substr($title, 0, 70), 'status' => 'set', 'starts_at' => $at, 'game_id' => $game?->id]);
            $time = $night->options()->create(['kind' => 'time', 'starts_at' => $at]);
            if ($game !== null) {
                $night->options()->create(['kind' => 'game', 'game_id' => $game->id]);
            }
            DB::table('game_night_votes')->insert(['game_night_option_id' => $time->id, 'user_id' => $user->id]);
            // Паті з голосовою вже є, але в складі лише ті, хто відповість «Буду».
            app(GameNightParty::class)->create($night, $user, count($friends) + 1);
            $night->members()->attach($friends, ['status' => 'invited']);

            return $night;
        });
        foreach (User::query()->whereIn('id', $friends)->get() as $friend) {
            $friend->notify(new GameNightNotice($user, $night, 'invite'));
        }

        return ['href' => '/game-nights/'.$night->id, 'invited' => count($friends), 'message' => 'Вечір призначено — нагадаємо всім перед початком.'];
    }

    /**
     * @param  list<int>  $friends
     * @return array{href: string, invited: int, message: string}
     */
    private function watchNow(User $user, Movie $movie, array $friends): array
    {
        $this->limit($user);
        $party = app(WatchParties::class)->create($movie, $user, null);
        foreach (User::query()->whereIn('id', $friends)->get() as $friend) {
            $friend->notify(new MovieNightNotice($user->name.' кличе дивитися «'.$movie->title.'» разом', '/watch/'.$party->code, $user->id));
        }

        return ['href' => '/watch/'.$party->code, 'invited' => count($friends), 'message' => 'Кімнату відкрито — друзі отримали запрошення.'];
    }

    /**
     * @param  list<int>  $friends
     * @return array{href: string, invited: int, message: string}
     */
    private function watchLater(User $user, Movie $movie, array $friends, CarbonInterface $at): array
    {
        $this->limit($user);
        $night = app(MovieNights::class)->create($user, mb_substr($movie->title, 0, 80), $at, [$movie->id], $friends);

        return ['href' => '/cinema/nights?night='.$night->id, 'invited' => count($friends), 'message' => 'Вечір призначено — нагадаємо всім перед початком.'];
    }

    private function limit(User $user): void
    {
        $key = 'evening:'.$user->id;
        abort_if(RateLimiter::tooManyAttempts($key, 10), 429, 'Забагато запрошень — спробуйте пізніше.');
        RateLimiter::hit($key, 3600);
    }
}
