<?php

namespace App\Services\Party;

use App\Models\Game;
use App\Models\PartyPost;
use App\Models\TeammateProfile;
use App\Models\User;
use App\Models\UserBlock;
use App\Notifications\PartyInvite;
use App\Services\FriendshipService;
use App\Support\TeenMode;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Підбір тімейтів 2.0: анкета гравця й сумісність із поясненням «чому підходить».
 *
 * Бали: спільні ігри (головне), мова, час гри, рівень, платформа, мікрофон, «шукає зараз» і онлайн.
 * Без спільної мови (коли обидва її вказали) людина в підбір не потрапляє — грати разом не вийде.
 */
class Teammates
{
    /** Хто не заходив стільки днів, того не пропонуємо: не відповість. */
    public const AWAY_DAYS = 21;

    /** Скільки триває «Шукаю зараз». */
    public const LOOKING_HOURS = 2;

    /** Анкети, не оновлені стільки днів, у підбір не потрапляють (крім тих, хто шукає зараз). */
    public const STALE_DAYS = 60;

    public function __construct(private readonly FriendshipService $friendships) {}

    public function profile(User $user): ?TeammateProfile
    {
        return TeammateProfile::query()->where('user_id', $user->id)->first();
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function save(User $user, array $data): TeammateProfile
    {
        $games = Game::query()->where('is_published', true)->whereIn('slug', $data['games'] ?? [])->limit(8)->pluck('id')->all();

        return TeammateProfile::query()->updateOrCreate(['user_id' => $user->id], [
            'games' => array_values(array_map('intval', $games)),
            'languages' => array_values(array_unique($data['languages'] ?? [])),
            'times' => array_values(array_unique($data['times'] ?? [])),
            'skill' => $data['skill'] ?? null,
            'platform' => $data['platform'] ?? null,
            'mic' => (bool) ($data['mic'] ?? false),
            'note' => filled($data['note'] ?? null) ? trim((string) $data['note']) : null,
            'visible' => (bool) ($data['visible'] ?? true),
        ]);
    }

    public function looking(User $user, bool $on): TeammateProfile
    {
        $profile = $this->profile($user);
        abort_unless($profile !== null, 422, 'Спершу заповніть анкету тімейта.');
        $profile->update(['looking_until' => $on ? now()->addHours(self::LOOKING_HOURS) : null, 'visible' => $on ? true : $profile->visible]);

        return $profile;
    }

    /**
     * Найкращі тімейти для людини (від найсумісніших).
     *
     * @return list<array<string, mixed>>
     */
    public function matches(User $viewer, ?int $gameId = null, int $limit = 30, ?TeammateProfile $wanted = null): array
    {
        $mine = $wanted ?? $this->withHours($this->profile($viewer));
        if (! $mine) {
            return [];
        }

        $friends = array_flip($this->friendships->friendIds($viewer));
        $pairs = $this->candidates($viewer)
            ->filter(fn (TeammateProfile $other) => $gameId === null || in_array($gameId, $other->games ?? [], true))
            ->map(fn (TeammateProfile $other) => [$other, $this->score($mine, $other)])
            ->filter(fn (array $pair) => $pair[1] !== null);
        // Репутація тімейта: люди зі скаргами — в кінці, з добрими відгуками — трохи вище.
        $rep = app(Reputation::class)->scores(array_values($pairs->map(fn (array $pair) => $pair[0]->user_id)->all()));
        $scored = $pairs
            ->sortByDesc(fn (array $pair) => $pair[1]['score'] + (($rep[$pair[0]->user_id] ?? 0) < 0 ? -1000 : min($rep[$pair[0]->user_id] ?? 0, 10) * 2))
            ->take($limit)
            ->values();

        $games = $this->gameNames($scored->flatMap(fn (array $pair) => $pair[0]->games ?? [])->all());

        return array_values($scored->map(fn (array $pair) => $this->card($pair[0], $pair[1], $games, isset($friends[$pair[0]->user_id])))->all());
    }

    /**
     * Хто підходить у паті: ті, хто грає в гру паті, — спершу ті, хто шукає зараз.
     *
     * @return list<array<string, mixed>>
     */
    public function forParty(PartyPost $party, User $owner, int $limit = 8): array
    {
        $party->loadMissing('members');
        $taken = $party->members->pluck('user_id')->push($party->user_id)->all();

        // Шукаємо під саме оголошення: його мова, час і платформа важливіші за анкету автора.
        $mine = $this->withHours($this->profile($owner));
        if ($mine === null) {
            return [];
        }
        $start = $party->starts_at ?? now();
        $wanted = $mine->replicate()->fill([
            'languages' => $party->language !== null ? [$party->language] : $mine->languages,
            'times' => self::times([[$start->copy()->setTimezone('Europe/Kyiv')->dayOfWeekIso - 1, (int) $start->copy()->setTimezone('Europe/Kyiv')->format('G')]]),
            'platform' => $party->platform ?? $mine->platform,
        ]);
        $people = array_values(array_filter(
            $this->matches($owner, $party->game_id, $limit + count($taken) + 10, $wanted),
            fn (array $row) => ! in_array($row['user']['id'], $taken, true),
        ));
        if ($party->age_min !== null) {
            $young = User::query()->whereIn('id', array_map(fn (array $row) => $row['user']['id'], $people))->whereNotNull('birthday')
                ->where('birthday', '>', now()->subYears($party->age_min))->pluck('id')->all();
            $people = array_values(array_filter($people, fn (array $row) => ! in_array($row['user']['id'], $young, true)));
        }

        return array_slice($people, 0, $limit);
    }

    /** Запросити гравця у своє відкрите паті (сповіщення з посиланням). */
    public function invite(PartyPost $party, User $from, User $to): void
    {
        $party->loadMissing('members');
        abort_unless($party->user_id === $from->id, 403);
        abort_unless($party->isOpen(), 422, 'Оголошення вже закрите.');
        abort_if($party->members->count() + 1 >= $party->slots, 422, 'Місць більше немає.');
        abort_if($to->id === $from->id || $party->hasMember($to), 422, 'Ця людина вже в паті.');
        abort_if(UserBlock::either($from, $to), 403);
        abort_if(TeenMode::shields($to, $from), 422, 'Людина не шукає тімейтів.');
        abort_unless($this->profile($to)?->visible === true, 422, 'Людина не шукає тімейтів.');

        $key = 'party-invite:'.$from->id;
        abort_if(RateLimiter::tooManyAttempts($key, 20), 429, 'Забагато запрошень — спробуйте пізніше.');
        RateLimiter::hit($key, 3600);
        $once = 'party-invite:'.$party->id.':'.$to->id;
        abort_if(RateLimiter::tooManyAttempts($once, 1), 422, 'Цю людину вже запрошено.');
        RateLimiter::hit($once, 86400);

        $to->notify(new PartyInvite($from, $party));
    }

    /**
     * Видимі анкети, крім своєї, заблокованих в обидва боки й давно не оновлених.
     *
     * @return Collection<int, TeammateProfile>
     */
    public function candidates(User $viewer): Collection
    {
        $blocked = UserBlock::query()->where('user_id', $viewer->id)->pluck('blocked_id')
            ->merge(UserBlock::query()->where('blocked_id', $viewer->id)->pluck('user_id'))->all();

        $people = TeammateProfile::query()
            ->with('user')
            ->where('visible', true)
            ->where('user_id', '!=', $viewer->id)
            ->whereNotIn('user_id', $blocked)
            ->whereHas('user', fn ($q) => $q->whereNull('banned_at')->where('last_seen_at', '>=', now()->subDays(self::AWAY_DAYS)))
            ->where(fn ($q) => $q->where('updated_at', '>=', now()->subDays(self::STALE_DAYS))->orWhere('looking_until', '>', now()))
            ->orderByDesc('looking_until')
            ->latest('updated_at')
            ->limit(600)
            ->get()
            // Підлітка й незнайомого дорослого в тімейти не зводимо.
            ->reject(fn (TeammateProfile $p) => TeenMode::shields($p->user, $viewer) || TeenMode::shields($viewer, $p->user))
            ->toBase();
        // Хто не вказав час в анкеті, але позначив вільні години, — беремо їх.
        $hours = DB::table('play_hours')->whereIn('user_id', $people->filter(fn (TeammateProfile $p) => ($p->times ?? []) === [])->pluck('user_id')->all())->get()->groupBy('user_id');

        return $people->each(fn (TeammateProfile $p) => $hours->has($p->user_id) ? $this->withHours($p, $hours->get($p->user_id)) : $p);
    }

    /**
     * Час гри з «Коли я вільний», якщо в анкеті його не вказано (лише для підрахунку, не зберігається).
     *
     * @param  Collection<int, \stdClass>|null  $rows
     * @return ($profile is null ? null : TeammateProfile)
     */
    private function withHours(?TeammateProfile $profile, ?Collection $rows = null): ?TeammateProfile
    {
        if ($profile !== null && ($profile->times ?? []) === []) {
            $rows ??= DB::table('play_hours')->where('user_id', $profile->user_id)->get();
            $profile->times = self::times(array_values($rows->map(fn (object $r) => [(int) $r->weekday, (int) $r->hour])->all()));
        }

        return $profile;
    }

    /**
     * Години тижня → «вранці, вдень, ввечері, вночі, на вихідних».
     *
     * @param  list<array{0: int, 1: int}>  $slots  [день 0–6 від понеділка, година]
     * @return list<string>
     */
    public static function times(array $slots): array
    {
        $out = [];
        foreach ($slots as [$day, $hour]) {
            $out[match (true) {
                $hour >= 5 && $hour < 12 => 'morning',
                $hour >= 12 && $hour < 17 => 'day',
                $hour >= 17 && $hour < 23 => 'evening',
                default => 'night',
            }] = true;
            if ($day >= 5) {
                $out['weekend'] = true;
            }
        }

        return array_keys($out);
    }

    /**
     * Оголошення для людини: спершу ті, що підходять за грою, мовою, часом і рівнем; заповнені — в кінці.
     *
     * @param  EloquentCollection<int, PartyPost>  $parties
     * @return array{parties: list<PartyPost>, fit: array<int, list<array<string, mixed>>>}
     */
    public function board(User $viewer, EloquentCollection $parties, int $limit = 60): array
    {
        $blocked = array_flip(Reputation::blockedIds($viewer));
        $parties = $parties->reject(fn (PartyPost $p) => $p->user_id !== $viewer->id
            && (isset($blocked[$p->user_id]) || $p->user->banned_at !== null || TeenMode::shields($p->user, $viewer)));
        $mine = $this->withHours($this->profile($viewer));
        $friends = array_flip($this->friendships->friendIds($viewer));
        $rep = app(Reputation::class)->scores(array_values($parties->pluck('user_id')->unique()->map(fn ($id) => (int) $id)->all()));
        $fit = [];
        $rank = [];
        foreach ($parties as $party) {
            [$score, $reasons] = $mine === null ? [0, []] : $this->fit($mine, $party);
            if ($score >= 40 && $party->user_id !== $viewer->id) {
                $fit[$party->id] = $reasons;
            }
            $score += (isset($friends[$party->user_id]) ? 25 : 0) - (($rep[$party->user_id] ?? 0) < 0 ? 30 : 0);
            $rank[$party->id] = [
                $party->bumped_until?->isFuture() ? 0 : 1,
                $party->members->count() + 1 >= $party->slots ? 1 : 0,
                -$score,
                ($party->starts_at ?? $party->created_at)->getTimestamp(),
            ];
        }

        return ['parties' => array_values($parties->sort(fn (PartyPost $a, PartyPost $b) => $rank[$a->id] <=> $rank[$b->id])->take($limit)->all()), 'fit' => $fit];
    }

    /**
     * @return array{0: int, 1: list<array<string, mixed>>}
     */
    private function fit(TeammateProfile $mine, PartyPost $party): array
    {
        $score = 0;
        $reasons = [];
        if ($party->game_id !== null && in_array($party->game_id, $mine->games ?? [], true)) {
            $score += 40;
            $reasons[] = ['type' => 'game', 'name' => (string) $party->game?->name];
        }
        if ($party->language !== null && ($mine->languages ?? []) !== []) {
            $shared = in_array($party->language, $mine->languages, true);
            $score += $shared ? 15 : -60;
            if ($shared) {
                $reasons[] = ['type' => 'language'];
            }
        }
        $start = ($party->starts_at ?? now())->copy()->setTimezone('Europe/Kyiv');
        $times = array_values(array_intersect(self::times([[$start->dayOfWeekIso - 1, (int) $start->format('G')]]), $mine->times ?? []));
        if ($times !== []) {
            $score += 15;
            $reasons[] = ['type' => 'time', 'times' => $times];
        }
        if ($party->style !== null && $mine->skill !== null && ($party->style === 'tryhard') === in_array($mine->skill, ['mid', 'pro'], true)) {
            $score += 8;
            $reasons[] = ['type' => 'skill_near'];
        }
        if ($party->platform !== null && $mine->platform !== null) {
            $score += $party->platform === $mine->platform ? 10 : -20;
            if ($party->platform === $mine->platform) {
                $reasons[] = ['type' => 'platform'];
            }
        }
        if ($party->mic_required) {
            $score += $mine->mic ? 5 : -10;
        }

        return [$score, $reasons];
    }

    /**
     * Сумісність двох анкет: бали 0–100 і причини-коди (підписи робить клієнт через tr()).
     * null — разом не пограють (немає спільної мови).
     *
     * @return array{score: int, reasons: list<array<string, mixed>>, games: list<int>}|null
     */
    public function score(TeammateProfile $a, TeammateProfile $b): ?array
    {
        $langA = $a->languages ?? [];
        $langB = $b->languages ?? [];
        if ($langA !== [] && $langB !== [] && array_intersect($langA, $langB) === []) {
            return null;
        }

        $score = 0;
        $reasons = [];
        $games = array_values(array_intersect($a->games ?? [], $b->games ?? []));
        if ($games !== []) {
            $score += 40 + min(10, (count($games) - 1) * 5);
        }
        if ($langA !== [] && $langB !== []) {
            $score += 12;
            $reasons[] = ['type' => 'language'];
        }
        $times = array_values(array_intersect($a->times ?? [], $b->times ?? []));
        if ($times !== []) {
            $score += 15;
            $reasons[] = ['type' => 'time', 'times' => $times];
        }
        $levels = array_keys(TeammateProfile::SKILLS);
        if ($a->skill && $b->skill) {
            $gap = abs((int) array_search($a->skill, $levels, true) - (int) array_search($b->skill, $levels, true));
            $score += [0 => 10, 1 => 5][$gap] ?? 0;
            if ($gap <= 1) {
                $reasons[] = ['type' => $gap === 0 ? 'skill_same' : 'skill_near'];
            }
        }
        if ($a->platform && $a->platform === $b->platform) {
            $score += 5;
            $reasons[] = ['type' => 'platform'];
        }
        if ($a->mic && $b->mic) {
            $score += 5;
            $reasons[] = ['type' => 'mic'];
        }
        if ($b->isLooking()) {
            $score += 10;
            $reasons[] = ['type' => 'looking'];
        }
        if ($b->user->is_online) {
            $score += 3;
        }

        return ['score' => min(100, $score), 'reasons' => $reasons, 'games' => $games];
    }

    /**
     * @param  array{score: int, reasons: list<array<string, mixed>>, games: list<int>}  $match
     * @param  array<int, string>  $names
     * @return array<string, mixed>
     */
    public function card(TeammateProfile $profile, array $match, array $names, bool $friend): array
    {
        $shared = array_values(array_filter(array_map(fn (int $id) => $names[$id] ?? null, $match['games'])));

        return [
            'user' => $profile->user->toCard(),
            'score' => $match['score'],
            'reasons' => [...array_map(fn (string $name) => ['type' => 'game', 'name' => $name], array_slice($shared, 0, 2)), ...$match['reasons']],
            'games' => array_values(array_filter(array_map(fn (int $id) => $names[$id] ?? null, $profile->games ?? []))),
            'skill' => $profile->skill,
            'platform' => $profile->platform,
            'mic' => $profile->mic,
            'note' => $profile->note,
            'looking' => $profile->isLooking(),
            'friend' => $friend,
        ];
    }

    /**
     * @param  array<int, int>  $ids
     * @return array<int, string>
     */
    public function gameNames(array $ids): array
    {
        return $ids === [] ? [] : Game::query()->whereIn('id', array_unique($ids))->pluck('name', 'id')->all();
    }

    /**
     * Анкета для форми (ігри — slug і назва).
     *
     * @return array<string, mixed>|null
     */
    public function form(User $user): ?array
    {
        $profile = $this->profile($user);
        if (! $profile) {
            return null;
        }
        $games = Game::query()->whereIn('id', $profile->games ?? [])->get(['slug', 'name']);

        return [
            'games' => array_values($games->map(fn (Game $g) => ['slug' => $g->slug, 'name' => $g->name])->all()),
            'languages' => $profile->languages ?? [],
            'times' => $profile->times ?? [],
            'skill' => $profile->skill,
            'platform' => $profile->platform,
            'mic' => $profile->mic,
            'note' => $profile->note,
            'visible' => $profile->visible,
            'looking_until' => $profile->isLooking() ? $profile->looking_until?->toIso8601String() : null,
        ];
    }
}
