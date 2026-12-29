<?php

namespace App\Services;

use App\Models\User;
use App\Services\Party\Reputation;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/**
 * Хто поставив реакцію: друзі вгорі, далі — новіші. Список віддаємо лише на запит, не разом із повідомленням чи записом.
 * Заблокованих (з обох боків) немає ні в людях, ні в числах.
 */
class Reactors
{
    public const PER_PAGE = 50;

    public function __construct(private readonly FriendshipService $friendships) {}

    /**
     * @template T of Model
     *
     * @param  Builder<T>  $query  реакції одного повідомлення чи запису
     * @param  string  $column  стовпець з емоцією
     * @return array{groups: list<array{key: string, count: int}>, people: list<array<string, mixed>>, next: int|null}
     */
    public function list(Builder $query, string $column, User $viewer, ?string $only, int $page): array
    {
        $query->whereNotIn('user_id', Reputation::blockedIds($viewer))
            ->whereIn('user_id', User::query()->whereNull('banned_at')->select('id'));
        $groups = (clone $query)->toBase()->select($column, DB::raw('COUNT(*) as total'))->groupBy($column)->orderByDesc('total')->orderBy($column)->get();
        $friends = $this->friendships->friendIds($viewer);
        $rows = $query->when($only !== null, fn (Builder $q) => $q->where($column, $only))
            ->orderByDesc(User::query()->selectRaw('1')->whereColumn('users.id', $query->qualifyColumn('user_id'))->whereIn('users.id', [$viewer->id, ...$friends]))
            ->orderByDesc('created_at')->orderByDesc('user_id')
            ->offset(($page - 1) * self::PER_PAGE)->limit(self::PER_PAGE + 1)->toBase()->get(['user_id', $column]);
        $users = User::query()->whereIn('id', $rows->pluck('user_id'))->get()->keyBy('id');

        return [
            'groups' => array_values($groups->map(fn (object $g) => ['key' => (string) $g->{$column}, 'count' => (int) $g->total])->all()),
            'people' => array_values($rows->take(self::PER_PAGE)->filter(fn (object $r) => $users->has($r->user_id))->map(fn (object $r) => [
                'id' => (int) $r->user_id,
                'username' => $users[$r->user_id]->username,
                'name' => $users[$r->user_id]->name,
                'avatar_url' => $users[$r->user_id]->avatar_url,
                'reaction' => (string) $r->{$column},
                'friend' => in_array((int) $r->user_id, $friends, true),
            ])->all()),
            'next' => $rows->count() > self::PER_PAGE ? $page + 1 : null,
        ];
    }
}
