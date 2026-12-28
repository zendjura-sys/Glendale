<?php

namespace App\Services\Pc;

use App\Models\PcGame;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Запуск гри на своєму ПК з телефона. ПК, де це дозволено, раз на кілька секунд каже «я тут» і забирає команду;
 * телефон лише називає гру зі списку саме цього ПК. Живе в кеші: команда коротша за хвилину, історії немає.
 *
 * @phpstan-type Command array{id: string, game: string, status: string, at: int}
 * @phpstan-type Device array{id: string, name: string, seen: int, games: list<string>, command: Command|null}
 */
class PcRemote
{
    public const PLUGIN = 'pc_remote';

    /** ПК мовчить довше — він не в мережі (питає раз на 4 секунди). */
    public const ONLINE_SECONDS = 15;

    /** Незабрана команда старша за це вже не виконується: людина могла давно відійти. */
    public const COMMAND_SECONDS = 20;

    private const MAX_DEVICES = 5;

    private const REMEMBER_DAYS = 30;

    public const RESULTS = ['started', 'missing', 'client', 'failed'];

    /**
     * ПК на зв’язку: повертаємо команду (один раз) або просимо список ігор, якщо його тут ще немає.
     *
     * @param  list<string>|null  $games
     * @return array{command: array{id: string, game: string}|null, need_games: bool}
     */
    public function beat(User $user, string $device, string $name, ?array $games): array
    {
        $out = ['command' => null, 'need_games' => false];
        $this->change($user, function (array $devices) use ($device, $name, $games, &$out): array {
            $row = $devices[$device] ?? ['id' => $device, 'name' => $name, 'seen' => 0, 'games' => [], 'command' => null];
            $out['need_games'] = $games === null && ! isset($devices[$device]);
            $row['name'] = $name;
            $row['seen'] = now()->getTimestamp();
            $row['games'] = $games ?? $row['games'];
            $command = $row['command'];
            if ($command !== null && $command['status'] === 'waiting') {
                $fresh = $this->fresh($command);
                $row['command'] = [...$command, 'status' => $fresh ? 'taken' : 'silent'];
                $out['command'] = $fresh ? ['id' => $command['id'], 'game' => $command['game']] : null;
            }
            $devices[$device] = $row;
            uasort($devices, fn (array $a, array $b) => $b['seen'] <=> $a['seen']);

            return array_slice($devices, 0, self::MAX_DEVICES, true);
        });

        return $out;
    }

    /** ПК каже, що вийшло. Відповідь на чужу чи вже замінену команду нічого не змінює. */
    public function result(User $user, string $device, string $command, string $status): void
    {
        $this->change($user, function (array $devices) use ($device, $command, $status): array {
            if (($devices[$device]['command']['id'] ?? null) === $command) {
                $devices[$device]['command']['status'] = $status;
            }

            return $devices;
        });
    }

    /** Вимкнули на ПК або вийшли з акаунта — телефон одразу його не бачить. */
    public function forget(User $user, string $device): void
    {
        $this->change($user, function (array $devices) use ($device): array {
            unset($devices[$device]);

            return $devices;
        });
    }

    /**
     * Комп’ютери для телефона: у мережі чи ні та які ігри там є ($slug — лише одна гра каталогу).
     *
     * @return list<array{id: string, name: string, online: bool, games: list<array{id: string, title: string, slug: string|null}>}>
     */
    public function devices(User $user, ?string $slug = null): array
    {
        $devices = $this->read($user);
        if ($devices === []) {
            return [];
        }
        $known = PcGame::query()->where('user_id', $user->id)->with('game:id,slug,name')->get()->keyBy(fn (PcGame $g) => "{$g->launcher}:{$g->key}");

        return array_values(array_map(function (array $d) use ($known, $slug): array {
            $games = [];
            foreach ($d['games'] as $id) {
                $game = $known->get($id);
                if ($game !== null && ($slug === null || $game->game?->slug === $slug)) {
                    $games[] = ['id' => $id, 'title' => $game->game->name ?? $game->title, 'slug' => $game->game?->slug];
                }
            }

            return ['id' => $d['id'], 'name' => $d['name'], 'online' => $this->online($d), 'games' => $games];
        }, $devices));
    }

    /** Попросити ПК запустити гру. Повторне натискання повертає ту саму команду, а не другу. */
    public function launch(User $user, string $device, string $game): string
    {
        $id = '';
        $this->change($user, function (array $devices) use ($device, $game, &$id): array {
            $row = $devices[$device] ?? null;
            if ($row === null || ! $this->online($row)) {
                throw ValidationException::withMessages(['device' => 'Комп’ютер не в мережі. Увімкніть його й відкрийте GameCon.']);
            }
            if (! in_array($game, $row['games'], true)) {
                throw ValidationException::withMessages(['game' => 'Цієї гри немає на вибраному комп’ютері.']);
            }
            $command = $row['command'];
            if ($command !== null && $command['game'] === $game && in_array($command['status'], ['waiting', 'taken'], true) && $this->fresh($command)) {
                $id = $command['id'];

                return $devices;
            }
            $id = (string) Str::uuid();
            $devices[$device]['command'] = ['id' => $id, 'game' => $game, 'status' => 'waiting', 'at' => now()->getTimestamp()];

            return $devices;
        });

        return $id;
    }

    /** waiting — ПК ще не забрав; taken — запускає; started, missing, client, failed — відповів; silent — мовчить. */
    public function status(User $user, string $command): string
    {
        foreach ($this->read($user) as $device) {
            $row = $device['command'];
            if ($row !== null && $row['id'] === $command) {
                return in_array($row['status'], ['waiting', 'taken'], true) && ! $this->fresh($row) ? 'silent' : $row['status'];
            }
        }

        return 'silent';
    }

    /** @param  Command  $command */
    private function fresh(array $command): bool
    {
        return now()->getTimestamp() - $command['at'] <= self::COMMAND_SECONDS;
    }

    /** @param  Device  $device */
    private function online(array $device): bool
    {
        return now()->getTimestamp() - $device['seen'] <= self::ONLINE_SECONDS;
    }

    /** @return array<string, Device> */
    private function read(User $user): array
    {
        $devices = Cache::get($this->key($user));

        return is_array($devices) ? $devices : [];
    }

    /** @param  callable(array<string, Device>): array<string, Device>  $change */
    private function change(User $user, callable $change): void
    {
        Cache::lock($this->key($user).':lock', 5)->block(3, function () use ($user, $change): void {
            Cache::put($this->key($user), $change($this->read($user)), now()->addDays(self::REMEMBER_DAYS));
        });
    }

    private function key(User $user): string
    {
        return "pc:remote:{$user->id}";
    }
}
