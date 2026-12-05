<?php

namespace App\Services\Games;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Результат матчу Faceit для турнірів і ліги кланів: хто переміг і з яким рахунком.
 * Сторони впізнаємо за Steam-акаунтами гравців (а як ні — за назвою команди).
 */
class FaceitResults
{
    private const API = 'https://open.faceit.com/data/v4';

    private const ID = '/\b(1-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i';

    public function __construct(private readonly MatchStats $stats) {}

    public function configured(): bool
    {
        return $this->stats->faceitConfigured();
    }

    /** Ідентифікатор матчу з посилання на кімнату Faceit або з самого ідентифікатора. */
    public static function parseId(string $input): ?string
    {
        return preg_match(self::ID, $input, $m) === 1 ? strtolower($m[1]) : null;
    }

    /**
     * Стан матчу Faceit. null — ключа немає або Faceit не відповів.
     *
     * @return array{status: string, winner: string|null, maps: array{faction1: int, faction2: int}, rounds: array{faction1: int, faction2: int}|null, factions: array{faction1: array{name: string, steam: list<string>}, faction2: array{name: string, steam: list<string>}}}|null
     */
    public function fetch(string $id): ?array
    {
        $key = $this->stats->faceitKey();
        if ($key === null) {
            return null;
        }
        $cached = Cache::get("faceit.match.{$id}");
        if (is_array($cached)) {
            /** @var array{status: string, winner: string|null, maps: array{faction1: int, faction2: int}, rounds: array{faction1: int, faction2: int}|null, factions: array{faction1: array{name: string, steam: list<string>}, faction2: array{name: string, steam: list<string>}}} $cached */
            return $cached;
        }
        try {
            $http = Http::withToken($key)->acceptJson()->timeout(8);
            $r = $http->get(self::API."/matches/{$id}");
            if (! $r->ok() || ! is_array($r->json('teams'))) {
                return null;
            }
            $factions = [];
            $ids = [];
            foreach (['faction1', 'faction2'] as $side) {
                $team = (array) $r->json("teams.{$side}", []);
                $ids[$side] = (string) ($team['faction_id'] ?? '');
                $steam = [];
                foreach ((array) ($team['roster'] ?? []) as $player) {
                    if (is_array($player) && isset($player['game_player_id']) && $player['game_player_id'] !== '') {
                        $steam[] = (string) $player['game_player_id'];
                    }
                }
                $factions[$side] = ['name' => (string) ($team['name'] ?? ''), 'steam' => $steam];
            }
            $status = strtoupper((string) $r->json('status', ''));
            $winner = $r->json('results.winner');
            $maps = ['faction1' => (int) $r->json('results.score.faction1', 0), 'faction2' => (int) $r->json('results.score.faction2', 0)];
            $rounds = null;
            // Одна мапа — показуємо рахунок раундів (16:12), а не 1:0.
            if ($status === 'FINISHED' && $maps['faction1'] + $maps['faction2'] === 1) {
                $stats = (array) $http->get(self::API."/matches/{$id}/stats")->json('rounds.0.teams', []);
                $byTeam = [];
                foreach ($stats as $team) {
                    if (is_array($team) && isset($team['team_id'])) {
                        $byTeam[(string) $team['team_id']] = (int) ($team['team_stats']['Final Score'] ?? -1);
                    }
                }
                if (($byTeam[$ids['faction1']] ?? -1) >= 0 && ($byTeam[$ids['faction2']] ?? -1) >= 0) {
                    $rounds = ['faction1' => $byTeam[$ids['faction1']], 'faction2' => $byTeam[$ids['faction2']]];
                }
            }
            $result = [
                'status' => $status,
                'winner' => in_array($winner, ['faction1', 'faction2'], true) ? $winner : null,
                'maps' => $maps,
                'rounds' => $rounds,
                'factions' => $factions,
            ];
        } catch (Throwable) {
            return null;
        }
        Cache::put("faceit.match.{$id}", $result, $status === 'FINISHED' ? now()->addDay() : now()->addMinutes(3));

        return $result;
    }

    /**
     * Хто з двох сторін GameCon яка фракція Faceit і з яким рахунком закінчився матч.
     * null — матч ще йде, скасований або сторони не впізнати.
     *
     * @param  array{status: string, winner: string|null, maps: array{faction1: int, faction2: int}, rounds: array{faction1: int, faction2: int}|null, factions: array{faction1: array{name: string, steam: list<string>}, faction2: array{name: string, steam: list<string>}}}  $match
     * @param  array{name: string, steam: list<string>}  $a
     * @param  array{name: string, steam: list<string>}  $b
     * @return array{a_won: bool, a: int, b: int}|null
     */
    public function decide(array $match, array $a, array $b): ?array
    {
        if ($match['status'] !== 'FINISHED' || $match['winner'] === null) {
            return null;
        }
        $f1 = $match['factions']['faction1'];
        $f2 = $match['factions']['faction2'];
        $overlap = fn (array $side, array $faction) => count(array_intersect($side['steam'], $faction['steam']));
        // Скільки гравців кожної сторони в кожній фракції: a у faction1 і b у faction2 — пряма відповідність.
        $direct = $overlap($a, $f1) + $overlap($b, $f2);
        $swapped = $overlap($a, $f2) + $overlap($b, $f1);
        if ($direct === $swapped) {
            $same = fn (string $x, string $y) => $x !== '' && mb_strtolower(trim($x)) === mb_strtolower(trim($y));
            $direct = (int) $same($a['name'], $f1['name']) + (int) $same($b['name'], $f2['name']);
            $swapped = (int) $same($a['name'], $f2['name']) + (int) $same($b['name'], $f1['name']);
        }
        if ($direct === $swapped) {
            return null;
        }
        [$sideA, $sideB] = $direct > $swapped ? ['faction1', 'faction2'] : ['faction2', 'faction1'];
        $score = $match['rounds'] ?? $match['maps'];

        return ['a_won' => $match['winner'] === $sideA, 'a' => $score[$sideA], 'b' => $score[$sideB]];
    }

    /**
     * Steam-акаунти людей (для впізнавання сторони).
     *
     * @param  iterable<User|null>  $users
     * @return list<string>
     */
    public static function steamIds(iterable $users): array
    {
        $ids = [];
        foreach ($users as $user) {
            if ($user !== null && $user->steam_id !== null && $user->steam_id !== '') {
                $ids[] = (string) $user->steam_id;
            }
        }

        return array_values(array_unique($ids));
    }
}
