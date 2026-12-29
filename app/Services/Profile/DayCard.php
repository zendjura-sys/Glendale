<?php

namespace App\Services\Profile;

use App\Models\PlayedPlace;
use App\Models\Track;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Notify\DayRecap;
use App\Support\Modules\ModuleManager;
use App\Support\ProfileBlocks;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Ігрова картка дня для сторіс: у що грав, скільки, хто з друзів теж грав і музика дня.
 * Картинку людина викладає де завгодно, тому сюди потрапляє лише те, що видно в її профілі всім:
 * закритий профіль, «невидимий» і прибрані блоки не дають на картку нічого зайвого.
 */
class DayCard
{
    public const STYLES = ['poster', 'receipt', 'minimal'];

    public const PARTS = ['games', 'mates', 'track'];

    public function __construct(
        private readonly ModuleManager $modules,
        private readonly FriendshipService $friends,
        private readonly DayRecap $recap,
    ) {}

    /**
     * Зранку, поки сьогодні ще порожньо, показуємо вчорашній день.
     *
     * @return array{date: string, games: list<array{name: string, minutes: int|null}>, minutes: int, mates: list<string>, track: array{title: string, artist: string, cover: string|null}|null, closed: bool}
     */
    public function for(User $user): array
    {
        $day = CarbonImmutable::now($this->recap->zone($user))->startOfDay();
        $today = $this->day($user, $day);
        if ($today['games'] !== [] || $today['track'] !== null || $today['closed']) {
            return $today;
        }
        $yesterday = $this->day($user, $day->subDay());

        return $yesterday['games'] !== [] || $yesterday['track'] !== null ? $yesterday : $today;
    }

    /**
     * @return array{date: string, games: list<array{name: string, minutes: int|null}>, minutes: int, mates: list<string>, track: array{title: string, artist: string, cover: string|null}|null, closed: bool}
     */
    private function day(User $user, CarbonImmutable $day): array
    {
        $closed = ! $this->open($user);
        $games = ! $closed && $this->showsGames($user) ? $this->games($user, $day) : [];

        return [
            'date' => $day->toDateString(),
            'games' => $games,
            'minutes' => array_sum(array_map(fn (array $g) => (int) $g['minutes'], $games)),
            'mates' => $games === [] || $user->pref('together_off') ? [] : $this->mates($user, $day),
            'track' => ! $closed && $user->showsListening() && $this->modules->enabled('music') && in_array('track', ProfileBlocks::shown($user), true)
                ? $this->track($user, $day) : null,
            'closed' => $closed,
        ];
    }

    private function open(User $user): bool
    {
        return ! $user->is_private && ! $user->hiddenFrom(null);
    }

    private function showsGames(User $user): bool
    {
        return in_array('games', ProfileBlocks::shown($user), true);
    }

    /** @return list<array{name: string, minutes: int|null}> */
    private function games(User $user, CarbonImmutable $day): array
    {
        $games = [];
        foreach (DB::table('play_minutes')->where('user_id', $user->id)->where('day', $day->toDateString())->where('minutes', '>', 0)
            ->orderByDesc('minutes')->limit(4)->get(['label', 'minutes']) as $row) {
            $games[mb_strtolower((string) $row->label)] = ['name' => (string) $row->label, 'minutes' => (int) $row->minutes];
        }
        // Час рахуємо не всім (баланс гри можна вимкнути) — тоді на картці лише назви.
        $names = DB::table('play_days')->join('games', 'games.id', '=', 'play_days.subject_id')
            ->where('play_days.user_id', $user->id)->where('play_days.kind', PlayedPlace::GAME)->where('play_days.day', $day->toDateString())
            ->orderBy('games.name')->limit(4)->pluck('games.name');
        foreach ($names as $name) {
            $games[mb_strtolower((string) $name)] ??= ['name' => (string) $name, 'minutes' => null];
        }

        return array_slice(array_values($games), 0, 4);
    }

    /**
     * Друзі, які того дня грали в ту саму гру й самі показують ігри в профілі.
     *
     * @return list<string>
     */
    private function mates(User $user, CarbonImmutable $day): array
    {
        $friends = $this->friends->friendIds($user);
        if ($friends === []) {
            return [];
        }
        $hidden = array_map('intval', (array) $user->pref('together_hidden', []));
        $ids = DB::table('play_days as mine')
            ->join('play_days as other', fn ($join) => $join->on('other.day', '=', 'mine.day')->on('other.kind', '=', 'mine.kind')->on('other.subject_id', '=', 'mine.subject_id'))
            ->where('mine.user_id', $user->id)->where('mine.day', $day->toDateString())
            ->whereIn('other.user_id', array_diff($friends, $hidden))->distinct()->limit(30)->pluck('other.user_id');

        return array_values(User::query()->whereIn('id', $ids)->orderBy('id')->get()
            ->filter(fn (User $u) => $this->open($u) && $this->showsGames($u) && ! $u->pref('together_off'))
            ->take(3)->map(fn (User $u) => $u->first_name ?: $u->name)->all());
    }

    /** @return array{title: string, artist: string, cover: string|null}|null */
    private function track(User $user, CarbonImmutable $day): ?array
    {
        $row = DB::table('music_plays')->where('user_id', $user->id)
            ->where('played_at', '>=', $day->utc())->where('played_at', '<', $day->addDay()->utc())
            ->groupBy('title', 'artist')->selectRaw('title, artist, MAX(track_id) as track_id, COUNT(*) as total')
            ->orderByDesc('total')->orderBy('title')->first();
        if ($row === null) {
            return null;
        }
        $cover = $row->track_id === null ? null : Track::query()->whereKey($row->track_id)->value('cover_path');

        return ['title' => (string) $row->title, 'artist' => (string) $row->artist, 'cover' => is_string($cover) ? $cover : null];
    }
}
