<?php

namespace App\Services\Clans;

use App\Models\Clan;
use App\Models\ClanMatch;
use App\Models\ClanMember;
use App\Models\User;
use App\Notifications\ClanScrimNotice;
use App\Support\UserTime;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Скріми — тренувальні матчі між кланами поза лігою.
 *
 * Один клан пропонує час, другий погоджується, відмовляє або пропонує свій. Після гри будь-яка
 * сторона вносить рахунок, а інша підтверджує (через дві доби без відповіді — зараховується сам).
 * На рейтинг ліги скріми не впливають. Ведуть лідер і ті, кому дозволено створювати заходи.
 */
class ClanScrims
{
    /** Скільки незавершених скрімів клан може вести водночас. */
    public const MAX_OPEN = 10;

    /** Через скільки годин неоскаржений рахунок зараховується. */
    public const CONFIRM_HOURS = 48;

    private const TZ = 'Europe/Kyiv';

    public function __construct(private readonly ClanService $clans) {}

    public function canManage(Clan $clan, ?User $user): bool
    {
        return $this->clans->can($this->clans->member($clan, $user), $clan, 'events.manage');
    }

    public function propose(Clan $clan, User $user, string $tag, CarbonInterface $at, ?string $note): ClanMatch
    {
        $this->ensureManager($clan, $user);
        $this->ensureFuture($at);
        $other = Clan::query()->where('tag', mb_strtoupper(trim($tag)))->first();
        if (! $other instanceof Clan) {
            throw ValidationException::withMessages(['tag' => 'Клану з таким тегом немає.']);
        }
        if ($other->id === $clan->id) {
            throw ValidationException::withMessages(['tag' => 'Скрім — проти іншого клану.']);
        }
        $open = ClanMatch::query()->whereIn('status', ClanMatch::OPEN)
            ->where(fn ($q) => $q->where('clan_id', $clan->id)->orWhere('opponent_id', $clan->id));
        if ((clone $open)->where('proposed_by_clan_id', $clan->id)->count() >= self::MAX_OPEN) {
            throw ValidationException::withMessages(['tag' => 'Забагато незавершених скрімів — спершу закрийте старі.']);
        }
        if ((clone $open)->where('status', ClanMatch::PENDING)->where(fn ($q) => $q->where('clan_id', $other->id)->orWhere('opponent_id', $other->id))->exists()) {
            throw ValidationException::withMessages(['tag' => 'З цим кланом уже є скрім без відповіді.']);
        }

        $match = ClanMatch::query()->create([
            'clan_id' => $clan->id, 'opponent_id' => $other->id, 'starts_at' => $at, 'note' => $note,
            'status' => ClanMatch::PENDING, 'proposed_by_clan_id' => $clan->id, 'created_by' => $user->id,
        ]);
        $this->clans->log($clan, $user, 'scrim', "Скрім запропоновано: {$other->display_name}, {$this->when($at)}");
        $this->notifyManagers($other, $match, fn (string $zone) => "{$clan->display_name} пропонує скрім: {$this->when($at, $zone)}", $user->id);

        return $match;
    }

    public function accept(Clan $clan, ClanMatch $match, User $user): void
    {
        $this->ensureTurn($clan, $match, $user);
        if ($match->starts_at->isPast()) {
            throw ValidationException::withMessages(['match' => 'Час уже минув — запропонуйте новий.']);
        }
        $this->move($match, ClanMatch::PENDING, ['status' => ClanMatch::ACCEPTED]);
        $other = $match->other($clan);
        $this->clans->log($clan, $user, 'scrim', "Скрім прийнято: {$other->display_name}");
        $this->notifyManagers($other, $match, fn (string $zone) => "{$clan->display_name} погодився на скрім: {$this->when($match->starts_at, $zone)}", $user->id);
        foreach ([$clan, $other] as $side) {
            $this->clans->announce($side, "⚔️ Скрім: {$match->clan->tag} vs {$match->opponent->tag} — {$this->when($match->starts_at)}");
        }
    }

    public function decline(Clan $clan, ClanMatch $match, User $user): void
    {
        $this->ensureTurn($clan, $match, $user);
        $this->move($match, ClanMatch::PENDING, ['status' => ClanMatch::DECLINED]);
        $other = $match->other($clan);
        $this->clans->log($clan, $user, 'scrim', "Скрім відхилено: {$other->display_name}");
        $this->notifyManagers($other, $match, "{$clan->display_name} відмовився від скріму", $user->id);
    }

    /** Інший час: тепер відповідає друга сторона. Прийнятий скрім теж можна перенести. */
    public function reschedule(Clan $clan, ClanMatch $match, User $user, CarbonInterface $at): void
    {
        $this->ensureSide($clan, $match, $user);
        $this->ensureFuture($at);
        if (! in_array($match->status, [ClanMatch::PENDING, ClanMatch::ACCEPTED], true)) {
            throw ValidationException::withMessages(['match' => 'Цей скрім уже не перенести.']);
        }
        $this->move($match, $match->status, ['status' => ClanMatch::PENDING, 'starts_at' => $at, 'proposed_by_clan_id' => $clan->id, 'reminded_at' => null]);
        $other = $match->other($clan);
        $this->clans->log($clan, $user, 'scrim', "Скрім із {$other->display_name}: новий час {$this->when($at)}");
        $this->notifyManagers($other, $match, fn (string $zone) => "{$clan->display_name} пропонує інший час скріму: {$this->when($at, $zone)}", $user->id);
    }

    public function cancel(Clan $clan, ClanMatch $match, User $user): void
    {
        $this->ensureSide($clan, $match, $user);
        if (! in_array($match->status, [ClanMatch::PENDING, ClanMatch::ACCEPTED], true)) {
            throw ValidationException::withMessages(['match' => 'Цей скрім уже не скасувати.']);
        }
        $this->move($match, $match->status, ['status' => ClanMatch::CANCELLED]);
        $other = $match->other($clan);
        $this->clans->log($clan, $user, 'scrim', "Скрім скасовано: {$other->display_name}");
        $this->notifyManagers($other, $match, "{$clan->display_name} скасував скрім", $user->id);
    }

    public function report(Clan $clan, ClanMatch $match, User $user, int $home, int $away): void
    {
        $this->ensureSide($clan, $match, $user);
        if ($match->starts_at->isFuture()) {
            throw ValidationException::withMessages(['score_home' => 'Рахунок вносять після початку гри.']);
        }
        $this->move($match, ClanMatch::ACCEPTED, ['status' => ClanMatch::REPORTED, 'score_home' => $home, 'score_away' => $away, 'reported_by_clan_id' => $clan->id, 'reported_at' => now()]);
        $other = $match->other($clan);
        $this->clans->log($clan, $user, 'scrim', "Рахунок скріму: {$this->score($match)}");
        $this->notifyManagers($other, $match, "{$clan->display_name} вніс рахунок скріму: {$this->score($match)}. Підтвердіть його", $user->id);
    }

    public function confirm(Clan $clan, ClanMatch $match, User $user): void
    {
        $this->ensureReview($clan, $match, $user);
        $this->finish($match);
        $this->clans->log($clan, $user, 'scrim', "Рахунок скріму підтверджено: {$this->score($match)}");
    }

    /** Рахунок не той: знімається, і сторони вносять його знову. */
    public function dispute(Clan $clan, ClanMatch $match, User $user): void
    {
        $this->ensureReview($clan, $match, $user);
        $score = $this->score($match);
        $this->move($match, ClanMatch::REPORTED, ['status' => ClanMatch::ACCEPTED, 'score_home' => null, 'score_away' => null, 'reported_by_clan_id' => null, 'reported_at' => null]);
        $this->clans->log($clan, $user, 'scrim', "Рахунок скріму не підтверджено: {$score}");
        $this->notifyManagers($match->other($clan), $match, "{$clan->display_name} не погодився з рахунком {$score} — узгодьте й внесіть знову", $user->id);
    }

    /**
     * Скріми клану для сторінки: спершу відкриті, потім зіграні. Пропозиції без згоди бачать лише керівники.
     *
     * @return array{items: list<array<string, mixed>>, record: array{wins: int, draws: int, losses: int}, can_manage: bool}
     */
    public function board(Clan $clan, ?User $viewer): array
    {
        $manage = $this->canManage($clan, $viewer);
        $base = ClanMatch::query()->with(['clan', 'opponent'])
            ->where(fn ($q) => $q->where('clan_id', $clan->id)->orWhere('opponent_id', $clan->id));
        $open = (clone $base)->whereIn('status', $manage ? ClanMatch::OPEN : [ClanMatch::ACCEPTED, ClanMatch::REPORTED])
            ->where('starts_at', '>=', now()->subDays(14))->orderBy('starts_at')->limit(12)->get();
        $done = (clone $base)->where('status', ClanMatch::FINISHED)->orderByDesc('starts_at')->limit(8)->get();

        $record = ['wins' => 0, 'draws' => 0, 'losses' => 0];
        ClanMatch::query()->where('status', ClanMatch::FINISHED)
            ->where(fn ($q) => $q->where('clan_id', $clan->id)->orWhere('opponent_id', $clan->id))
            ->get(['clan_id', 'score_home', 'score_away'])
            ->each(function (ClanMatch $m) use (&$record, $clan) {
                $diff = ((int) $m->score_home - (int) $m->score_away) * ($m->clan_id === $clan->id ? 1 : -1);
                $record[$diff > 0 ? 'wins' : ($diff < 0 ? 'losses' : 'draws')]++;
            });

        return [
            'items' => array_values($open->concat($done)->map(fn (ClanMatch $m) => $this->present($m, $clan, $manage))->all()),
            'record' => $record,
            'can_manage' => $manage,
        ];
    }

    /**
     * «Зараз» у лобі: скріми моїх кланів на найближчу добу й ті, що чекають на мою відповідь.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        $clanIds = array_values(array_map('intval', ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('clan_id')->all()));
        if ($clanIds === []) {
            return [];
        }

        return array_values(ClanMatch::query()->with(['clan', 'opponent'])->whereIn('status', ClanMatch::OPEN)
            ->where(fn ($q) => $q->whereIn('clan_id', $clanIds)->orWhereIn('opponent_id', $clanIds))
            ->where('starts_at', '>=', now()->subDays(3))
            ->orderBy('starts_at')->limit(12)->get()
            ->map(function (ClanMatch $m) use ($clanIds, $user) {
                $mine = in_array($m->clan_id, $clanIds, true) ? $m->clan : $m->opponent;

                return [...$this->present($m, $mine, $this->canManage($mine, $user)), 'href' => $this->url($mine)];
            })
            ->filter(fn (array $row) => $row['my_turn'] || ($row['status'] === ClanMatch::ACCEPTED && $row['soon']))
            ->take(3)->all());
    }

    /** Планувальник: нагадати за годину, зарахувати неоскаржений рахунок, закрити пропозиції, чий час минув. */
    public function tick(): int
    {
        $done = 0;
        ClanMatch::query()->with(['clan', 'opponent'])->where('status', ClanMatch::ACCEPTED)->whereNull('reminded_at')
            ->whereBetween('starts_at', [now(), now()->addHour()])->limit(200)->get()
            ->each(function (ClanMatch $m) use (&$done) {
                if (ClanMatch::query()->whereKey($m->id)->whereNull('reminded_at')->update(['reminded_at' => now()]) === 0) {
                    return;
                }
                foreach ([$m->clan, $m->opponent] as $side) {
                    $users = User::query()->whereIn('id', $side->activeMembers()->pluck('user_id'))->get();
                    UserTime::notify($users, function (string $zone) use ($m, $side) {
                        $time = $m->starts_at->setTimezone($zone)->format('H:i');

                        return new ClanScrimNotice("Скрім скоро: {$m->clan->tag} vs {$m->opponent->tag} о {$time}", $m->note ?? '', $this->url($side));
                    });
                }
                $done++;
            });
        ClanMatch::query()->with(['clan', 'opponent'])->where('status', ClanMatch::REPORTED)
            ->where('reported_at', '<=', now()->subHours(self::CONFIRM_HOURS))->limit(200)->get()
            ->each(function (ClanMatch $m) use (&$done) {
                try {
                    $this->finish($m);
                    $done++;
                } catch (ValidationException) {
                    // Рахунок саме підтвердили чи оскаржили вручну — нічого не робимо.
                }
            });
        $done += ClanMatch::query()->where('status', ClanMatch::PENDING)->where('starts_at', '<', now()->subHour())->update(['status' => ClanMatch::CANCELLED]);

        return $done;
    }

    /**
     * @return array<string, mixed>
     */
    private function present(ClanMatch $m, Clan $mine, bool $manage): array
    {
        $side = fn (Clan $c): array => ['id' => $c->id, 'tag' => $c->tag, 'name' => $c->name, 'slug' => $c->slug, 'logo_url' => $c->logo_url];
        $turn = ($m->status === ClanMatch::PENDING && $m->proposed_by_clan_id !== $mine->id)
            || ($m->status === ClanMatch::REPORTED && $m->reported_by_clan_id !== $mine->id);

        return [
            'id' => $m->id,
            'status' => $m->status,
            'home' => $side($m->clan),
            'away' => $side($m->opponent),
            'my_clan_id' => $mine->id,
            'starts_at' => $m->starts_at->toIso8601String(),
            'started' => $m->starts_at->isPast(),
            'soon' => $m->starts_at->between(now()->subHours(3), now()->addDay()),
            'note' => $m->note,
            'score' => $m->score_home !== null && $m->score_away !== null ? [$m->score_home, $m->score_away] : null,
            'my_turn' => $manage && $turn,
            'can_manage' => $manage,
        ];
    }

    private function finish(ClanMatch $match): void
    {
        $this->move($match, ClanMatch::REPORTED, ['status' => ClanMatch::FINISHED]);
        foreach ([$match->clan, $match->opponent] as $side) {
            $this->clans->announce($side, "🏁 Скрім завершено: {$this->score($match)}");
        }
    }

    /**
     * Перехід стану: якщо хтось встиг раніше, дія не виконується двічі.
     *
     * @param  array<string, mixed>  $fill
     */
    private function move(ClanMatch $match, string $from, array $fill): void
    {
        DB::transaction(function () use ($match, $from, $fill) {
            $fresh = ClanMatch::query()->whereKey($match->id)->lockForUpdate()->first();
            if ($fresh === null || $fresh->status !== $from) {
                throw ValidationException::withMessages(['match' => 'Стан скріму вже змінився — оновіть сторінку.']);
            }
            $match->update($fill);
        });
    }

    private function ensureManager(Clan $clan, User $user): void
    {
        abort_unless($this->canManage($clan, $user), 403, 'Скріми ведуть лідер і ті, хто створює заходи клану.');
    }

    private function ensureSide(Clan $clan, ClanMatch $match, User $user): void
    {
        abort_unless($match->involves($clan), 404);
        $this->ensureManager($clan, $user);
        $match->loadMissing(['clan', 'opponent']);
    }

    private function ensureTurn(Clan $clan, ClanMatch $match, User $user): void
    {
        $this->ensureSide($clan, $match, $user);
        abort_if($match->proposed_by_clan_id === $clan->id, 403, 'Відповідає інший клан.');
    }

    private function ensureReview(Clan $clan, ClanMatch $match, User $user): void
    {
        $this->ensureSide($clan, $match, $user);
        abort_if($match->reported_by_clan_id === $clan->id, 403, 'Рахунок підтверджує інший клан.');
    }

    private function ensureFuture(CarbonInterface $at): void
    {
        if ($at->isPast() || $at->greaterThan(now()->addMonths(3))) {
            throw ValidationException::withMessages(['starts_at' => 'Оберіть час у найближчі три місяці.']);
        }
    }

    private function notifyManagers(Clan $clan, ClanMatch $match, string|callable $text, int $actorId): void
    {
        $users = $clan->activeMembers()->with('user')->where('user_id', '!=', $actorId)->get()
            ->filter(fn (ClanMember $m) => $this->clans->can($m, $clan, 'events.manage'))
            ->map(fn (ClanMember $m) => $m->user)->filter();
        UserTime::notify($users, fn (string $zone) => new ClanScrimNotice(is_string($text) ? $text : $text($zone), $match->note ?? '', $this->url($clan), $actorId));
    }

    private function score(ClanMatch $match): string
    {
        return "{$match->clan->tag} {$match->score_home}:{$match->score_away} {$match->opponent->tag}";
    }

    private function when(CarbonInterface $at, string $zone = self::TZ): string
    {
        return $at->copy()->setTimezone($zone)->format('d.m H:i');
    }

    private function url(Clan $clan): string
    {
        return "/clans/{$clan->slug}?tab=scrims";
    }
}
