<?php

namespace App\Services\Clans;

use App\Models\ClanLeagueMatch;
use App\Models\ClanLeagueSeason;
use App\Models\ClanMember;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Прогнози на матчі ліги кланів: «хто переможе» до результату. Без грошей і ставок —
 * влучний прогноз дає XP (через досягнення) і місце в таблиці прогнозистів сезону.
 * Очки не зберігаються, а рахуються з рахунку матчу: виправлений результат одразу перераховує таблицю.
 */
class ClanLeaguePredictions
{
    /** Очки в таблиці й XP за один влучний прогноз. */
    public const POINTS = 10;

    /** Влучання: прогноз на того, хто набрав більше (нічия — нікому). */
    private const HIT_SQL = 'COALESCE(SUM(CASE WHEN (m.home_score > m.away_score AND p.clan_id = m.home_clan_id) OR (m.away_score > m.home_score AND p.clan_id = m.away_clan_id) THEN 1 ELSE 0 END), 0)';

    public function predict(ClanLeagueMatch $match, User $user, int $clanId): void
    {
        if (! in_array($match->status, [ClanLeagueMatch::CHALLENGED, ClanLeagueMatch::ACCEPTED], true)) {
            throw ValidationException::withMessages(['clan_id' => 'Прогнози приймаються лише до результату матчу.']);
        }
        if ($clanId !== $match->home_clan_id && $clanId !== $match->away_clan_id) {
            throw ValidationException::withMessages(['clan_id' => 'Оберіть один із кланів матчу.']);
        }
        $own = ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)
            ->whereIn('clan_id', [$match->home_clan_id, $match->away_clan_id])->exists();
        if ($own) {
            throw ValidationException::withMessages(['clan_id' => 'На матч власного клану прогноз не робиться.']);
        }
        DB::table('clan_league_predictions')->updateOrInsert(
            ['match_id' => $match->id, 'user_id' => $user->id],
            ['clan_id' => $clanId, 'updated_at' => now(), 'created_at' => now()],
        );
    }

    /**
     * Для кожного матчу сезону: скільки за господарів і гостей, і мій вибір.
     *
     * @return array<int, array{home: int, away: int, mine: int|null}>
     */
    public function forSeason(ClanLeagueSeason $season, ?User $viewer): array
    {
        $rows = DB::table('clan_league_predictions as p')->join('clan_league_matches as m', 'm.id', '=', 'p.match_id')
            ->where('m.season_id', $season->id)->get(['p.match_id', 'p.clan_id', 'p.user_id', 'm.home_clan_id']);
        $out = [];
        foreach ($rows as $row) {
            $id = (int) $row->match_id;
            $out[$id] ??= ['home' => 0, 'away' => 0, 'mine' => null];
            $out[$id][(int) $row->clan_id === (int) $row->home_clan_id ? 'home' : 'away']++;
            if ($viewer !== null && (int) $row->user_id === $viewer->id) {
                $out[$id]['mine'] = (int) $row->clan_id;
            }
        }

        return $out;
    }

    /**
     * Таблиця прогнозистів сезону: очки за влучні прогнози на завершені матчі (нічия — нікому).
     *
     * @return list<array{user: array<string, mixed>, points: int, hits: int, made: int}>
     */
    public function leaders(ClanLeagueSeason $season, int $limit = 10): array
    {
        $rows = $this->settled()->where('m.season_id', $season->id)->groupBy('p.user_id')
            ->selectRaw('p.user_id, '.self::HIT_SQL.' as hits, COUNT(*) as made')
            ->orderByDesc('hits')->orderBy('made')->limit($limit)->get();
        $users = User::query()->whereIn('id', $rows->pluck('user_id')->all())->get()->keyBy('id');
        $out = [];
        foreach ($rows as $row) {
            $user = $users->get($row->user_id);
            if ($user !== null && (int) $row->hits > 0) {
                $out[] = ['user' => $user->toCard(), 'points' => (int) $row->hits * self::POINTS, 'hits' => (int) $row->hits, 'made' => (int) $row->made];
            }
        }

        return $out;
    }

    /**
     * «Зараз» у лобі: найближчий відкритий матч ліги чужих кланів, на який людина ще не робила прогнозу.
     *
     * @return array<string, mixed>|null
     */
    public function nowFor(User $user): ?array
    {
        $season = ClanLeagueSeason::query()->where('status', ClanLeagueSeason::STATUS_OPEN)->orderBy('starts_at')->first();
        if ($season === null) {
            return null;
        }
        $clanIds = ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('clan_id')->all();
        $match = ClanLeagueMatch::query()->with(['home', 'away'])->where('season_id', $season->id)
            ->whereIn('status', [ClanLeagueMatch::CHALLENGED, ClanLeagueMatch::ACCEPTED])
            ->whereNotIn('home_clan_id', $clanIds)->whereNotIn('away_clan_id', $clanIds)
            ->whereNotExists(fn ($q) => $q->from('clan_league_predictions')->whereColumn('match_id', 'clan_league_matches.id')->where('user_id', $user->id))
            ->orderByRaw('scheduled_at is null')->orderBy('scheduled_at')->latest('id')->first();

        return $match === null ? null : [
            ...$match->toCard(),
            'votes' => DB::table('clan_league_predictions')->where('match_id', $match->id)->count(),
            'points' => self::POINTS,
            'href' => '/clans/league',
        ];
    }

    /** Усього влучних прогнозів людини (для XP у досягненнях). */
    public function hits(User $user): int
    {
        return (int) $this->settled()->where('p.user_id', $user->id)->selectRaw(self::HIT_SQL.' as hits')->value('hits');
    }

    private function settled(): Builder
    {
        return DB::table('clan_league_predictions as p')->join('clan_league_matches as m', 'm.id', '=', 'p.match_id')
            ->whereIn('m.status', ClanLeagueMatch::FINAL)->whereNotNull('m.home_score')->whereNotNull('m.away_score');
    }
}
