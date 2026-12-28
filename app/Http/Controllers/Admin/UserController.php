<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\UsernameChange;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class UserController extends Controller
{
    public function index(Request $request): Response
    {
        $filters = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'role' => ['nullable', Rule::in(User::ROLES)],
            'status' => ['nullable', Rule::in(['active', 'banned', 'online', 'verified'])],
            'sort' => ['nullable', Rule::in(['newest', 'oldest', 'last_seen', 'name'])],
        ]);

        $users = User::query()
            ->withCount('posts')
            ->when($filters['q'] ?? null, fn (Builder $q, string $term) => $q->where(fn (Builder $w) => $w
                ->where('name', 'like', "%{$term}%")
                ->orWhere('username', 'like', "%{$term}%")
                ->orWhere('email', 'like', "%{$term}%")
                // Шукаємо й за старими ніками (історія змін).
                ->orWhereIn('id', UsernameChange::query()->where('old_username', 'like', '%'.mb_strtolower($term).'%')->select('user_id'))
                ->orWhere('id', ctype_digit($term) ? (int) $term : 0)))
            ->when($filters['role'] ?? null, fn (Builder $q, string $role) => $q->where('role', $role))
            ->when(($filters['status'] ?? null) === 'banned', fn (Builder $q) => $q->whereNotNull('banned_at'))
            ->when(($filters['status'] ?? null) === 'active', fn (Builder $q) => $q->whereNull('banned_at'))
            ->when(($filters['status'] ?? null) === 'online', fn (Builder $q) => $q->where('last_seen_at', '>=', now()->subMinutes(5)))
            ->when(($filters['status'] ?? null) === 'verified', fn (Builder $q) => $q->where('is_verified', true))
            ->tap(fn (Builder $q) => match ($filters['sort'] ?? 'newest') {
                'oldest' => $q->oldest('id'),
                'last_seen' => $q->orderByDesc('last_seen_at'),
                'name' => $q->orderBy('name'),
                default => $q->latest('id'),
            })
            ->paginate(25)
            ->withQueryString();
        $history = UsernameChange::query()->whereIn('user_id', $users->getCollection()->pluck('id'))->latest('id')->get()->groupBy('user_id');
        $users = $users->through(fn (User $u) => [
            ...$u->toCard(),
            'email' => $u->email,
            'role' => $u->role,
            'city' => $u->city,
            'birthday' => $u->birthday?->toDateString(),
            'posts_count' => $u->posts_count,
            'banned_at' => $u->banned_at?->toIso8601String(),
            'ban_reason' => $u->ban_reason,
            'last_seen_at' => $u->last_seen_at?->toIso8601String(),
            'created_at' => $u->created_at?->toIso8601String(),
            'email_verified' => $u->email_verified_at !== null,
            'two_factor' => $u->two_factor_confirmed_at !== null,
            'previous_usernames' => ($history[$u->id] ?? collect())->pluck('old_username')->unique()->take(5)->values()->all(),
        ]);

        return Inertia::render('admin/users', [
            'users' => $users,
            'filters' => [
                'q' => $filters['q'] ?? '',
                'role' => $filters['role'] ?? '',
                'status' => $filters['status'] ?? '',
                'sort' => $filters['sort'] ?? 'newest',
            ],
            'roles' => User::ROLES,
        ]);
    }

    public function update(Request $request, User $user): RedirectResponse
    {
        $data = $request->validate([
            'role' => ['sometimes', Rule::in(User::ROLES)],
            'is_verified' => ['sometimes', 'boolean'],
            'banned' => ['sometimes', 'boolean'],
            'ban_reason' => ['nullable', 'string', 'max:255'],
            'birthday' => ['sometimes', 'date', 'before:today', 'after:1900-01-01'],
        ]);

        $actor = $request->user();
        abort_if($user->is($actor) && (isset($data['role']) || ! empty($data['banned'])), 422, 'Не можна змінити роль або заблокувати себе.');

        if (isset($data['role'])) {
            $user->role = $data['role'];
        }

        if (array_key_exists('is_verified', $data)) {
            $user->is_verified = $data['is_verified'];
        }

        if (array_key_exists('banned', $data)) {
            $user->banned_at = $data['banned'] ? Carbon::now() : null;
            $user->ban_reason = $data['banned'] ? ($data['ban_reason'] ?? null) : null;
        }

        // Підліток сам дату не виправить — це робить персонал за зверненням у підтримку.
        if (isset($data['birthday'])) {
            $user->birthday = Carbon::parse($data['birthday']);
            Log::info('admin: user birthday changed', ['user' => $user->id, 'by' => $actor->id]);
        }

        $user->save();
        Log::info('admin: user updated', ['user' => $user->id, 'changes' => array_diff_key($data, ['birthday' => null]), 'by' => $actor->id]);

        Inertia::flash('toast', ['type' => 'success', 'message' => "Користувача {$user->name} оновлено."]);

        return back();
    }

    /** Масові дії над вибраними людьми (до 100 за раз); кожна дія — у журнал адмінки. */
    public function bulk(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['ban', 'unban', 'verify', 'unverify'])],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);
        $actor = $request->user();
        // Себе й персонал масово не чіпаємо — лише поштучно.
        $users = User::query()->whereIn('id', $data['ids'])->whereKeyNot($actor->id)->get()->reject(fn (User $u) => $u->isStaff());
        foreach ($users as $user) {
            match ($data['action']) {
                'ban' => $user->forceFill(['banned_at' => Carbon::now(), 'ban_reason' => $data['reason'] ?? null]),
                'unban' => $user->forceFill(['banned_at' => null, 'ban_reason' => null]),
                'verify' => $user->forceFill(['is_verified' => true]),
                default => $user->forceFill(['is_verified' => false]),
            };
            $user->save();
        }
        Log::info('admin: users bulk action', ['action' => $data['action'], 'users' => $users->pluck('id')->values()->all(), 'reason' => $data['reason'] ?? null, 'by' => $actor->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Готово: '.$users->count().' '.($users->count() === 1 ? 'людина' : 'людей').'.']);

        return back();
    }

    public function destroy(Request $request, User $user): RedirectResponse
    {
        abort_if($user->is($request->user()), 422, 'Не можна видалити себе.');

        $user->delete();
        Log::info('admin: user deleted', ['user' => $user->id, 'by' => $request->user()?->id]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Користувача видалено.']);

        return back();
    }
}
