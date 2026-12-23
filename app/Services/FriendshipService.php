<?php

namespace App\Services;

use App\Models\FriendMark;
use App\Models\Friendship;
use App\Models\User;
use App\Models\UserBlock;
use App\Notifications\FriendRequestAccepted;
use App\Notifications\FriendRequestReceived;
use App\Support\TeenMode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class FriendshipService
{
    public const NONE = 'none';

    public const FRIENDS = 'friends';

    public const OUTGOING = 'outgoing';

    public const INCOMING = 'incoming';

    public const SELF = 'self';

    /** @var array<int, list<int>> */
    private array $friendIdsCache = [];

    public function status(?User $viewer, User $target): string
    {
        if (! $viewer) {
            return self::NONE;
        }

        if ($viewer->is($target)) {
            return self::SELF;
        }

        $friendship = $this->between($viewer, $target);

        return match (true) {
            $friendship === null => self::NONE,
            $friendship->status === Friendship::ACCEPTED => self::FRIENDS,
            $friendship->requester_id === $viewer->id => self::OUTGOING,
            default => self::INCOMING,
        };
    }

    /**
     * Чи відкрита сторінка людини цьому глядачеві: закритий профіль бачать друзі, сама людина й команда
     * сайту; кого заблоковано — не бачить. Це саме правило діє на всіх бічних сторінках (музика, топ, щоденник…).
     */
    public function opens(User $owner, ?User $viewer): bool
    {
        if ($viewer !== null && ($viewer->is($owner) || $viewer->isStaff())) {
            return true;
        }
        if ($viewer !== null && UserBlock::between($owner, $viewer)) {
            return false;
        }

        return ! $owner->is_private || $this->status($viewer, $owner) === self::FRIENDS;
    }

    public function between(User $a, User $b): ?Friendship
    {
        return Friendship::query()
            ->where(fn (Builder $q) => $q->where('requester_id', $a->id)->where('addressee_id', $b->id))
            ->orWhere(fn (Builder $q) => $q->where('requester_id', $b->id)->where('addressee_id', $a->id))
            ->first();
    }

    /**
     * Надіслати заявку або прийняти зустрічну.
     */
    public function request(User $from, User $to): string
    {
        abort_if($from->is($to), 422, 'Не можна додати себе в друзі.');
        // Батьківський контроль (№227): підлітку — лише від друзів його друзів.
        abort_unless(app(ParentalControl::class)->allowsFriendRequest($from, $to), 403, 'Цій людині можна надіслати заявку лише від друзів її друзів.');

        return DB::transaction(function () use ($from, $to) {
            $existing = $this->between($from, $to);

            if ($existing?->status === Friendship::ACCEPTED) {
                return self::FRIENDS;
            }

            if ($existing && $existing->addressee_id === $from->id) {
                return $this->accept($from, $to);
            }

            if ($existing) {
                return self::OUTGOING;
            }

            // Підлітку незнайомий дорослий пише заявку лише за спільного друга (зустрічну — приймаємо вище).
            abort_unless(TeenMode::allowsRequest($from, $to), 403, 'Ця людина приймає заявки лише від друзів друзів.');

            Friendship::query()->create([
                'requester_id' => $from->id,
                'addressee_id' => $to->id,
                'status' => Friendship::PENDING,
            ]);

            $to->notify(new FriendRequestReceived($from));

            return self::OUTGOING;
        });
    }

    public function accept(User $user, User $requester): string
    {
        $friendship = Friendship::query()
            ->where('requester_id', $requester->id)
            ->where('addressee_id', $user->id)
            ->where('status', Friendship::PENDING)
            ->firstOrFail();

        $friendship->update(['status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $this->forget($user, $requester);

        $requester->notify(new FriendRequestAccepted($user));

        return self::FRIENDS;
    }

    /**
     * Видалити з друзів, відхилити або скасувати заявку.
     * Колишній друг лишається підписником, як у класичних соцмережах: заявка повертається йому у вхідні.
     */
    public function remove(User $user, User $other): string
    {
        $friendship = $this->between($user, $other);

        if (! $friendship) {
            return self::NONE;
        }

        if ($friendship->status === Friendship::ACCEPTED) {
            FriendMark::query()
                ->where(fn (Builder $query) => $query->where('user_id', $user->id)->where('friend_id', $other->id))
                ->orWhere(fn (Builder $query) => $query->where('user_id', $other->id)->where('friend_id', $user->id))
                ->delete();
            $friendship->update([
                'requester_id' => $other->id,
                'addressee_id' => $user->id,
                'status' => Friendship::PENDING,
                'accepted_at' => null,
            ]);
            $this->forget($user, $other);

            return self::INCOMING;
        }

        $friendship->delete();

        return self::NONE;
    }

    /**
     * @return list<int>
     */
    public function friendIds(User $user): array
    {
        return $this->friendIdsCache[$user->id] ??= array_values(Friendship::query()
            ->where('status', Friendship::ACCEPTED)
            ->where(fn (Builder $q) => $q->where('requester_id', $user->id)->orWhere('addressee_id', $user->id))
            ->get(['requester_id', 'addressee_id'])
            ->map(fn (Friendship $f) => $f->requester_id === $user->id ? $f->addressee_id : $f->requester_id)
            ->all());
    }

    /**
     * @return Builder<User>
     */
    public function friendsQuery(User $user): Builder
    {
        return User::query()->whereIn('id', $this->friendIds($user));
    }

    /**
     * @return Builder<User>
     */
    public function incomingQuery(User $user): Builder
    {
        return User::query()->whereIn('id', Friendship::query()
            ->select('requester_id')
            ->where('addressee_id', $user->id)
            ->where('status', Friendship::PENDING));
    }

    /**
     * @return Builder<User>
     */
    public function outgoingQuery(User $user): Builder
    {
        return User::query()->whereIn('id', Friendship::query()
            ->select('addressee_id')
            ->where('requester_id', $user->id)
            ->where('status', Friendship::PENDING));
    }

    public function incomingCount(User $user): int
    {
        return Friendship::query()
            ->where('addressee_id', $user->id)
            ->where('status', Friendship::PENDING)
            ->count();
    }

    /**
     * Стосунки глядача з цілим списком людей двома запитами (а не двома на кожну людину).
     *
     * @param  iterable<User>  $people
     * @return array<int, array{relation: string, mutual: int}>
     */
    public function relations(User $viewer, iterable $people): array
    {
        $relation = $mutual = [];
        foreach ($people as $person) {
            $relation[$person->id] = $person->id === $viewer->id ? self::SELF : self::NONE;
            $mutual[$person->id] = 0;
        }
        $ids = array_keys($relation);
        $rows = Friendship::query()
            ->where(fn (Builder $q) => $q->where('requester_id', $viewer->id)->whereIn('addressee_id', $ids))
            ->orWhere(fn (Builder $q) => $q->where('addressee_id', $viewer->id)->whereIn('requester_id', $ids))
            ->get(['requester_id', 'addressee_id', 'status']);
        foreach ($rows as $row) {
            $mine = $row->requester_id === $viewer->id;
            $relation[$mine ? $row->addressee_id : $row->requester_id] = $row->status === Friendship::ACCEPTED ? self::FRIENDS : ($mine ? self::OUTGOING : self::INCOMING);
        }

        $friends = $this->friendIds($viewer);
        foreach ($friends === [] ? [] : ['requester_id' => 'addressee_id', 'addressee_id' => 'requester_id'] as $person => $other) {
            $counts = Friendship::query()->where('status', Friendship::ACCEPTED)
                ->whereIn($person, $ids)->whereIn($other, $friends)
                ->selectRaw("{$person} as person, count(*) as n")->groupBy($person)->pluck('n', 'person');
            foreach ($counts as $id => $n) {
                $mutual[$id] = ($mutual[$id] ?? 0) + (int) $n;
            }
        }

        $out = [];
        foreach ($relation as $id => $status) {
            $out[$id] = ['relation' => $status, 'mutual' => $mutual[$id] ?? 0];
        }

        return $out;
    }

    public function mutualCount(User $a, User $b): int
    {
        return count(array_intersect($this->friendIds($a), $this->friendIds($b)));
    }

    /**
     * Можливі знайомі: друзі друзів, відсортовані за кількістю спільних; добираємо новачками.
     *
     * @return list<array{user: User, mutual: int}>
     */
    public function suggestions(User $user, int $limit = 6): array
    {
        $friendIds = $this->friendIds($user);
        $excluded = array_merge(
            [$user->id],
            $friendIds,
            Friendship::query()->where('requester_id', $user->id)->pluck('addressee_id')->all(),
            Friendship::query()->where('addressee_id', $user->id)->pluck('requester_id')->all(),
        );

        $scores = [];
        if ($friendIds !== []) {
            Friendship::query()
                ->where('status', Friendship::ACCEPTED)
                ->where(fn (Builder $q) => $q->whereIn('requester_id', $friendIds)->orWhereIn('addressee_id', $friendIds))
                ->get(['requester_id', 'addressee_id'])
                ->each(function (Friendship $f) use (&$scores, $friendIds) {
                    foreach ([$f->requester_id, $f->addressee_id] as $id) {
                        if (! in_array($id, $friendIds, true)) {
                            $scores[$id] = ($scores[$id] ?? 0) + 1;
                        }
                    }
                });
        }

        $scores = array_diff_key($scores, array_flip($excluded));
        arsort($scores);
        $ids = array_slice(array_keys($scores), 0, $limit);

        $users = TeenMode::hideFrom(User::query(), $user)->whereIn('id', $ids)->whereNull('banned_at')->whereNull('frozen_at')->get()->keyBy('id');
        $result = [];
        foreach ($ids as $id) {
            if ($users->has($id)) {
                $result[] = ['user' => $users[$id], 'mutual' => $scores[$id]];
            }
        }

        if (count($result) < $limit) {
            TeenMode::hideFrom(User::query(), $user)
                ->whereNotIn('id', array_merge($excluded, $ids))
                ->whereNull('banned_at')->whereNull('frozen_at')
                ->latest()
                ->limit($limit - count($result))
                ->get()
                ->each(function (User $candidate) use (&$result) {
                    $result[] = ['user' => $candidate, 'mutual' => 0];
                });
        }

        return $result;
    }

    private function forget(User ...$users): void
    {
        foreach ($users as $user) {
            unset($this->friendIdsCache[$user->id]);
        }
    }
}
