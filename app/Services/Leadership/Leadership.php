<?php

namespace App\Services\Leadership;

use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\LeadershipRequest;
use App\Models\User;
use App\Notifications\LeadershipNotice;
use App\Services\Auth\SecurityCheck;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Безпечна зміна лідера. Лідер пропонує — людина погоджується. Лідера немає місяць — найстарший із
 * активних просить заміну, лідер отримує лист і має тиждень, щоб просто зайти й лишитися.
 */
class Leadership
{
    /** Скільки днів чинна пропозиція. */
    public const OFFER_DAYS = 7;

    /** Після скількох днів без входу лідера можна просити заміну. */
    public const AWAY_DAYS = 30;

    /** Скільки днів має лідер, щоб заперечити. */
    public const CLAIM_DAYS = 7;

    /** Просити може той, хто в складі не менше двох тижнів. */
    public const MIN_MEMBER_DAYS = 14;

    /** «Активний» старший — заходив за останні два тижні. */
    public const ACTIVE_DAYS = 14;

    public function __construct(private readonly Groups $groups) {}

    public function offer(Family|Clan|Community $group, User $leader, User $target): LeadershipRequest
    {
        abort_unless($group->owner_id === $leader->id, 403, 'Передати лідерство може лише лідер.');
        $this->guard($group);
        if ($target->id === $leader->id || ! $this->groups->isMember($group, $target)) {
            throw ValidationException::withMessages(['member_id' => 'Лідерство можна передати лише активному учаснику.']);
        }
        if (SecurityCheck::leaderNeeds2fa($leader)) {
            throw ValidationException::withMessages(['two_factor' => 'Увімкніть двофакторний захист або ключ доступу в налаштуваннях безпеки — без нього лідерство не передати.']);
        }

        $offer = DB::transaction(function () use ($group, $leader, $target) {
            $this->pending($group)->update(['status' => LeadershipRequest::CANCELLED, 'decided_at' => now()]);

            return LeadershipRequest::query()->create([
                'kind' => Groups::kind($group), 'subject_id' => $group->id, 'type' => LeadershipRequest::OFFER,
                'leader_id' => $leader->id, 'user_id' => $target->id, 'status' => LeadershipRequest::PENDING, 'due_at' => now()->addDays(self::OFFER_DAYS),
            ]);
        });
        $this->tell($group, $target, $leader, 'пропонує вам стати лідером «'.Groups::name($group).'». Відповісти можна протягом '.self::OFFER_DAYS.' днів');

        return $offer;
    }

    /** Людина просить замінити лідера, який давно не заходив. */
    public function claim(Family|Clan|Community $group, User $user): LeadershipRequest
    {
        $this->guard($group);
        $why = $this->claimProblem($group, $user);
        if ($why !== null) {
            throw ValidationException::withMessages(['leadership' => $why]);
        }
        $claim = LeadershipRequest::query()->create([
            'kind' => Groups::kind($group), 'subject_id' => $group->id, 'type' => LeadershipRequest::CLAIM,
            'leader_id' => $group->owner_id, 'user_id' => $user->id, 'status' => LeadershipRequest::PENDING, 'due_at' => now()->addDays(self::CLAIM_DAYS),
        ]);
        $name = Groups::name($group);
        $date = $claim->due_at->timezone('Europe/Kyiv')->format('d.m.Y');
        $leader = User::query()->find($group->owner_id);
        if ($leader instanceof User) {
            $this->tell($group, $leader, $user, "просить замінити вас як лідера «{$name}», бо вас давно не було. Зайдіть до {$date} — і лідерство лишиться за вами", mail: true);
        }
        foreach ($this->groups->people($group)->filter(fn (array $p) => ! in_array($p['user']->id, [$user->id, $group->owner_id], true))->take(20) as $person) {
            $this->tell($group, $person['user'], $user, "просить лідерство в «{$name}»: лідер давно не заходив. Рішення — {$date}");
        }

        return $claim;
    }

    public function decide(LeadershipRequest $row, User $user, string $action): void
    {
        abort_unless($row->status === LeadershipRequest::PENDING, 409, 'Цей запит уже закрито.');
        $group = $this->groups->find($row->kind, $row->subject_id);
        abort_if($group === null, 404);
        $isLeader = $group->owner_id === $user->id;

        if ($action === 'accept') {
            abort_unless($row->type === LeadershipRequest::OFFER && $row->user_id === $user->id, 403);
            $this->guard($group);
            abort_unless($row->due_at->isFuture() && $row->leader_id === $group->owner_id && $this->groups->isMember($group, $user), 409, 'Пропозиція вже не діє.');
            $this->close($row, LeadershipRequest::ACCEPTED);
            $leader = User::query()->find($row->leader_id);
            $this->groups->appoint($group, $user, $leader);
            if ($leader instanceof User) {
                $this->tell($group, $leader, $user, 'тепер лідер «'.Groups::name($group).'» — пропозицію прийнято');
            }

            return;
        }
        if ($action === 'decline') {
            abort_unless($row->type === LeadershipRequest::OFFER && $row->user_id === $user->id, 403);
            $this->close($row, LeadershipRequest::DECLINED);
            $leader = User::query()->find($row->leader_id);
            if ($leader instanceof User) {
                $this->tell($group, $leader, $user, 'не погоджується стати лідером «'.Groups::name($group).'»');
            }

            return;
        }
        // Скасувати може лідер (пропозицію чи прохання про заміну) і той, хто просив заміну.
        abort_unless($isLeader || ($row->type === LeadershipRequest::CLAIM && $row->user_id === $user->id), 403);
        $this->close($row, LeadershipRequest::CANCELLED);
        if ($row->user_id !== $user->id) {
            $this->tell($group, $row->user, $user, $row->type === LeadershipRequest::CLAIM ? 'повертається й лишається лідером «'.Groups::name($group).'»' : 'скасовує пропозицію лідерства в «'.Groups::name($group).'»');
        }
    }

    /**
     * Строки: прострочені пропозиції згасають; прохання про заміну скасовується, щойно лідер зайшов, або виконується.
     */
    public function tick(): int
    {
        $done = 0;
        foreach (LeadershipRequest::query()->with('user')->where('status', LeadershipRequest::PENDING)->orderBy('id')->limit(500)->get() as $row) {
            try {
                $done += $this->step($row) ? 1 : 0;
            } catch (Throwable $e) {
                report($e);
            }
        }

        return $done;
    }

    private function step(LeadershipRequest $row): bool
    {
        $group = $this->groups->find($row->kind, $row->subject_id);
        if ($group === null || $group->owner_id !== $row->leader_id) {
            return $this->close($row, LeadershipRequest::CANCELLED);
        }
        if ($row->type === LeadershipRequest::OFFER) {
            return $row->due_at->isPast() && $this->close($row, LeadershipRequest::EXPIRED);
        }
        $leader = User::query()->find($row->leader_id);
        if ($leader?->last_seen_at !== null && $leader->last_seen_at->gt($row->created_at)) {
            $this->close($row, LeadershipRequest::CANCELLED);
            $this->tell($group, $row->user, $leader, 'повертається й лишається лідером «'.Groups::name($group).'»');

            return true;
        }
        if ($row->due_at->isFuture()) {
            return false;
        }
        if ($this->suspended($group) || ! $this->groups->isMember($group, $row->user)) {
            return $this->close($row, LeadershipRequest::CANCELLED);
        }
        $this->close($row, LeadershipRequest::ACCEPTED);
        $this->groups->appoint($group, $row->user, null);
        $this->tell($group, $row->user, null, 'Ви тепер лідер «'.Groups::name($group).'»: попередній лідер не відгукнувся');
        if ($leader instanceof User) {
            $this->tell($group, $leader, $row->user, 'тепер лідер «'.Groups::name($group).'», бо вас давно не було');
        }
        Log::info('leadership: replaced', ['kind' => $row->kind, 'id' => $row->subject_id, 'from' => $row->leader_id, 'to' => $row->user_id]);

        return true;
    }

    /**
     * Стан для картки на сторінці. Не учасникові — нічого.
     *
     * @return array<string, mixed>|null
     */
    public function state(Family|Clan|Community $group, ?User $viewer): ?array
    {
        if ($viewer === null || ! $this->groups->isMember($group, $viewer)) {
            return null;
        }
        $row = $this->pending($group)->with('user')->latest('id')->first();
        $isLeader = $group->owner_id === $viewer->id;
        // Пропозицію бачать лише двоє; прохання про заміну — усі, щоб нічого не відбулося потай.
        if ($row !== null && $row->type === LeadershipRequest::OFFER && ! $isLeader && $row->user_id !== $viewer->id) {
            $row = null;
        }
        $canClaim = $row === null && ! $isLeader && ! $this->suspended($group) && $this->claimProblem($group, $viewer) === null;
        $manages = $this->groups->canManage($group, $viewer);
        if ($row === null && ! $canClaim && ! $manages) {
            return null;
        }

        return [
            'kind' => Groups::kind($group),
            'id' => $group->id,
            'request' => $row === null ? null : [
                'id' => $row->id, 'type' => $row->type, 'user' => $row->user->toCard(), 'due_at' => $row->due_at->toIso8601String(),
                'mine' => $row->user_id === $viewer->id,
            ],
            'is_leader' => $isLeader,
            'can_claim' => $canClaim,
            // Керівництву — посилання на спільну панель.
            'panel' => $manages,
        ];
    }

    /** Хто стане лідером, якщо акаунт лідера видаляють: спершу кому вже пропонували, далі старші з тих, хто заходить. */
    public function successor(Family|Clan|Community $group, int $leaderId): ?User
    {
        $people = $this->groups->people($group)->filter(fn (array $p) => $p['user']->id !== $leaderId && $p['user']->delete_at === null)->values();
        $offered = $this->pending($group)->where('type', LeadershipRequest::OFFER)->value('user_id');
        $pick = $people->first(fn (array $p) => $p['user']->id === $offered)
            ?? $people->first(fn (array $p) => $p['user']->last_seen_at !== null && $p['user']->last_seen_at->gt(now()->subDays(self::AWAY_DAYS)))
            ?? $people->first();

        return $pick['user'] ?? null;
    }

    /** Акаунт лідера видалено назавжди — лідерство переходить одразу. */
    public function inherit(Family|Clan|Community $group, User $next): void
    {
        $this->pending($group)->update(['status' => LeadershipRequest::CANCELLED, 'decided_at' => now()]);
        $this->groups->appoint($group, $next, null);
        $this->tell($group, $next, null, 'Ви тепер лідер «'.Groups::name($group).'»: попередній лідер видалив акаунт');
    }

    private function claimProblem(Family|Clan|Community $group, User $user): ?string
    {
        $leader = $group->owner_id === null ? null : User::query()->find($group->owner_id);
        if ($leader?->id === $user->id) {
            return 'Ви вже лідер.';
        }
        $seen = $leader === null ? null : ($leader->last_seen_at ?? $leader->frozen_at ?? $leader->created_at);
        if ($leader !== null && $leader->delete_at === null && $seen !== null && $seen->gt(now()->subDays(self::AWAY_DAYS))) {
            return 'Просити заміну можна, коли лідер не заходив '.self::AWAY_DAYS.' днів.';
        }
        if ($leader !== null && app(Absences::class)->isAway($group, $leader->id)) {
            return 'Лідер у відпустці й попередив про це.';
        }
        if ($this->pending($group)->where('type', LeadershipRequest::CLAIM)->exists()) {
            return 'Заміну вже хтось просить.';
        }
        $people = $this->groups->people($group);
        $me = $people->first(fn (array $p) => $p['user']->id === $user->id);
        if ($me === null || $me['joined_at']->gt(now()->subDays(self::MIN_MEMBER_DAYS))) {
            return 'Просити заміну може той, хто в складі не менше двох тижнів.';
        }
        $older = $people->first(fn (array $p) => $p['user']->id !== $leader?->id && $p['standing'] > $me['standing']
            && $p['user']->last_seen_at !== null && $p['user']->last_seen_at->gt(now()->subDays(self::ACTIVE_DAYS)));

        return $older === null ? null : 'Заміну просить найстарший із тих, хто заходить: зараз це '.$older['user']->name.'.';
    }

    private function guard(Family|Clan|Community $group): void
    {
        abort_unless($this->groups->on(Groups::kind($group)), 404);
        abort_if($this->suspended($group), 403, 'Сім’ю призупинено платформою — зміни недоступні.');
    }

    private function suspended(Family|Clan|Community $group): bool
    {
        return $group instanceof Family && $group->isSuspended();
    }

    /** @return Builder<LeadershipRequest> */
    private function pending(Family|Clan|Community $group): Builder
    {
        return LeadershipRequest::query()->where('kind', Groups::kind($group))->where('subject_id', $group->id)->where('status', LeadershipRequest::PENDING);
    }

    /** Закрити один раз: два одночасні рішення не спрацюють двічі. */
    private function close(LeadershipRequest $row, string $status): bool
    {
        $changed = LeadershipRequest::query()->whereKey($row->id)->where('status', LeadershipRequest::PENDING)->update(['status' => $status, 'decided_at' => now()]);
        abort_if($changed === 0, 409, 'Цей запит уже закрито.');
        $row->status = $status;

        return true;
    }

    private function tell(Family|Clan|Community $group, User $to, ?User $actor, string $text, bool $mail = false): void
    {
        rescue(fn () => $to->notify(new LeadershipNotice(Groups::kind($group), $group->id, $actor, $text, Groups::url($group), $mail)));
    }
}
