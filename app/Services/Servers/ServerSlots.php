<?php

namespace App\Services\Servers;

use App\Models\GtaServer;
use App\Models\User;
use App\Notifications\ServerSlotFree;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * «Сповістити, коли буде місце» (T32). Сервери частіше не опитуємо: дивимось лише на числа,
 * які щойно прийшли з каталогу чи від самого сервера. Одне сповіщення — і запит зникає; без нього згасає сам.
 */
class ServerSlots
{
    public const HOURS = 3;

    /** Каталог оновлюється раз на 10 хвилин; старіші числа нічого не доводять. */
    public const FRESH_MINUTES = 20;

    public function full(GtaServer $server): bool
    {
        return $this->fresh($server) && $server->players_online >= $server->players_max;
    }

    /**
     * Чи є сенс щось показувати й доки діє запит цієї людини.
     *
     * @return array{full: bool, until: string|null}|null
     */
    public function card(GtaServer $server, User $user): ?array
    {
        if (! app(Plugins::class)->on('server_slots')) {
            return null;
        }
        $until = DB::table('server_slot_waits')->where('gta_server_id', $server->id)->where('user_id', $user->id)->where('expires_at', '>', now())->value('expires_at');

        return $until === null && ! $this->full($server) ? null : [
            'full' => $this->full($server),
            'until' => $until === null ? null : Carbon::parse($until)->toIso8601String(),
        ];
    }

    public function wait(GtaServer $server, User $user): void
    {
        abort_unless($server->status === GtaServer::STATUS_PUBLISHED, 404);
        abort_unless($this->full($server), 422, 'На сервері вже є місце — заходьте.');
        DB::table('server_slot_waits')->upsert(
            [['gta_server_id' => $server->id, 'user_id' => $user->id, 'expires_at' => now()->addHours(self::HOURS), 'created_at' => now()]],
            ['gta_server_id', 'user_id'],
            ['expires_at'],
        );
    }

    public function cancel(GtaServer $server, User $user): void
    {
        DB::table('server_slot_waits')->where('gta_server_id', $server->id)->where('user_id', $user->id)->delete();
    }

    /** Прийшли нові числа. Скільки людей дізналось про вільне місце. */
    public function measured(GtaServer $server): int
    {
        $queue = (int) ($server->players_queue ?? 0);
        if (! $this->fresh($server) || $server->is_up === false || $server->players_online + $queue >= $server->players_max || ! app(Plugins::class)->on('server_slots')) {
            return 0;
        }
        $told = 0;
        $waits = DB::table('server_slot_waits')->where('gta_server_id', $server->id)->where('expires_at', '>', now())->pluck('user_id');
        foreach (User::query()->whereIn('id', $waits)->get() as $user) {
            // Прибираємо до надсилання: два джерела чисел водночас не дадуть двох сповіщень.
            if (DB::table('server_slot_waits')->where('gta_server_id', $server->id)->where('user_id', $user->id)->delete() === 1) {
                $user->notify(new ServerSlotFree($server, $server->players_max - $server->players_online - $queue));
                $told++;
            }
        }

        return $told;
    }

    public function prune(): void
    {
        DB::table('server_slot_waits')->where('expires_at', '<=', now())->delete();
    }

    private function fresh(GtaServer $server): bool
    {
        return $server->players_online !== null && (int) $server->players_max > 0
            && $server->stats_updated_at !== null && $server->stats_updated_at->gte(now()->subMinutes(self::FRESH_MINUTES));
    }
}
