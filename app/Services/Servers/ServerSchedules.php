<?php

namespace App\Services\Servers;

use App\Models\GtaServer;
use App\Models\Save;
use App\Models\ServerChronicleEntry;
use App\Models\ServerSchedule;
use App\Models\User;
use App\Notifications\ServerWipeNotice;
use App\Services\Moderation\ContentFilter;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Рестарти й вайпи за планом: власник підтвердженого сервера ставить час, гравці бачать зворотний відлік.
 * Про вайп нагадуємо за пів години тим, хто тримає сервер в обраних і сам увімкнув нагадування.
 * Про рестарти не сповіщаємо ніколи. Вайп, що минув, сам стає записом у хроніці.
 */
class ServerSchedules
{
    public const PLUGIN = 'server_schedule';

    public const MAX = 5;

    public const REMIND_MINUTES = 30;

    public const MAX_DAYS = 90;

    public function __construct(private readonly Plugins $plugins, private readonly ContentFilter $filter) {}

    /**
     * @return array{items: list<array{id: int, kind: string, repeats: string, note: string|null, next_at: string|null}>, alerts: bool, can_manage: bool, verified: bool}|null
     */
    public function card(GtaServer $server, User $viewer): ?array
    {
        if (! $this->plugins->on(self::PLUGIN)) {
            return null;
        }

        return [
            'items' => array_values($this->live()->where('gta_server_id', $server->id)->where('next_at', '>', now())->orderBy('next_at')->get()
                ->map(fn (ServerSchedule $s) => ['id' => $s->id, 'kind' => $s->kind, 'repeats' => $s->repeats, 'note' => $s->note, 'next_at' => $s->next_at?->toIso8601String()])->all()),
            'alerts' => $this->alerts($server, $viewer),
            'can_manage' => $this->runs($server, $viewer),
            'verified' => $server->verified_at !== null,
        ];
    }

    /**
     * @param  array{kind: string, repeats: string, at: string, note?: string|null}  $data
     */
    public function add(GtaServer $server, User $owner, array $data): ServerSchedule
    {
        $this->ensure($server, $owner);
        $fields = $this->fields($owner, $data);

        return DB::transaction(function () use ($server, $owner, $fields) {
            GtaServer::query()->whereKey($server->id)->lockForUpdate()->first();
            if ($this->live()->where('gta_server_id', $server->id)->whereNotNull('next_at')->count() >= self::MAX) {
                throw ValidationException::withMessages(['at' => 'Можна тримати до '.self::MAX.' запланованих рестартів і вайпів.']);
            }
            $row = ServerSchedule::query()->create(['gta_server_id' => $server->id, 'user_id' => $owner->id, ...$fields]);
            Log::info('servers.schedule.add', ['server' => $server->id, 'schedule' => $row->id, 'by' => $owner->id]);

            return $row;
        });
    }

    /**
     * @param  array{kind: string, repeats: string, at: string, note?: string|null}  $data
     */
    public function move(GtaServer $server, ServerSchedule $row, User $owner, array $data): void
    {
        $this->ensure($server, $owner, $row);
        abort_if($row->next_at === null, 404);
        $before = $row->next_at;
        $warned = $this->warned($row);
        $row->update($this->fields($owner, $data));
        Log::info('servers.schedule.move', ['server' => $server->id, 'schedule' => $row->id, 'by' => $owner->id]);
        // Хто вже отримав «за пів години вайп», має дізнатися, що час інший.
        if ($warned && ($row->kind !== ServerSchedule::WIPE || ! $before->equalTo($row->next_at))) {
            $at = $row->next_at;
            $row->kind === ServerSchedule::WIPE
                ? $this->tell($server, "Вайп на {$server->name} перенесено", fn (string $zone) => 'Новий час: '.$at->copy()->setTimezone($zone)->format('d.m, H:i'))
                : $this->tell($server, "Вайп на {$server->name} скасовано", fn () => 'Замість нього — звичайний рестарт.');
        }
    }

    public function cancel(GtaServer $server, ServerSchedule $row, User $owner): void
    {
        $this->ensure($server, $owner, $row);
        $warned = $this->warned($row);
        $row->delete();
        Log::info('servers.schedule.cancel', ['server' => $server->id, 'schedule' => $row->id, 'by' => $owner->id]);
        if ($warned) {
            $this->tell($server, "Вайп на {$server->name} скасовано", fn () => 'Власник сервера прибрав його з розкладу.');
        }
    }

    /** Згода на нагадування. Вмикаючи її, людина заодно зберігає сервер в обрані: без цього нагадувань немає. */
    public function setAlerts(GtaServer $server, User $user, bool $on): void
    {
        $this->plugins->ensure(self::PLUGIN);
        if (! $on) {
            DB::table('server_wipe_alerts')->where('gta_server_id', $server->id)->where('user_id', $user->id)->delete();

            return;
        }
        abort_unless($server->status === GtaServer::STATUS_PUBLISHED, 404);
        Save::query()->firstOrCreate(['user_id' => $user->id, 'kind' => Save::SERVER, 'subject_id' => $server->id]);
        DB::table('server_wipe_alerts')->insertOrIgnore(['gta_server_id' => $server->id, 'user_id' => $user->id, 'created_at' => now()]);
    }

    /** Раз на кілька хвилин: нагадати про близькі вайпи, а минулі — записати в хроніку й перенести на наступний раз. */
    public function tick(): int
    {
        if (! $this->plugins->on(self::PLUGIN)) {
            return 0;
        }
        $told = 0;
        $soon = $this->live()->with('server')->where('kind', ServerSchedule::WIPE)
            ->where('next_at', '>', now())->where('next_at', '<=', now()->addMinutes(self::REMIND_MINUTES))
            ->where(fn (Builder $q) => $q->whereNull('reminded_for')->orWhereColumn('reminded_for', '!=', 'next_at'))->get();
        foreach ($soon as $row) {
            $at = $row->next_at;
            // Спершу позначка: два запуски поспіль не надішлють те саме двічі.
            if ($at === null || ServerSchedule::query()->whereKey($row->id)->where('next_at', $at)->where(fn (Builder $q) => $q->whereNull('reminded_for')->orWhereColumn('reminded_for', '!=', 'next_at'))->update(['reminded_for' => $at]) === 0) {
                continue;
            }
            $minutes = max(1, (int) ceil(now()->diffInSeconds($at, true) / 60));
            $told += $this->tell($row->server, "Через {$minutes} хв вайп на {$row->server->name}", fn (string $zone) => $row->note ?? 'Початок о '.$at->copy()->setTimezone($zone)->format('H:i'));
        }

        foreach (ServerSchedule::query()->with('server')->whereNotNull('next_at')->where('next_at', '<=', now())->limit(200)->get() as $row) {
            $this->finish($row);
        }

        return $told;
    }

    /** Наступний раз о тій самій годині за годинником власника — і після переведення годинників. */
    public static function following(CarbonInterface $at, string $repeats, string $zone): ?CarbonInterface
    {
        if ($repeats === 'once') {
            return null;
        }
        $local = Carbon::instance($at)->setTimezone($zone);
        for ($n = 1; ; $n++) {
            // Лік від початкового часу: пропущена навесні година не зсуває всі наступні дні.
            $next = $local->copy()->addDays($repeats === 'weekly' ? $n * 7 : $n);
            if ($next->isFuture()) {
                return $next->utc();
            }
        }
    }

    private function finish(ServerSchedule $row): void
    {
        $at = $row->next_at;
        if ($at === null) {
            return;
        }
        $server = $row->server;
        $moved = ServerSchedule::query()->whereKey($row->id)->where('next_at', $at)->update(['next_at' => self::following($at, $row->repeats, $row->timezone)]);
        if ($moved === 0 || $row->kind !== ServerSchedule::WIPE || ! $this->plugins->on('server_chronicle')
            || $server->owner_id !== $row->user_id || $server->verified_at === null) {
            return;
        }
        ServerChronicleEntry::query()->create([
            'gta_server_id' => $server->id, 'user_id' => $row->user_id, 'kind' => 'wipe', 'title' => 'Вайп сервера', 'body' => $row->note,
            'happened_on' => $at->copy()->setTimezone($row->timezone)->toDateString(), 'status' => 'approved', 'decided_by' => $row->user_id,
        ]);
    }

    /**
     * Розклад діє, доки сервер підтверджений і належить тому, хто його склав.
     *
     * @return Builder<ServerSchedule>
     */
    private function live(): Builder
    {
        return ServerSchedule::query()->whereHas('server', fn (Builder $q) => $q->where('status', GtaServer::STATUS_PUBLISHED)->whereNotNull('verified_at')->whereColumn('gta_servers.owner_id', 'server_schedules.user_id'));
    }

    private function warned(ServerSchedule $row): bool
    {
        return $row->kind === ServerSchedule::WIPE && $row->next_at !== null && $row->next_at->isFuture() && $row->reminded_for !== null && $row->reminded_for->equalTo($row->next_at);
    }

    private function alerts(GtaServer $server, User $user): bool
    {
        return DB::table('server_wipe_alerts')->where('gta_server_id', $server->id)->where('user_id', $user->id)->exists()
            && Save::query()->where('user_id', $user->id)->where('kind', Save::SERVER)->where('subject_id', $server->id)->exists();
    }

    /**
     * @param  callable(string): string  $excerpt  отримує пояс людини
     */
    private function tell(GtaServer $server, string $text, callable $excerpt): int
    {
        $count = 0;
        User::query()
            ->whereIn('id', DB::table('server_wipe_alerts')->where('gta_server_id', $server->id)->select('user_id'))
            ->whereIn('id', Save::query()->where('kind', Save::SERVER)->where('subject_id', $server->id)->select('user_id'))
            ->chunkById(500, function ($users) use (&$count, $server, $text, $excerpt) {
                UserTime::notify($users, fn (string $zone) => new ServerWipeNotice($server, $text, $excerpt($zone)));
                $count += $users->count();
            });

        return $count;
    }

    private function runs(GtaServer $server, User $user): bool
    {
        return $server->owner_id === $user->id && $server->verified_at !== null && $server->status === GtaServer::STATUS_PUBLISHED;
    }

    private function ensure(GtaServer $server, User $owner, ?ServerSchedule $row = null): void
    {
        $this->plugins->ensure(self::PLUGIN);
        abort_unless($server->owner_id === $owner->id, 403, 'Розклад складає власник сервера.');
        abort_if($row !== null && $row->gta_server_id !== $server->id, 404);
        if (! $this->runs($server, $owner)) {
            throw ValidationException::withMessages(['at' => 'Спершу підтвердьте сервер: розклад ведуть лише підтверджені власники.']);
        }
    }

    /**
     * @param  array{kind: string, repeats: string, at: string, note?: string|null}  $data
     * @return array{kind: string, repeats: string, note: string|null, timezone: string, next_at: Carbon}
     */
    private function fields(User $owner, array $data): array
    {
        if ($data['kind'] === ServerSchedule::WIPE && $data['repeats'] === 'daily') {
            throw ValidationException::withMessages(['repeats' => 'Щоденним буває лише рестарт. Для вайпу виберіть «один раз» або «щотижня».']);
        }
        $at = UserTime::parse($data['at'])->startOfMinute();
        if ($at->lt(now()->addMinutes(5)) || $at->gt(now()->addDays(self::MAX_DAYS))) {
            throw ValidationException::withMessages(['at' => 'Виберіть час від п’яти хвилин до '.self::MAX_DAYS.' днів наперед.']);
        }
        $note = trim((string) ($data['note'] ?? ''));

        return ['kind' => $data['kind'], 'repeats' => $data['repeats'], 'note' => $note === '' ? null : $this->filter->clean($note), 'timezone' => UserTime::zone($owner), 'next_at' => $at];
    }
}
