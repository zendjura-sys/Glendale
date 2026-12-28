<?php

namespace App\Services\Pc;

use App\Models\Game;
use App\Models\PcGame;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Presence\PlayingStatus;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * «Усі ігри ПК в одному місці»: ПК-програма знаходить ігри лаунчерів і свої (без шляхів до файлів) і шле список сюди;
 * тут — зв’язок із каталогом, хто з друзів зараз у цій грі й у кого з друзів вона теж є.
 */
class PcLibrary
{
    public const MAX = 400;

    private const MAX_DEVICES = 5;

    public function __construct(private readonly PlayingStatus $status, private readonly FriendshipService $friendships) {}

    /**
     * Повний список з ПК: додаємо й оновлюємо, а те, чого на цьому ПК вже немає (видалили гру), прибираємо.
     * Списки інших комп’ютерів людини не чіпаємо.
     *
     * @param  list<array{launcher: string, key: string, title: string, last_played_at?: string|null, minutes?: int|null}>  $items
     * @param  array{id: string, name: string, system: string}|null  $device  комп’ютер; null — програма старої версії
     */
    public function sync(User $user, array $items, ?array $device = null): int
    {
        $computer = $device['id'] ?? '';
        $items = array_slice($items, 0, self::MAX);
        $keep = [];
        DB::transaction(function () use ($user, $items, $device, $computer, &$keep) {
            foreach ($items as $item) {
                $launcher = array_key_exists($item['launcher'], PcGame::LAUNCHERS) ? $item['launcher'] : 'other';
                $title = trim($item['title']);
                $key = trim($item['key']);
                if ($title === '' || $key === '') {
                    continue;
                }
                $played = isset($item['last_played_at']) ? rescue(fn () => Carbon::parse((string) $item['last_played_at']), null, false) : null;
                $game = PcGame::query()->updateOrCreate(
                    ['user_id' => $user->id, 'device' => $computer, 'launcher' => $launcher, 'key' => $key],
                    ['title' => $title, 'game_id' => $this->status->matchGame($title)?->id, 'last_played_at' => $played, 'minutes' => (int) ($item['minutes'] ?? 0)],
                );
                $keep[] = $game->id;
            }
            PcGame::query()->where('user_id', $user->id)->where('device', $computer)->whereNotIn('id', $keep)->delete();
            if ($device === null) {
                return;
            }
            // Стара програма працювала лише з Windows і без номера: оновлена версія забирає той список собі.
            if ($device['system'] === 'win32') {
                PcGame::query()->where('user_id', $user->id)->where('device', '')->delete();
            }
            DB::table('pc_devices')->updateOrInsert(['user_id' => $user->id, 'device' => $computer], ['name' => $device['name'], 'synced_at' => now()]);
            $old = DB::table('pc_devices')->where('user_id', $user->id)->orderByDesc('synced_at')->orderByDesc('id')->skip(self::MAX_DEVICES)->limit(100)->pluck('device');
            foreach ($old as $id) {
                $this->forget($user, (string) $id);
            }
        });

        return count($keep);
    }

    /** Комп’ютером більше не користуються: прибрати його список. */
    public function forget(User $user, string $device): void
    {
        PcGame::query()->where('user_id', $user->id)->where('device', $device)->delete();
        DB::table('pc_devices')->where('user_id', $user->id)->where('device', $device)->delete();
    }

    /**
     * Моя бібліотека: ігри (недавні першими), хто з друзів зараз у кожній і в скількох друзів вона теж є.
     *
     * Та сама гра на двох комп’ютерах — один запис зі спільним часом.
     *
     * @return array{games: list<array<string, mixed>>, devices: list<array{id: string, name: string, games: int}>, launchers: array<string, string>, synced_at: string|null, playing_now: int}
     */
    public function forUser(User $user): array
    {
        $games = PcGame::query()->where('user_id', $user->id)->with('game:id,name,slug,cover')
            ->orderByRaw('last_played_at is null')->orderByDesc('last_played_at')->orderBy('title')->get();
        $friendIds = $this->friendships->friendIds($user);
        $playing = $this->friendsPlaying($friendIds);
        $owners = $games->pluck('game_id')->filter()->isEmpty() || $friendIds === [] ? collect() : PcGame::query()
            ->whereIn('user_id', $friendIds)->whereIn('game_id', $games->pluck('game_id')->filter()->all())
            ->select('game_id', DB::raw('count(distinct user_id) as n'))->groupBy('game_id')->pluck('n', 'game_id');

        $devices = DB::table('pc_devices')->where('user_id', $user->id)->orderByDesc('synced_at')->pluck('name', 'device');
        $copies = $games->groupBy(fn (PcGame $g) => $g->launcher.':'.$g->key);

        $list = $copies->map(function (Collection $same) use ($playing, $owners, $devices) {
            /** @var PcGame $g */
            $g = $same->firstOrFail();
            $key = PlayingStatus::normalize($g->title);
            $now = array_values(array_filter($playing, fn (array $p) => ($g->game_id !== null && $p['game_id'] === $g->game_id) || $p['key'] === $key));

            return [
                'id' => $g->id,
                'launcher' => $g->launcher,
                'key' => $g->key,
                'title' => $g->title,
                'last_played_at' => $g->last_played_at?->toIso8601String(),
                'minutes' => (int) $same->sum('minutes'),
                'devices' => array_values($same->map(fn (PcGame $c) => $devices[$c->device] ?? null)->filter()->unique()->all()),
                'game' => $g->game ? ['name' => $g->game->name, 'slug' => $g->game->slug, 'cover' => $g->game->cover] : null,
                'friends_now' => array_map(fn (array $p) => $p['user'], array_slice($now, 0, 6)),
                'friends_own' => (int) ($g->game_id !== null ? ($owners[$g->game_id] ?? 0) : 0),
            ];
        })->sortByDesc(fn (array $g) => count($g['friends_now']))->values()->all();

        return [
            'games' => array_values($list),
            'devices' => array_values($devices->map(fn (string $name, string $id) => ['id' => $id, 'name' => $name, 'games' => $games->where('device', $id)->count()])->all()),
            'launchers' => PcGame::LAUNCHERS,
            'synced_at' => $games->max('updated_at')?->toIso8601String(),
            'playing_now' => count(array_filter($list, fn (array $g) => $g['friends_now'] !== [])),
        ];
    }

    /**
     * Друзі, які саме зараз у грі (статус «Граю»).
     *
     * @param  list<int>  $friendIds
     * @return list<array{game_id: int|null, key: string, user: array<string, mixed>}>
     */
    private function friendsPlaying(array $friendIds): array
    {
        if ($friendIds === []) {
            return [];
        }

        return array_values(User::query()->whereIn('id', $friendIds)->where('playing_kind', 'game')->where('playing_until', '>', now())->limit(200)->get()
            ->map(fn (User $u) => [
                'game_id' => $u->playing_ref_id !== null ? (int) $u->playing_ref_id : null,
                'key' => PlayingStatus::normalize($u->playing_label),
                'user' => $u->toCard(),
            ])->all());
    }

    /**
     * Живий блок лобі: мої ігри з ПК, у які друзі грають просто зараз.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        if (! PcGame::query()->where('user_id', $user->id)->exists()) {
            return [];
        }
        $games = array_filter($this->forUser($user)['games'], fn (array $g) => $g['friends_now'] !== []);

        return array_values(array_map(fn (array $g) => [
            'kind' => 'pc_library',
            'title' => $g['game']['name'] ?? $g['title'],
            'cover' => $g['game']['cover'] ?? null,
            'launcher' => $g['launcher'],
            'friends' => $g['friends_now'],
            'href' => '/pc',
        ], array_slice($games, 0, 3)));
    }

    /** Гра в каталозі для запису бібліотеки (для FPS-звітів і сторінки гри). */
    public function gameFor(string $title): ?Game
    {
        return $this->status->matchGame($title);
    }
}
