<?php

namespace App\Services\Party;

use App\Models\GameAccount;
use App\Models\NearbyProfile;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Growth\FriendImport;
use App\Services\Referrals;
use App\Support\TeenMode;
use Illuminate\Support\Facades\DB;

/**
 * «Хто поруч» (за замовчуванням вимкнено; лише місто й район, без точного місця) і пошук друзів
 * зі Steam, Discord і Xbox: хто з них уже на GameCon, решту — запросити посиланням.
 */
class PlayersNearby
{
    public function __construct(private readonly FriendshipService $friendships) {}

    /** @param  array{city: string, district?: string|null, server?: string|null, meetups?: bool}  $data */
    public function enable(User $user, array $data): NearbyProfile
    {
        return NearbyProfile::query()->updateOrCreate(['user_id' => $user->id], [
            'city' => trim($data['city']), 'district' => filled($data['district'] ?? null) ? trim((string) $data['district']) : null,
            'server' => filled($data['server'] ?? null) ? trim((string) $data['server']) : null, 'meetups' => (bool) ($data['meetups'] ?? false),
        ]);
    }

    public function disable(User $user): void
    {
        NearbyProfile::query()->where('user_id', $user->id)->delete();
    }

    /** @return array{mine: array<string, mixed>|null, people: list<array<string, mixed>>} */
    public function state(User $user): array
    {
        $mine = NearbyProfile::query()->where('user_id', $user->id)->first();
        if ($mine === null) {
            return ['mine' => null, 'people' => []];
        }
        $blocked = Reputation::blockedIds($user);
        // Порівнюємо місто й сервер без урахування регістру (кирилиця — у PHP, не в SQL).
        $city = mb_strtolower($mine->city);
        $server = $mine->server !== null ? mb_strtolower($mine->server) : null;
        $people = NearbyProfile::query()->with('user')->where('user_id', '!=', $user->id)->whereNotIn('user_id', $blocked)
            ->latest('updated_at')->limit(2000)->get()
            ->filter(fn (NearbyProfile $p) => (mb_strtolower($p->city) === $city || ($server !== null && $p->server !== null && mb_strtolower($p->server) === $server))
                && ! $p->user->hiddenFrom($user) && ! $this->apart($user, $p->user))
            ->sortByDesc(fn (NearbyProfile $p) => ($p->district !== null && mb_strtolower($p->district) === mb_strtolower((string) $mine->district) ? 2 : 0) + ($p->user->is_online ? 1 : 0))
            ->take(40)->values();

        return [
            'mine' => ['city' => $mine->city, 'district' => $mine->district, 'server' => $mine->server, 'meetups' => $mine->meetups],
            'people' => array_values($people->map(fn (NearbyProfile $p) => [
                ...$p->user->toCard(),
                'city' => $p->city,
                'district' => $p->district,
                'server' => $p->server,
                'same_server' => $mine->server !== null && $p->server !== null && mb_strtolower($p->server) === mb_strtolower($mine->server),
                'meetups' => $p->meetups,
            ])->all()),
        ];
    }

    /**
     * Знайти друзів за нікнеймами з Discord, Xbox, PSN, Epic… (люди вказали їх у «ID в іграх»).
     *
     * @param  list<string>  $handles
     * @return array{found: list<array<string, mixed>>, missing: list<string>, invite_url: string}
     */
    public function findByHandles(User $user, string $platform, array $handles): array
    {
        $keys = [];
        foreach (array_slice($handles, 0, 100) as $h) {
            $k = GameAccount::key($h);
            if ($k !== '') {
                $keys[$k] = trim($h);
            }
        }
        $accounts = GameAccount::query()->with('user')->where('platform', $platform)->whereIn('value_key', array_keys($keys))
            ->where('user_id', '!=', $user->id)->whereNotIn('user_id', Reputation::blockedIds($user))->get();
        $found = [];
        foreach ($accounts as $acc) {
            if (TeenMode::shields($acc->user, $user)) {
                continue;
            }
            $found[] = [...$acc->user->toCard(), 'handle' => $acc->value, 'state' => $this->friendships->status($user, $acc->user)];
            unset($keys[$acc->value_key]);
        }

        // Discord: ще й ті, хто увійшов через Discord (нікнейм збережено в акаунті).
        if ($platform === 'discord' && $keys !== []) {
            $seen = array_column($found, 'id');
            foreach (User::query()->whereIn(DB::raw('LOWER(discord_username)'), array_keys($keys))->whereNotIn('id', [$user->id, ...$seen, ...Reputation::blockedIds($user)])->limit(50)->get() as $u) {
                if (TeenMode::shields($u, $user)) {
                    continue;
                }
                $found[] = [...$u->toCard(), 'handle' => (string) $u->discord_username, 'state' => $this->friendships->status($user, $u)];
                unset($keys[GameAccount::key((string) $u->discord_username)]);
            }
        }

        return ['found' => $found, 'missing' => array_values($keys), 'invite_url' => $this->inviteUrl($user)];
    }

    /** Підлітка й незнайомого дорослого не показуємо одне одному. */
    private function apart(User $a, User $b): bool
    {
        return TeenMode::shields($a, $b) || TeenMode::shields($b, $a);
    }

    /** @return array<string, mixed> */
    public function steam(User $user): array
    {
        return [...app(FriendImport::class)->steam($user), 'invite_url' => $this->inviteUrl($user)];
    }

    public function inviteUrl(User $user): string
    {
        return app(Referrals::class)->link($user);
    }
}
