<?php

namespace App\Services\Clans;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\GuildRaid;
use App\Models\GuildRaidSignup;
use App\Models\User;
use App\Notifications\GuildRaidNotice;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Рейди гільдій у MMO: розклад зі слотами (танк, хіл, ДД), запис на слот із запасом,
 * DKP за участь і розподіл здобичі за DKP. Ведуть офіцери з правом «Створювати заходи».
 */
class GuildRaids
{
    public const REMIND_MINUTES = 60;

    public function __construct(private readonly ClanService $clans) {}

    public function available(Clan $clan): bool
    {
        return $clan->type === 'guild' && app(Plugins::class)->on('guild_raids');
    }

    public function canManage(Clan $clan, ?User $user): bool
    {
        return $this->clans->can($this->clans->member($clan, $user), $clan, 'events.manage');
    }

    /**
     * @param  array{title: string, note?: string|null, starts_at: string, tanks: int, healers: int, dps: int, dkp: int}  $data
     */
    public function create(Clan $clan, User $user, array $data): GuildRaid
    {
        $this->ensureManager($clan, $user);
        $raid = GuildRaid::query()->create([...$data, 'clan_id' => $clan->id, 'created_by' => $user->id, 'status' => GuildRaid::OPEN]);
        $this->clans->log($clan, $user, 'raids', "Призначено рейд «{$raid->title}»");
        $this->notifyMembers($clan, $raid, function (string $zone) use ($raid) {
            $time = $raid->starts_at->setTimezone($zone)->format('d.m H:i');

            return "Новий рейд «{$raid->title}» — {$time}. Запишіться на слот.";
        }, $user->id);

        return $raid;
    }

    /** Запис на рейд: є вільний слот ролі — в основу, ні — у запас. Зміна ролі — новий запис. */
    public function signup(GuildRaid $raid, User $user, string $role, ?string $note): GuildRaidSignup
    {
        $this->ensureMember($raid->clan, $user);
        $this->expect($raid->status === GuildRaid::OPEN && $raid->starts_at->isFuture(), 'Запис на цей рейд закрито.');
        $this->expect(isset(GuildRaid::ROLES[$role]), 'Оберіть роль: танк, хіл чи ДД.');

        return DB::transaction(function () use ($raid, $user, $role, $note) {
            GuildRaid::query()->lockForUpdate()->findOrFail($raid->id);
            GuildRaidSignup::query()->where('raid_id', $raid->id)->where('user_id', $user->id)->delete();
            $taken = GuildRaidSignup::query()->where('raid_id', $raid->id)->where('role', $role)->where('slot', GuildRaidSignup::MAIN)->count();

            return GuildRaidSignup::query()->create([
                'raid_id' => $raid->id, 'user_id' => $user->id, 'role' => $role, 'note' => $note,
                'slot' => $taken < $raid->slots($role) ? GuildRaidSignup::MAIN : GuildRaidSignup::BENCH,
            ]);
        });
    }

    /** Вийти з рейду; перший із запасу на цю роль переходить в основу. */
    public function leave(GuildRaid $raid, User $user): void
    {
        $this->expect($raid->status === GuildRaid::OPEN, 'Рейд уже завершено.');
        DB::transaction(function () use ($raid, $user) {
            $mine = GuildRaidSignup::query()->where('raid_id', $raid->id)->where('user_id', $user->id)->first();
            if ($mine === null) {
                return;
            }
            $mine->delete();
            if ($mine->slot === GuildRaidSignup::MAIN) {
                $next = GuildRaidSignup::query()->with('user')->where('raid_id', $raid->id)->where('role', $mine->role)->where('slot', GuildRaidSignup::BENCH)->orderBy('id')->first();
                if ($next !== null) {
                    $next->update(['slot' => GuildRaidSignup::MAIN]);
                    $next->user->notify(new GuildRaidNotice("Звільнився слот — ви в основі рейду «{$raid->title}».", $raid->clan->display_name, $this->url($raid->clan), null));
                }
            }
        });
    }

    /** Завершити рейд: присутні отримують DKP (за замовчуванням — усі з основи). */
    /**
     * @param  list<int>  $attended
     */
    public function complete(GuildRaid $raid, User $user, array $attended): int
    {
        $this->ensureManager($raid->clan, $user);
        $this->expect($raid->status === GuildRaid::OPEN, 'Рейд уже завершено.');

        return DB::transaction(function () use ($raid, $user, $attended) {
            $signups = GuildRaidSignup::query()->where('raid_id', $raid->id)->get();
            $count = 0;
            foreach ($signups as $s) {
                $was = in_array($s->user_id, $attended, true);
                $s->update(['attended' => $was]);
                if ($was && $raid->dkp > 0) {
                    $this->ledger($raid->clan, $s->user_id, $raid->dkp, "Рейд «{$raid->title}»", $raid->id, null, $user->id);
                    $count++;
                }
            }
            $raid->update(['status' => GuildRaid::DONE]);
            $this->clans->log($raid->clan, $user, 'raids', "Рейд «{$raid->title}» завершено: DKP отримали {$count}");

            return $count;
        });
    }

    /** Здобич гравцю за DKP (списується з балансу; у мінус — ні). */
    public function loot(GuildRaid $raid, User $officer, int $userId, string $item, int $cost): void
    {
        $this->ensureManager($raid->clan, $officer);
        $this->expect(GuildRaidSignup::query()->where('raid_id', $raid->id)->where('user_id', $userId)->exists(), 'Здобич отримує учасник цього рейду.');
        $balance = $this->balance($raid->clan, $userId);
        $this->expect($cost <= $balance, "У гравця лише {$balance} DKP.");
        $this->ledger($raid->clan, $userId, -$cost, "Здобич: {$item}", $raid->id, $item, $officer->id);
        $name = User::query()->whereKey($userId)->value('name') ?? '—';
        $this->clans->log($raid->clan, $officer, 'raids', "Здобич «{$item}» → {$name} за {$cost} DKP");
    }

    /** Ручне коригування DKP (штраф чи бонус) — офіцер, із причиною. */
    public function adjust(Clan $clan, User $officer, int $userId, int $amount, string $reason): void
    {
        $this->ensureManager($clan, $officer);
        $this->expect(ClanMember::query()->where('clan_id', $clan->id)->where('user_id', $userId)->where('status', ClanMember::STATUS_ACTIVE)->exists(), 'Оберіть учасника гільдії.');
        $this->ledger($clan, $userId, $amount, $reason, null, null, $officer->id);
        $this->clans->log($clan, $officer, 'raids', 'DKP '.($amount > 0 ? '+' : '').$amount.': '.$reason);
    }

    public function cancel(GuildRaid $raid, User $user): void
    {
        $this->ensureManager($raid->clan, $user);
        $this->expect($raid->status === GuildRaid::OPEN, 'Рейд уже завершено.');
        $raid->update(['status' => GuildRaid::CANCELLED]);
        $this->clans->log($raid->clan, $user, 'raids', "Рейд «{$raid->title}» скасовано");
    }

    public function balance(Clan $clan, int $userId): int
    {
        return (int) DB::table('guild_dkp')->where('clan_id', $clan->id)->where('user_id', $userId)->sum('amount');
    }

    /**
     * Усе для вкладки «Рейди»: найближчі й минулі рейди зі складом, таблиця DKP і журнал.
     *
     * @return array<string, mixed>
     */
    public function state(Clan $clan, User $user): array
    {
        $this->ensureMember($clan, $user);
        $raids = GuildRaid::query()->with('signups.user')->where('clan_id', $clan->id)
            ->where(fn ($q) => $q->where('status', GuildRaid::OPEN)->orWhere('starts_at', '>=', now()->subDays(30)))
            ->orderByRaw("case when status = 'open' then 0 else 1 end")->orderBy('starts_at')->limit(30)->get();
        $members = ClanMember::query()->with('user')->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)->get()
            ->filter(fn (ClanMember $m) => $m->user !== null);
        $balances = DB::table('guild_dkp')->where('clan_id', $clan->id)->groupBy('user_id')
            ->selectRaw('user_id, SUM(amount) as total, SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) as earned')->get()->keyBy('user_id');
        $dkp = array_values($members->map(fn (ClanMember $m) => [
            'user' => ['id' => $m->user->id, 'name' => $m->nickname ?: $m->user->name, 'avatar_url' => $m->user->avatar_url],
            'dkp' => (int) ($balances[$m->user_id]->total ?? 0),
            'earned' => (int) ($balances[$m->user_id]->earned ?? 0),
        ])->sortByDesc('dkp')->values()->all());
        $names = $members->mapWithKeys(fn (ClanMember $m) => [$m->user_id => $m->nickname ?: $m->user->name]);
        $log = DB::table('guild_dkp')->where('clan_id', $clan->id)->latest('id')->limit(30)->get();

        return [
            'roles' => GuildRaid::ROLES,
            'can_manage' => $this->canManage($clan, $user),
            'me' => $user->id,
            'my_dkp' => $this->balance($clan, $user->id),
            'raids' => array_values($raids->map(fn (GuildRaid $r) => $this->card($r, $user))->all()),
            'dkp' => $dkp,
            'log' => array_values($log->map(fn ($row) => [
                'id' => (int) $row->id,
                'user' => $names[$row->user_id] ?? '—',
                'amount' => (int) $row->amount,
                'reason' => (string) $row->reason,
                'item' => $row->item,
                'at' => (string) $row->created_at,
            ])->all()),
        ];
    }

    /**
     * Найближчий рейд гільдій людини для лобі: скільки слотів вільно й чи записана вона.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        if (! app(Plugins::class)->on('guild_raids')) {
            return [];
        }
        $clanIds = ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('clan_id')->all();
        $raids = GuildRaid::query()->with(['clan', 'signups'])->whereIn('clan_id', $clanIds)->where('status', GuildRaid::OPEN)
            ->whereBetween('starts_at', [now(), now()->addDays(2)])->orderBy('starts_at')->limit(2)->get()
            ->filter(fn (GuildRaid $r) => $r->clan->type === 'guild');

        return array_values($raids->map(fn (GuildRaid $r) => [
            ...$this->card($r, $user, false),
            'clan' => ['name' => $r->clan->display_name, 'slug' => $r->clan->slug],
            'href' => $this->url($r->clan),
        ])->all());
    }

    /** Нагадування записаним за годину до рейду. */
    public function remind(): int
    {
        if (! app(Plugins::class)->on('guild_raids')) {
            return 0;
        }
        $count = 0;
        foreach (GuildRaid::query()->with(['clan', 'signups.user'])->where('status', GuildRaid::OPEN)->whereNull('reminded_at')
            ->whereBetween('starts_at', [now(), now()->addMinutes(self::REMIND_MINUTES)])->limit(50)->get() as $raid) {
            $raid->update(['reminded_at' => now()]);
            $users = $raid->signups->where('slot', GuildRaidSignup::MAIN)->map(fn (GuildRaidSignup $s) => $s->user)->filter()->values();
            UserTime::notify($users, function (string $zone) use ($raid) {
                $time = $raid->starts_at->setTimezone($zone)->format('H:i');

                return new GuildRaidNotice("Рейд «{$raid->title}» о {$time} — збір за годину.", $raid->clan->display_name, $this->url($raid->clan), null);
            });
            $count++;
        }

        return $count;
    }

    public function url(Clan $clan): string
    {
        return '/clans/'.$clan->slug.'?tab=raids';
    }

    /**
     * @return array<string, mixed>
     */
    private function card(GuildRaid $raid, User $viewer, bool $withSignups = true): array
    {
        $mine = $raid->signups->firstWhere('user_id', $viewer->id);
        $roles = [];
        foreach (array_keys(GuildRaid::ROLES) as $role) {
            $main = $raid->signups->where('role', $role)->where('slot', GuildRaidSignup::MAIN)->count();
            $roles[$role] = ['slots' => $raid->slots($role), 'taken' => $main, 'bench' => $raid->signups->where('role', $role)->where('slot', GuildRaidSignup::BENCH)->count()];
        }

        return [
            'id' => $raid->id,
            'title' => $raid->title,
            'note' => $raid->note,
            'starts_at' => $raid->starts_at->toIso8601String(),
            'status' => $raid->status,
            'dkp' => $raid->dkp,
            'roles' => $roles,
            'mine' => $mine === null ? null : ['role' => $mine->role, 'slot' => $mine->slot],
            'signups' => $withSignups ? array_values($raid->signups->sortBy('id')->map(fn (GuildRaidSignup $s) => [
                'user' => ['id' => $s->user_id, 'name' => $s->user->name, 'avatar_url' => $s->user->avatar_url],
                'role' => $s->role,
                'slot' => $s->slot,
                'note' => $s->note,
                'attended' => $s->attended,
            ])->all()) : [],
        ];
    }

    private function ledger(Clan $clan, int $userId, int $amount, string $reason, ?int $raidId, ?string $item, int $by): void
    {
        DB::table('guild_dkp')->insert([
            'clan_id' => $clan->id, 'user_id' => $userId, 'amount' => $amount, 'reason' => mb_substr($reason, 0, 120),
            'raid_id' => $raidId, 'item' => $item, 'created_by' => $by, 'created_at' => now(),
        ]);
    }

    private function notifyMembers(Clan $clan, GuildRaid $raid, string|callable $text, ?int $actorId): void
    {
        $ids = ClanMember::query()->where('clan_id', $clan->id)->where('status', ClanMember::STATUS_ACTIVE)->where('user_id', '!=', $actorId ?? 0)->pluck('user_id');
        UserTime::notify(User::query()->whereIn('id', $ids)->get(), fn (string $zone) => new GuildRaidNotice(is_string($text) ? $text : $text($zone), $clan->display_name, $this->url($clan), $actorId));
    }

    private function ensureManager(Clan $clan, User $user): void
    {
        abort_unless($this->available($clan), 404);
        abort_unless($this->canManage($clan, $user), 403, 'Рейди веде офіцер гільдії.');
    }

    private function ensureMember(Clan $clan, User $user): void
    {
        abort_unless($this->available($clan), 404);
        abort_if($this->clans->member($clan, $user) === null, 403, 'Рейди бачать учасники гільдії.');
    }

    private function expect(bool $ok, string $message): void
    {
        if (! $ok) {
            throw ValidationException::withMessages(['raid' => $message]);
        }
    }
}
