<?php

namespace App\Services\Games;

use App\Models\User;
use App\Support\Settings\SiteSettings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Статистика матчів людини за прив’язаним Steam:
 * CS2 — Faceit Data API (рівень, ELO, K/D, відсоток перемог, останні матчі; потрібен ключ Faceit в адмінці),
 * Dota 2 — OpenDota (публічний, без ключа: ранг, перемоги/поразки, останні матчі).
 * Відповіді кешуються (30 хв; порожні — 10 хв), щоб не впертися в ліміти сервісів.
 */
class MatchStats
{
    /** Різниця між 64-бітним Steam ID і 32-бітним account_id (OpenDota). */
    private const STEAM_BASE = 76561197960265728;

    private const FACEIT = 'https://open.faceit.com/data/v4';

    private const OPENDOTA = 'https://api.opendota.com/api';

    /** Медалі Dota 2 за першою цифрою rank_tier. */
    private const DOTA_MEDALS = [1 => 'Herald', 2 => 'Guardian', 3 => 'Crusader', 4 => 'Archon', 5 => 'Legend', 6 => 'Ancient', 7 => 'Divine', 8 => 'Immortal'];

    public function __construct(private readonly SiteSettings $settings) {}

    public function faceitConfigured(): bool
    {
        return $this->faceitKey() !== null;
    }

    /**
     * Обидві гри разом (для блоку профілю). Гра без даних — null.
     *
     * @return array{cs2: array<string, mixed>|null, dota: array<string, mixed>|null}
     */
    public function forUser(User $user): array
    {
        if ($user->steam_id === null) {
            return ['cs2' => null, 'dota' => null];
        }

        return ['cs2' => $this->cs2((string) $user->steam_id), 'dota' => $this->dota((string) $user->steam_id)];
    }

    /**
     * Один матч людини (щоб поділитися ним у стрічці).
     *
     * @return array<string, mixed>|null
     */
    public function match(User $user, string $game, string $matchId): ?array
    {
        $stats = $this->forUser($user)[$game] ?? null;
        foreach ((array) ($stats['matches'] ?? []) as $match) {
            if (is_array($match) && (string) ($match['id'] ?? '') === $matchId) {
                return $match;
            }
        }

        return null;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function cs2(string $steamId, int $limit = 5): ?array
    {
        $key = $this->faceitKey();
        if ($key === null) {
            return null;
        }

        return $this->remember("match.cs2.{$steamId}".($limit === 5 ? '' : ".{$limit}"), function () use ($steamId, $key, $limit) {
            $http = Http::withToken($key)->acceptJson()->timeout(8);
            $player = $http->get(self::FACEIT.'/players', ['game' => 'cs2', 'game_player_id' => $steamId]);
            if (! $player->ok() || ! is_string($player->json('player_id'))) {
                return null;
            }
            $id = (string) $player->json('player_id');
            $nickname = (string) $player->json('nickname');
            $lifetime = (array) $http->get(self::FACEIT."/players/{$id}/stats/cs2")->json('lifetime', []);
            $recent = (array) $http->get(self::FACEIT."/players/{$id}/games/cs2/stats", ['limit' => $limit])->json('items', []);

            $matches = [];
            foreach ($recent as $item) {
                $s = is_array($item) ? (array) ($item['stats'] ?? []) : [];
                if (! isset($s['Match Id'])) {
                    continue;
                }
                $at = $s['Match Finished At'] ?? $s['Created At'] ?? null;
                $matches[] = [
                    'id' => (string) $s['Match Id'],
                    'win' => (string) ($s['Result'] ?? '0') === '1',
                    'map' => isset($s['Map']) ? (string) $s['Map'] : null,
                    'score' => isset($s['Score']) ? (string) $s['Score'] : null,
                    'kills' => (int) ($s['Kills'] ?? 0),
                    'deaths' => (int) ($s['Deaths'] ?? 0),
                    'assists' => (int) ($s['Assists'] ?? 0),
                    'kd' => round((float) ($s['K/D Ratio'] ?? 0), 2),
                    'hero' => null,
                    'at' => $this->time($at),
                ];
            }

            return [
                'game' => 'cs2',
                'nickname' => $nickname,
                'level' => (int) $player->json('games.cs2.skill_level', 0),
                'elo' => (int) $player->json('games.cs2.faceit_elo', 0),
                'rank' => null,
                'matches_total' => (int) ($lifetime['Matches'] ?? 0),
                'win_rate' => (int) ($lifetime['Win Rate %'] ?? 0),
                'kd' => round((float) ($lifetime['Average K/D Ratio'] ?? 0), 2),
                'url' => 'https://www.faceit.com/uk/players/'.rawurlencode($nickname),
                'matches' => $matches,
            ];
        });
    }

    /**
     * @return array<string, mixed>|null
     */
    public function dota(string $steamId, int $limit = 5): ?array
    {
        if (! ctype_digit($steamId) || strlen($steamId) < 16) {
            return null;
        }
        $account = (string) ((int) $steamId - self::STEAM_BASE);

        return $this->remember("match.dota.{$account}".($limit === 5 ? '' : ".{$limit}"), function () use ($account, $limit) {
            $http = Http::acceptJson()->timeout(8);
            $player = $http->get(self::OPENDOTA."/players/{$account}");
            if (! $player->ok() || ! is_array($player->json('profile'))) {
                return null;
            }
            $wl = (array) $http->get(self::OPENDOTA."/players/{$account}/wl")->json();
            $recent = array_slice(array_filter((array) $http->get(self::OPENDOTA."/players/{$account}/recentMatches")->json(), 'is_array'), 0, $limit);
            $heroes = $this->heroes();
            $tier = (int) $player->json('rank_tier', 0);
            $win = (int) ($wl['win'] ?? 0);
            $lose = (int) ($wl['lose'] ?? 0);

            $matches = [];
            foreach ($recent as $m) {
                $deaths = (int) ($m['deaths'] ?? 0);
                $kills = (int) ($m['kills'] ?? 0);
                $assists = (int) ($m['assists'] ?? 0);
                $matches[] = [
                    'id' => (string) ($m['match_id'] ?? ''),
                    'win' => ((int) ($m['player_slot'] ?? 0) < 128) === (bool) ($m['radiant_win'] ?? false),
                    'map' => null,
                    'score' => null,
                    'kills' => $kills,
                    'deaths' => $deaths,
                    'assists' => $assists,
                    'kd' => round(($kills + $assists) / max(1, $deaths), 2),
                    'hero' => $heroes[(int) ($m['hero_id'] ?? 0)] ?? null,
                    'at' => $this->time($m['start_time'] ?? null),
                ];
            }

            return [
                'game' => 'dota',
                'nickname' => (string) $player->json('profile.personaname'),
                'level' => null,
                'elo' => null,
                'rank' => $tier > 0 ? trim((self::DOTA_MEDALS[intdiv($tier, 10)] ?? '').' '.(($tier % 10) ?: '')) : null,
                'matches_total' => $win + $lose,
                'win_rate' => $win + $lose > 0 ? (int) round($win / ($win + $lose) * 100) : 0,
                'kd' => null,
                'url' => "https://www.opendota.com/players/{$account}",
                'matches' => $matches,
            ];
        });
    }

    /**
     * Перевірка ключа Faceit для адмінки.
     *
     * @return array{ok: bool, message: string}
     */
    public function testFaceit(): array
    {
        $key = $this->faceitKey();
        if ($key === null) {
            return ['ok' => false, 'message' => 'Ключ не задано.'];
        }
        try {
            $r = Http::withToken($key)->acceptJson()->timeout(8)->get(self::FACEIT.'/games/cs2');

            return $r->ok()
                ? ['ok' => true, 'message' => 'Faceit відповідає — ключ працює ✅']
                : ['ok' => false, 'message' => 'Faceit відповів '.$r->status().' — перевірте ключ (Server-side API key).'];
        } catch (Throwable $e) {
            return ['ok' => false, 'message' => 'Faceit недоступний: '.$e->getMessage()];
        }
    }

    private function time(mixed $at): ?string
    {
        if (is_numeric($at)) {
            $ts = (int) $at;

            return date(DATE_ATOM, $ts > 9_999_999_999 ? intdiv($ts, 1000) : $ts);
        }

        return is_string($at) && $at !== '' ? $at : null;
    }

    /**
     * @return array<int, string>
     */
    private function heroes(): array
    {
        return Cache::remember('match.dota.heroes', now()->addWeek(), function () {
            $out = [];
            foreach ((array) Http::acceptJson()->timeout(8)->get(self::OPENDOTA.'/heroes')->json() as $hero) {
                if (is_array($hero) && isset($hero['id'], $hero['localized_name'])) {
                    $out[(int) $hero['id']] = (string) $hero['localized_name'];
                }
            }

            return $out;
        });
    }

    /**
     * @param  callable(): (array<string, mixed>|null)  $load
     * @return array<string, mixed>|null
     */
    private function remember(string $key, callable $load): ?array
    {
        $cached = Cache::get($key);
        if (is_array($cached)) {
            return $cached === [] ? null : $cached;
        }
        try {
            $value = $load();
        } catch (Throwable) {
            $value = null;
        }
        Cache::put($key, $value ?? [], $value === null ? now()->addMinutes(10) : now()->addMinutes(30));

        return $value;
    }

    public function faceitKey(): ?string
    {
        $key = $this->settings->secret('faceit_api_key') ?? config('services.faceit.key');

        return is_string($key) && $key !== '' ? $key : null;
    }
}
