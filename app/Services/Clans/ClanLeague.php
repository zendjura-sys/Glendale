<?php

namespace App\Services\Clans;

use App\Models\Clan;
use App\Models\ClanLeagueEntry;
use App\Models\ClanLeagueMatch;
use App\Models\ClanLeagueSeason;
use App\Models\ClanMember;
use App\Models\ClanNews;
use App\Models\User;
use App\Notifications\ClanLeagueNotice;
use App\Services\Games\FaceitResults;
use App\Support\Plugins\Plugins;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;

/**
 * Сезонна ліга кланів: заявки, виклики на матчі, результат із підтвердженням обох сторін
 * (або рішенням модератора), рейтинг ELO (старт 1000, K = 32), таблиця й підсумки сезону.
 */
class ClanLeague
{
    public const K = 32;

    /** Ранг, з якого учасник веде справи клану в лізі (офіцер); засновник — завжди. */
    public const MANAGER_RANK = 4;

    public function __construct(private readonly ClanService $clans) {}

    /** Сезон для показу: відкритий (найближчий), інакше останній завершений. */
    public function current(): ?ClanLeagueSeason
    {
        return ClanLeagueSeason::query()->with('game')->where('status', ClanLeagueSeason::STATUS_OPEN)->orderBy('starts_at')->first()
            ?? ClanLeagueSeason::query()->with('game')->latest('finished_at')->latest('id')->first();
    }

    /** Лідер чи офіцер клану — може подати заявку, викликати, приймати й звітувати. */
    public function canManage(Clan $clan, ?User $user): bool
    {
        $member = $this->clans->member($clan, $user);

        return $member !== null && ($member->user_id === $clan->owner_id || $member->rank >= self::MANAGER_RANK);
    }

    public function entry(ClanLeagueSeason $season, Clan $clan): ?ClanLeagueEntry
    {
        return ClanLeagueEntry::query()->where('season_id', $season->id)->where('clan_id', $clan->id)->first();
    }

    // ── Персонал ──────────────────────────────────────────────────────────────

    /**
     * @param  array{title: string, starts_at: CarbonInterface, ends_at: CarbonInterface, game_id?: int|null}  $data
     */
    public function createSeason(User $staff, array $data): ClanLeagueSeason
    {
        $season = ClanLeagueSeason::query()->create([
            'title' => $data['title'],
            'game_id' => $data['game_id'] ?? null,
            'starts_at' => $data['starts_at'],
            'ends_at' => $data['ends_at'],
            'status' => ClanLeagueSeason::STATUS_OPEN,
            'created_by' => $staff->id,
        ]);
        $this->audit($staff, 'clan_league.season.create', ['season' => $season->id, 'title' => $season->title]);

        return $season;
    }

    /** Модератор зараховує результат спірного (чи незатвердженого) матчу. */
    public function resolve(User $staff, ClanLeagueMatch $match, int $home, int $away): ClanLeagueMatch
    {
        $match = DB::transaction(function () use ($staff, $match, $home, $away) {
            $locked = ClanLeagueMatch::query()->lockForUpdate()->findOrFail($match->id);
            if (! in_array($locked->status, [ClanLeagueMatch::ACCEPTED, ClanLeagueMatch::REPORTED, ClanLeagueMatch::DISPUTED], true)) {
                throw ValidationException::withMessages(['match' => 'Цей матч уже закрито.']);
            }
            $this->ensureSeasonOpen($locked->season);
            $locked->fill(['home_score' => $home, 'away_score' => $away, 'resolved_by' => $staff->id]);
            $this->apply($locked, ClanLeagueMatch::RESOLVED);

            return $locked;
        });
        $this->audit($staff, 'clan_league.match.resolve', ['match' => $match->id, 'score' => "{$home}:{$away}"]);
        foreach ([$match->home, $match->away] as $clan) {
            $this->clans->log($clan, $staff, 'league', "Модератор зарахував матч ліги: {$match->home->display_name} {$home}:{$away} {$match->away->display_name}");
        }
        $this->notifyManagers([$match->home, $match->away], "Модератор зарахував результат матчу {$home}:{$away}.", $match, $staff->id);

        return $match;
    }

    /** Завершує сезон: місця, новина в кожному клані-учаснику й сповіщення учасникам. */
    public function finishSeason(User $staff, ClanLeagueSeason $season): ClanLeagueSeason
    {
        if (! $season->isOpen()) {
            throw ValidationException::withMessages(['season' => 'Сезон уже завершено.']);
        }
        $rows = DB::transaction(function () use ($season) {
            // Незіграні матчі сезону скасовуються: рейтинг уже не зміниться.
            ClanLeagueMatch::query()->where('season_id', $season->id)->whereIn('status', ClanLeagueMatch::PENDING)->update(['status' => ClanLeagueMatch::CANCELLED]);
            $rows = $this->ordered($season);
            foreach ($rows->values() as $i => $entry) {
                $entry->update(['place' => $i + 1]);
            }
            $season->update(['status' => ClanLeagueSeason::STATUS_FINISHED, 'finished_at' => now()]);

            return $rows;
        });
        $this->audit($staff, 'clan_league.season.finish', ['season' => $season->id, 'clans' => $rows->count()]);

        $top = $rows->take(3)->map(fn (ClanLeagueEntry $e) => "{$e->place}. {$e->clan->display_name} — {$e->rating}")->implode("\n");
        foreach ($rows as $entry) {
            $clan = $entry->clan;
            $body = "Наш клан посів {$entry->place} місце з {$rows->count()} із рейтингом {$entry->rating} (перемог: {$entry->wins}, нічиїх: {$entry->draws}, поразок: {$entry->losses}).\n\nТоп сезону:\n{$top}";
            ClanNews::query()->create(['clan_id' => $clan->id, 'user_id' => null, 'title' => "Підсумки сезону «{$season->title}»", 'body' => $body, 'is_pinned' => false]);
            $this->clans->log($clan, $staff, 'league', "Сезон «{$season->title}» завершено: {$entry->place} місце, рейтинг {$entry->rating}");
            $users = User::query()->whereIn('id', $clan->activeMembers()->pluck('user_id'))->get();
            Notification::send($users, new ClanLeagueNotice("Сезон ліги завершено: {$clan->display_name} — {$entry->place} місце, рейтинг {$entry->rating}.", $season->title, $this->url($clan)));
        }

        return $season->refresh();
    }

    // ── Кланам ────────────────────────────────────────────────────────────────

    public function join(ClanLeagueSeason $season, Clan $clan, User $user): ClanLeagueEntry
    {
        $this->ensureManager($clan, $user);
        $this->ensureSeasonOpen($season);
        if ($season->game_id !== null && $season->game_id !== $clan->game_id) {
            throw ValidationException::withMessages(['season' => 'Цей сезон — для кланів іншої гри.']);
        }
        if ($this->entry($season, $clan) !== null) {
            throw ValidationException::withMessages(['season' => 'Клан уже в лізі цього сезону.']);
        }
        $entry = ClanLeagueEntry::query()->create(['season_id' => $season->id, 'clan_id' => $clan->id, 'rating' => ClanLeagueEntry::START_RATING, 'joined_by' => $user->id]);
        $this->clans->log($clan, $user, 'league', "Клан подав заявку в лігу «{$season->title}»");

        return $entry;
    }

    public function challenge(ClanLeagueSeason $season, Clan $home, Clan $away, User $user, ?CarbonInterface $at, ?string $note): ClanLeagueMatch
    {
        $this->ensureManager($home, $user);
        $this->ensureLive($season);
        if ($home->id === $away->id) {
            throw ValidationException::withMessages(['opponent_id' => 'Не можна викликати власний клан.']);
        }
        if ($this->entry($season, $home) === null || $this->entry($season, $away) === null) {
            throw ValidationException::withMessages(['opponent_id' => 'Обидва клани мають бути в лізі цього сезону.']);
        }
        $open = ClanLeagueMatch::query()->where('season_id', $season->id)->whereIn('status', ClanLeagueMatch::PENDING)
            ->where(fn ($q) => $q->where(fn ($q) => $q->where('home_clan_id', $home->id)->where('away_clan_id', $away->id))
                ->orWhere(fn ($q) => $q->where('home_clan_id', $away->id)->where('away_clan_id', $home->id)))
            ->exists();
        if ($open) {
            throw ValidationException::withMessages(['opponent_id' => 'Між цими кланами вже є незіграний матч.']);
        }
        $match = ClanLeagueMatch::query()->create([
            'season_id' => $season->id, 'home_clan_id' => $home->id, 'away_clan_id' => $away->id,
            'status' => ClanLeagueMatch::CHALLENGED, 'scheduled_at' => $at, 'note' => $note, 'created_by' => $user->id,
        ]);
        $this->clans->log($home, $user, 'league', "Виклик на матч ліги: {$away->display_name}");
        $this->notifyManagers([$away], "{$home->display_name} викликає ваш клан на матч ліги.", $match, $user->id);

        return $match;
    }

    /**
     * Дії сторони матчу: accept/decline (суперник), cancel (той, хто викликав), confirm/dispute (сторона, що не звітувала).
     */
    public function act(ClanLeagueMatch $match, Clan $clan, User $user, string $action): ClanLeagueMatch
    {
        $this->ensureManager($clan, $user);
        abort_unless($match->involves($clan->id), 404);
        $isHome = $match->home_clan_id === $clan->id;
        $other = $isHome ? $match->away : $match->home;

        return DB::transaction(function () use ($match, $clan, $user, $action, $isHome, $other) {
            $match = ClanLeagueMatch::query()->lockForUpdate()->findOrFail($match->id);
            $this->ensureSeasonOpen($match->season);
            $status = $match->status;
            $text = null;
            switch ($action) {
                case 'accept':
                case 'decline':
                    $this->expect(! $isHome && $status === ClanLeagueMatch::CHALLENGED, 'Прийняти чи відхилити виклик може лише клан-суперник.');
                    $match->update(['status' => $action === 'accept' ? ClanLeagueMatch::ACCEPTED : ClanLeagueMatch::DECLINED]);
                    $text = $action === 'accept' ? "{$clan->display_name} прийняв виклик на матч ліги." : "{$clan->display_name} відхилив виклик на матч ліги.";
                    break;
                case 'cancel':
                    $this->expect($isHome && in_array($status, [ClanLeagueMatch::CHALLENGED, ClanLeagueMatch::ACCEPTED], true), 'Скасувати можна лише свій виклик до звіту про результат.');
                    $match->update(['status' => ClanLeagueMatch::CANCELLED]);
                    $text = "{$clan->display_name} скасував матч ліги.";
                    break;
                case 'confirm':
                    $this->expect($status === ClanLeagueMatch::REPORTED && $match->reported_by_clan_id !== $clan->id, 'Підтвердити результат може лише інша сторона.');
                    $this->apply($match, ClanLeagueMatch::CONFIRMED);
                    $text = "{$clan->display_name} підтвердив результат матчу {$match->home_score}:{$match->away_score}.";
                    break;
                case 'dispute':
                    $this->expect($status === ClanLeagueMatch::REPORTED && $match->reported_by_clan_id !== $clan->id, 'Оскаржити результат може лише інша сторона.');
                    $match->update(['status' => ClanLeagueMatch::DISPUTED]);
                    $text = "{$clan->display_name} оскаржив результат матчу — вирішить модератор.";
                    break;
                default:
                    abort(404);
            }
            $this->clans->log($clan, $user, 'league', $text);
            $this->notifyManagers([$other], $text, $match, $user->id);
            if ($action === 'accept') {
                DB::afterCommit(fn () => app(ClanFollows::class)->scheduled($match));
            }

            return $match;
        });
    }

    /** Сторона матчу повідомляє рахунок; він зараховується після підтвердження суперником. */
    public function report(ClanLeagueMatch $match, Clan $clan, User $user, int $home, int $away): ClanLeagueMatch
    {
        $this->ensureManager($clan, $user);
        abort_unless($match->involves($clan->id), 404);

        return DB::transaction(function () use ($match, $clan, $user, $home, $away) {
            $match = ClanLeagueMatch::query()->lockForUpdate()->findOrFail($match->id);
            $this->ensureLive($match->season);
            $this->expect($match->status === ClanLeagueMatch::ACCEPTED, 'Результат можна внести після прийняття виклику.');
            $match->update(['status' => ClanLeagueMatch::REPORTED, 'home_score' => $home, 'away_score' => $away, 'reported_by_clan_id' => $clan->id, 'reported_by' => $user->id]);
            $other = $match->home_clan_id === $clan->id ? $match->away : $match->home;
            $this->clans->log($clan, $user, 'league', "Внесено результат матчу ліги {$home}:{$away}");
            $this->notifyManagers([$other], "{$clan->display_name} вніс результат {$home}:{$away} — підтвердіть або оскаржте.", $match, $user->id);

            return $match;
        });
    }

    /** Прив’язати матч Faceit до матчу ліги (сторона-учасниця, після прийняття виклику). */
    public function linkFaceit(ClanLeagueMatch $match, Clan $clan, User $user, ?string $input): bool
    {
        $this->ensureManager($clan, $user);
        abort_unless($match->involves($clan->id), 404);
        $faceit = app(FaceitResults::class);
        abort_unless($faceit->configured(), 422, 'Faceit ще не підключено на сайті.');
        $this->expect(in_array($match->status, [ClanLeagueMatch::ACCEPTED, ClanLeagueMatch::REPORTED], true), 'Матч Faceit можна додати після прийняття виклику.');
        if (blank($input)) {
            $match->update(['faceit_match_id' => null]);

            return false;
        }
        $id = FaceitResults::parseId((string) $input);
        $this->expect($id !== null, 'Вставте посилання на кімнату матчу Faceit.');
        $match->update(['faceit_match_id' => $id]);
        $this->clans->log($clan, $user, 'league', 'Додано матч Faceit до матчу ліги');

        return $this->syncFaceit($match);
    }

    /** Результат із Faceit зараховується одразу — підтвердження суперника не потрібне. */
    public function syncFaceit(ClanLeagueMatch $match): bool
    {
        if ($match->faceit_match_id === null || ! in_array($match->status, [ClanLeagueMatch::ACCEPTED, ClanLeagueMatch::REPORTED], true)) {
            return false;
        }
        $faceit = app(FaceitResults::class);
        $result = $faceit->fetch($match->faceit_match_id);
        if ($result === null) {
            return false;
        }
        $side = fn (Clan $clan) => [
            'name' => (string) $clan->display_name,
            'steam' => FaceitResults::steamIds(User::query()->whereIn('id', ClanMember::query()->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('user_id'))->get()),
        ];
        $decided = $faceit->decide($result, $side($match->home), $side($match->away));
        if ($decided === null) {
            return false;
        }

        return DB::transaction(function () use ($match, $decided) {
            $match = ClanLeagueMatch::query()->lockForUpdate()->findOrFail($match->id);
            if (! in_array($match->status, [ClanLeagueMatch::ACCEPTED, ClanLeagueMatch::REPORTED], true)) {
                return false;
            }
            $match->update(['home_score' => $decided['a'], 'away_score' => $decided['b'], 'note' => 'Результат з Faceit']);
            $this->apply($match, ClanLeagueMatch::CONFIRMED);
            $text = "Результат матчу з Faceit: {$match->home->display_name} {$decided['a']}:{$decided['b']} {$match->away->display_name}.";
            $this->clans->log($match->home, null, 'league', $text);
            $this->clans->log($match->away, null, 'league', $text);
            $this->notifyManagers([$match->home, $match->away], $text, $match, null);

            return true;
        });
    }

    /** Фонова перевірка матчів ліги з прив’язаним Faceit. */
    public function tickFaceit(): int
    {
        if (! app(FaceitResults::class)->configured()) {
            return 0;
        }
        $count = 0;
        foreach (ClanLeagueMatch::query()->with(['home', 'away'])->whereNotNull('faceit_match_id')
            ->whereIn('status', [ClanLeagueMatch::ACCEPTED, ClanLeagueMatch::REPORTED])->where('updated_at', '>=', now()->subDays(3))->limit(50)->get() as $match) {
            $count += $this->syncFaceit($match) ? 1 : 0;
        }

        return $count;
    }

    // ── Показ ─────────────────────────────────────────────────────────────────

    /**
     * Таблиця сезону.
     *
     * @return list<array<string, mixed>>
     */
    public function table(ClanLeagueSeason $season): array
    {
        return array_values($this->ordered($season)->values()->map(fn (ClanLeagueEntry $e, int $i) => $e->toRow($i + 1))->all());
    }

    /**
     * Матчі сезону (за потреби — лише одного клану), спершу незіграні.
     *
     * @return list<array<string, mixed>>
     */
    public function matches(ClanLeagueSeason $season, ?Clan $clan = null, int $limit = 30): array
    {
        return array_values(ClanLeagueMatch::query()->with(['home.game', 'away.game'])->where('season_id', $season->id)
            ->when($clan, fn ($q) => $q->where(fn ($q) => $q->where('home_clan_id', $clan?->id)->orWhere('away_clan_id', $clan?->id)))
            ->orderByRaw("case when status in ('challenged','accepted','reported','disputed') then 0 else 1 end")
            ->latest('updated_at')->latest('id')->limit($limit)->get()
            ->map(fn (ClanLeagueMatch $m) => $m->toCard())->all());
    }

    /**
     * Стан ліги для сторінки клану (вкладка «Ліга»).
     *
     * @return array<string, mixed>|null
     */
    public function forClan(Clan $clan, ?User $user): ?array
    {
        $season = $this->current();
        if ($season === null) {
            return null;
        }
        $entry = $this->entry($season, $clan);
        $place = null;
        if ($entry !== null) {
            $place = $entry->place ?? $this->ordered($season)->search(fn (ClanLeagueEntry $e) => $e->id === $entry->id) + 1;
        }
        $manage = $this->canManage($clan, $user);

        return [
            'season' => $season->toCard(),
            'entry' => $entry === null ? null : ['rating' => $entry->rating, 'played' => $entry->played, 'wins' => $entry->wins, 'draws' => $entry->draws, 'losses' => $entry->losses, 'place' => $place],
            'can_manage' => $manage,
            'faceit' => $manage && app(Plugins::class)->on('faceit_results') && app(FaceitResults::class)->configured(),
            'can_join' => $manage && $entry === null && $season->isOpen() && ($season->game_id === null || $season->game_id === $clan->game_id),
            'matches' => $entry === null ? [] : $this->withLineups($this->matches($season, $clan, 20), $clan, $user),
            // Для складу на матч: активні учасники клану (лише тим, хто обирає склад).
            'members' => $manage && $entry !== null ? array_values(ClanMember::query()->with('user')->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)
                ->orderByDesc('rank')->limit(100)->get()->filter(fn (ClanMember $m) => $m->user !== null)
                ->map(fn (ClanMember $m) => ['id' => $m->user_id, 'name' => $m->nickname ?: $m->user->name, 'avatar_url' => $m->user->avatar_url])->all()) : [],
            'opponents' => $manage && $entry !== null && $season->isLive() ? $this->opponents($season, $clan) : [],
        ];
    }

    /**
     * Склад клану на незіграні матчі (основа, заміни, відповіді).
     *
     * @param  list<array<string, mixed>>  $matches
     * @return list<array<string, mixed>>
     */
    private function withLineups(array $matches, Clan $clan, ?User $user): array
    {
        $open = array_column(array_filter($matches, fn ($m) => in_array($m['status'], [ClanLeagueMatch::CHALLENGED, ClanLeagueMatch::ACCEPTED], true)), 'id');
        if ($open === []) {
            return $matches;
        }
        $lineups = app(ClanLeagueLineups::class);
        $models = ClanLeagueMatch::query()->whereKey($open)->get()->keyBy('id');

        return array_map(fn (array $m) => isset($models[$m['id']]) ? [...$m, 'lineup' => $lineups->forMatch($models[$m['id']], $clan, $user)] : $m, $matches);
    }

    /**
     * Клани сезону, яких можна викликати.
     *
     * @return list<array<string, mixed>>
     */
    public function opponents(ClanLeagueSeason $season, Clan $clan): array
    {
        return array_values(ClanLeagueEntry::query()->with('clan')->where('season_id', $season->id)->where('clan_id', '!=', $clan->id)->orderByDesc('rating')->get()
            ->map(fn (ClanLeagueEntry $e) => ['id' => $e->clan->id, 'name' => $e->clan->display_name, 'tag' => $e->clan->tag, 'rating' => $e->rating])->all());
    }

    /**
     * «Зараз» у лобі: незіграні матчі кланів людини в поточному сезоні.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        $season = ClanLeagueSeason::query()->where('status', ClanLeagueSeason::STATUS_OPEN)->orderBy('starts_at')->first();
        if ($season === null) {
            return [];
        }
        $clanIds = ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('clan_id')->all();
        if ($clanIds === []) {
            return [];
        }

        $pending = ClanLeagueMatch::query()->with(['home', 'away'])->where('season_id', $season->id)
            ->whereIn('status', ClanLeagueMatch::PENDING)
            ->where(fn ($q) => $q->whereIn('home_clan_id', $clanIds)->orWhereIn('away_clan_id', $clanIds))
            ->orderByRaw('scheduled_at is null')->orderBy('scheduled_at')->latest('id')->limit(3)->get();
        $lineup = app(ClanLeagueLineups::class)->statusFor($user, array_values(array_map('intval', $pending->pluck('id')->all())));

        return array_values($pending
            ->map(function (ClanLeagueMatch $m) use ($clanIds, $user, $lineup) {
                $mine = in_array($m->home_clan_id, $clanIds, true) ? $m->home : $m->away;

                return [
                    ...$m->toCard(),
                    'lineup_status' => $lineup[$m->id] ?? null,
                    'my_clan_id' => $mine->id,
                    'can_manage' => $this->canManage($mine, $user),
                    'href' => $this->url($mine),
                ];
            })->all());
    }

    /** Зміна рейтингу першої сторони за ELO: очікування 1/(1+10^((Rb−Ra)/400)), K = 32. */
    public static function delta(int $ratingA, int $ratingB, float $scoreA): int
    {
        $expected = 1 / (1 + 10 ** (($ratingB - $ratingA) / 400));

        return (int) round(self::K * ($scoreA - $expected));
    }

    public function url(Clan $clan): string
    {
        return '/clans/'.$clan->slug.'?tab=league';
    }

    // ── Внутрішнє ─────────────────────────────────────────────────────────────

    /**
     * @return Collection<int, ClanLeagueEntry>
     */
    private function ordered(ClanLeagueSeason $season): Collection
    {
        return ClanLeagueEntry::query()->with('clan.game')->where('season_id', $season->id)
            ->orderByRaw('place is null')->orderBy('place')
            ->orderByDesc('rating')->orderByDesc('wins')->orderBy('losses')->orderBy('id')->get();
    }

    /** Зараховує результат: ELO обом кланам і статистика матчів. Викликається в транзакції. */
    private function apply(ClanLeagueMatch $match, string $status): void
    {
        $home = ClanLeagueEntry::query()->lockForUpdate()->where('season_id', $match->season_id)->where('clan_id', $match->home_clan_id)->firstOrFail();
        $away = ClanLeagueEntry::query()->lockForUpdate()->where('season_id', $match->season_id)->where('clan_id', $match->away_clan_id)->firstOrFail();
        $hs = (int) $match->home_score;
        $as = (int) $match->away_score;
        $score = $hs > $as ? 1.0 : ($hs < $as ? 0.0 : 0.5);
        $delta = self::delta($home->rating, $away->rating, $score);
        foreach ([[$home, $delta, $score], [$away, -$delta, 1 - $score]] as [$entry, $change, $result]) {
            $entry->rating = max(0, $entry->rating + $change);
            $entry->played++;
            if ($result === 1.0) {
                $entry->wins++;
            } elseif ($result === 0.0) {
                $entry->losses++;
            } else {
                $entry->draws++;
            }
            $entry->save();
        }
        $match->update(['status' => $status, 'home_delta' => $delta, 'away_delta' => -$delta, 'confirmed_at' => now()]);
        // Підписникам команд — результат і запрошення обговорити матч (після фіксації транзакції).
        DB::afterCommit(fn () => app(ClanFollows::class)->result($match));
    }

    /**
     * @param  list<Clan>  $clans
     */
    private function notifyManagers(array $clans, string $text, ClanLeagueMatch $match, ?int $actorId): void
    {
        foreach ($clans as $clan) {
            $ids = ClanMember::query()->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)
                ->where(fn ($q) => $q->where('rank', '>=', self::MANAGER_RANK)->orWhere('user_id', $clan->owner_id))
                ->where('user_id', '!=', $actorId ?? 0)->pluck('user_id');
            $users = User::query()->whereIn('id', $ids)->get();
            Notification::send($users, new ClanLeagueNotice($text, "{$match->home->display_name} — {$match->away->display_name}", $this->url($clan), $actorId));
        }
    }

    private function ensureManager(Clan $clan, User $user): void
    {
        abort_unless($this->canManage($clan, $user), 403, 'Справи клану в лізі ведуть лідер і офіцери.');
    }

    private function ensureSeasonOpen(ClanLeagueSeason $season): void
    {
        if (! $season->isOpen()) {
            throw ValidationException::withMessages(['season' => 'Сезон уже завершено.']);
        }
    }

    private function ensureLive(ClanLeagueSeason $season): void
    {
        $this->ensureSeasonOpen($season);
        if (! $season->isLive()) {
            throw ValidationException::withMessages(['season' => 'Матчі грають лише в дати сезону.']);
        }
    }

    private function expect(bool $ok, string $message): void
    {
        if (! $ok) {
            throw ValidationException::withMessages(['match' => $message]);
        }
    }

    /**
     * @param  array<string, mixed>  $context
     */
    private function audit(User $staff, string $action, array $context): void
    {
        Log::info('admin: '.$action, [...$context, 'by' => $staff->id]);
    }
}
