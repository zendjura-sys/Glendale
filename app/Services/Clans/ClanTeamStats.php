<?php

namespace App\Services\Clans;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Services\Games\MatchStats;
use App\Support\Plugins\Plugins;

/**
 * Статистика кіберкоманди для тренера: матчі Faceit (CS2) чи OpenDota (Dota 2) усього складу,
 * порівняння за мапами (героями) і ролями. Друк у PDF — сторінкою звіту.
 */
class ClanTeamStats
{
    public const ROSTER = 15;

    public const MATCHES = 20;

    /** Ролі за грою: ключ — у базі, назва — для людей. */
    public const ROLES = [
        'cs2' => ['entry' => 'Entry', 'awp' => 'AWP', 'support' => 'Support', 'lurker' => 'Lurker', 'igl' => 'IGL', 'rifler' => 'Rifler'],
        'dota' => ['carry' => 'Carry', 'mid' => 'Mid', 'offlane' => 'Offlane', 'soft' => 'Soft support', 'hard' => 'Hard support'],
    ];

    private const GAMES = ['counter-strike-2' => 'cs2', 'dota-2' => 'dota'];

    public function __construct(private readonly MatchStats $stats) {}

    /** Гра команди: cs2, dota або null (статистики для гри немає). */
    public function gameFor(Clan $clan): ?string
    {
        $clan->loadMissing('game');

        return self::GAMES[$clan->game->slug ?? ''] ?? null;
    }

    public function available(Clan $clan): bool
    {
        return app(Plugins::class)->on('clan_team_stats') && $this->gameFor($clan) !== null;
    }

    /** Роль у команді: собі — кожен, іншим — лідер і заступники. */
    public function setRole(Clan $clan, ClanMember $member, ?string $role): void
    {
        $game = $this->gameFor($clan);
        abort_if($game === null, 422, 'Ролі є лише для CS2 і Dota 2.');
        abort_if($role !== null && ! isset(self::ROLES[$game][$role]), 422, 'Оберіть роль зі списку.');
        $member->update(['game_role' => $role]);
    }

    /**
     * @return array{game: string, roles: array<string, string>, players: list<array<string, mixed>>, maps: list<array{name: string, games: int, wins: int, win_rate: int, kd: float}>, by_role: list<array{role: string, label: string, players: int, games: int, win_rate: int, kd: float}>, team: array{players: int, linked: int, games: int, win_rate: int, kd: float}, generated_at: string}
     */
    public function build(Clan $clan): array
    {
        $game = (string) $this->gameFor($clan);
        $roles = self::ROLES[$game] ?? [];
        $members = ClanMember::query()->with('user')->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)
            ->orderByDesc('rank')->orderBy('id')->limit(self::ROSTER)->get()->filter(fn (ClanMember $m) => $m->user !== null);

        $players = [];
        $maps = [];
        $byRole = [];
        $total = ['games' => 0, 'wins' => 0, 'kd' => 0.0, 'linked' => 0];
        foreach ($members as $m) {
            $steam = $m->user->steam_id;
            $profile = $steam === null ? null : ($game === 'cs2' ? $this->stats->cs2((string) $steam, self::MATCHES) : $this->stats->dota((string) $steam, self::MATCHES));
            $recent = (array) ($profile['matches'] ?? []);
            $games = count($recent);
            $wins = count(array_filter($recent, fn ($r) => ($r['win'] ?? false) === true));
            $kd = $games > 0 ? round(array_sum(array_map(fn ($r) => (float) ($r['kd'] ?? 0), $recent)) / $games, 2) : 0.0;
            foreach ($recent as $r) {
                $name = (string) ($game === 'cs2' ? ($r['map'] ?? '') : ($r['hero'] ?? ''));
                if ($name === '') {
                    continue;
                }
                $maps[$name] ??= ['games' => 0, 'wins' => 0, 'kd' => 0.0];
                $maps[$name]['games']++;
                $maps[$name]['wins'] += ($r['win'] ?? false) === true ? 1 : 0;
                $maps[$name]['kd'] += (float) ($r['kd'] ?? 0);
            }
            if ($profile !== null) {
                $total['linked']++;
                $total['games'] += $games;
                $total['wins'] += $wins;
                $total['kd'] += $kd * $games;
            }
            $roleLabel = $m->game_role !== null ? ($roles[$m->game_role] ?? null) : null;
            $role = $roleLabel !== null ? $m->game_role : null;
            if ($role !== null && $profile !== null) {
                $byRole[$role] ??= ['players' => 0, 'games' => 0, 'wins' => 0, 'kd' => 0.0];
                $byRole[$role]['players']++;
                $byRole[$role]['games'] += $games;
                $byRole[$role]['wins'] += $wins;
                $byRole[$role]['kd'] += $kd * $games;
            }
            $players[] = [
                'member_id' => $m->id,
                'user' => ['id' => $m->user->id, 'name' => $m->nickname ?: $m->user->name, 'username' => $m->user->username, 'avatar_url' => $m->user->avatar_url],
                'role' => $role,
                'role_label' => $roleLabel,
                'steam' => $steam !== null,
                'nickname' => $profile['nickname'] ?? null,
                'level' => $profile['level'] ?? null,
                'elo' => $profile['elo'] ?? null,
                'rank' => $profile['rank'] ?? null,
                'matches_total' => $profile['matches_total'] ?? null,
                'lifetime_win_rate' => $profile['win_rate'] ?? null,
                'url' => $profile['url'] ?? null,
                'games' => $games,
                'wins' => $wins,
                'win_rate' => $games > 0 ? (int) round($wins / $games * 100) : 0,
                'kd' => $kd,
            ];
        }

        $mapRows = [];
        foreach ($maps as $name => $row) {
            $mapRows[] = ['name' => (string) $name, 'games' => $row['games'], 'wins' => $row['wins'], 'win_rate' => (int) round($row['wins'] / max(1, $row['games']) * 100), 'kd' => round($row['kd'] / max(1, $row['games']), 2)];
        }
        usort($mapRows, fn ($a, $b) => [$b['games'], $b['win_rate']] <=> [$a['games'], $a['win_rate']]);
        $roleRows = [];
        foreach ($roles as $key => $label) {
            if (isset($byRole[$key])) {
                $row = $byRole[$key];
                $roleRows[] = ['role' => $key, 'label' => $label, 'players' => $row['players'], 'games' => $row['games'], 'win_rate' => (int) round($row['wins'] / max(1, $row['games']) * 100), 'kd' => round($row['kd'] / max(1, $row['games']), 2)];
            }
        }

        return [
            'game' => $game,
            'roles' => $roles,
            'players' => $players,
            'maps' => array_slice($mapRows, 0, $game === 'cs2' ? 12 : 15),
            'by_role' => $roleRows,
            'team' => [
                'players' => count($players),
                'linked' => $total['linked'],
                'games' => $total['games'],
                'win_rate' => (int) round($total['wins'] / max(1, $total['games']) * 100),
                'kd' => round($total['kd'] / max(1, $total['games']), 2),
            ],
            'generated_at' => now()->toIso8601String(),
        ];
    }

    /**
     * CSV для тренера: гравці, потім мапи (герої) і ролі.
     */
    public function csv(Clan $clan): string
    {
        $data = $this->build($clan);
        $rows = [['Гравець', 'Роль', 'Нік у грі', $data['game'] === 'cs2' ? 'ELO' : 'Ранг', 'Матчів (останні)', 'Перемог', 'Перемог, %', 'K/D']];
        foreach ($data['players'] as $p) {
            $rows[] = [$p['user']['name'], $p['role_label'] ?? '', $p['nickname'] ?? '', $data['game'] === 'cs2' ? ($p['elo'] ?? '') : ($p['rank'] ?? ''), $p['games'], $p['wins'], $p['win_rate'], $p['kd']];
        }
        $rows[] = [];
        $rows[] = [$data['game'] === 'cs2' ? 'Мапа' : 'Герой', 'Матчів', 'Перемог', 'Перемог, %', 'K/D'];
        foreach ($data['maps'] as $m) {
            $rows[] = [$m['name'], $m['games'], $m['wins'], $m['win_rate'], $m['kd']];
        }
        $rows[] = [];
        $rows[] = ['Роль', 'Гравців', 'Матчів', 'Перемог, %', 'K/D'];
        foreach ($data['by_role'] as $r) {
            $rows[] = [$r['label'], $r['players'], $r['games'], $r['win_rate'], $r['kd']];
        }
        $out = fopen('php://temp', 'r+');
        assert($out !== false);
        fwrite($out, "\xEF\xBB\xBF");
        foreach ($rows as $row) {
            fputcsv($out, array_map(fn ($v) => is_string($v) && preg_match('/^[=+\-@]/', $v) ? "'".$v : $v, $row), escape: '');
        }
        rewind($out);

        return (string) stream_get_contents($out);
    }
}
