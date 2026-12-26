<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\NotificationController;
use App\Models\FriendMark;
use App\Models\Post;
use App\Models\User;
use App\Services\Antispam\Lookalikes;
use App\Services\Auth\SocialLogin;
use App\Services\Friends\FriendList;
use App\Services\FriendshipService;
use App\Services\Phones\PhoneNumbers;
use App\Services\PostPresenter;
use App\Services\Search\SmartSearch;
use App\Support\TeenMode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class SocialApiController extends ApiController
{
    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly PostPresenter $presenter,
    ) {}

    public function friends(Request $request): JsonResponse
    {
        $user = $this->user($request);
        $tab = in_array($request->query('tab'), ['all', 'online', 'requests', 'outgoing'], true) ? (string) $request->query('tab') : 'all';
        $search = trim((string) $request->query('q', ''));

        $list = app(FriendList::class);
        $zones = $list->zones($user);
        $here = [...$zones['playing'], ...$zones['online']];
        $query = match ($tab) {
            'requests' => $this->friendships->incomingQuery($user),
            'outgoing' => $this->friendships->outgoingQuery($user),
            'online' => $this->friendships->friendsQuery($user)->whereIn('id', $here ?: [0]),
            default => $this->friendships->friendsQuery($user),
        };

        if ($search !== '') {
            SmartSearch::apply($query, ['name', 'username'], $search);
        }

        $relation = match ($tab) {
            'requests' => FriendshipService::INCOMING,
            'outgoing' => FriendshipService::OUTGOING,
            default => FriendshipService::FRIENDS,
        };

        $friendTab = ! in_array($tab, ['requests', 'outgoing'], true);
        $marks = FriendMark::query()->where('user_id', $user->id)->get()->keyBy('friend_id');
        $lookalikes = app(Lookalikes::class);
        $users = ($friendTab ? $list->order($query, $zones) : $query->orderByDesc('last_seen_at'))->paginate(24);

        return response()->json([
            'tab' => $tab,
            'users' => $this->page($users, $users->getCollection()->map(fn (User $u) => [
                ...$u->toCard(),
                'city' => $u->city,
                'zone' => $friendTab ? $list->zone($u, $zones) : null,
                'relation' => $relation,
                // Заявка від людини, схожої на вашого друга чи лідера, — попередити перед «Прийняти».
                'lookalike' => $tab === 'requests' ? $lookalikes->warning($user, $u) : null,
                'mutual' => $this->friendships->mutualCount($user, $u),
                'alias' => $marks->get($u->id)?->nickname,
                'note' => $marks->get($u->id)?->note,
                'list' => $marks->get($u->id)?->list,
            ])->values()->all()),
            'counts' => [
                'all' => count($this->friendships->friendIds($user)),
                'online' => count($here),
                'playing' => count($zones['playing']),
                'requests' => $this->friendships->incomingCount($user),
                'outgoing' => $this->friendships->outgoingQuery($user)->count(),
            ],
        ]);
    }

    public function requestFriend(Request $request, User $user): JsonResponse
    {
        $status = $this->friendships->request($this->user($request), $user);

        return response()->json(['relation' => $status]);
    }

    public function acceptFriend(Request $request, User $user): JsonResponse
    {
        $this->friendships->accept($this->user($request), $user);

        return response()->json(['relation' => FriendshipService::FRIENDS]);
    }

    public function removeFriend(Request $request, User $user): JsonResponse
    {
        $this->friendships->remove($this->user($request), $user);

        return response()->json(['relation' => FriendshipService::NONE]);
    }

    public function people(Request $request): JsonResponse
    {
        $viewer = $this->user($request);
        $q = trim((string) $request->query('q', ''));
        $city = trim((string) $request->query('city', ''));

        $users = TeenMode::hideFrom(User::query(), $viewer)
            ->whereNull('banned_at')->whereNull('frozen_at')
            ->whereKeyNot($viewer->id)
            ->when($q !== '', fn (Builder $query) => SmartSearch::apply($query, ['name', 'username', 'first_name', 'last_name'], $q))
            ->when($city !== '', fn (Builder $query) => $query->where('city', 'like', "%{$city}%"))
            ->when(
                is_string($request->query('gender')) && in_array($request->query('gender'), ['male', 'female'], true),
                fn (Builder $query) => $query->where('gender', $request->query('gender')),
            )
            ->when($request->boolean('online'), fn (Builder $query) => $query->seenOnline())
            ->orderByDesc('last_seen_at')
            ->paginate(20);
        $relations = $this->friendships->relations($viewer, $users->getCollection());

        return response()->json([
            'users' => $this->page($users, $users->getCollection()->map(fn (User $u) => [
                ...$u->toCard(),
                'city' => $u->city,
                ...$relations[$u->id],
            ])->values()->all()),
        ]);
    }

    public function search(Request $request): JsonResponse
    {
        $q = trim((string) $request->query('q', ''));
        if (mb_strlen($q) < 2) {
            return response()->json(['users' => [], 'communities' => []]);
        }

        $viewer = $this->user($request);
        $users = TeenMode::hideFrom(User::query(), $viewer)
            ->whereNull('banned_at')->whereNull('frozen_at')
            ->whereKeyNot($viewer->id)
            ->tap(fn (Builder $query) => SmartSearch::apply($query, ['name', 'username', 'first_name', 'last_name'], $q))
            ->orderByDesc('last_seen_at')
            ->limit(8)
            ->get()
            ->map(fn (User $u) => [...$u->toCard(), 'relation' => $this->friendships->status($viewer, $u)])
            ->values();

        return response()->json(['users' => $users]);
    }

    public function profile(Request $request, User $user): JsonResponse
    {
        // Гостя застосунок не має, але власник може глянути на сторінку його очима (PreviewProfile).
        $viewer = $request->user();
        abort_if($user->isBanned() && ! $viewer?->isStaff(), 404);
        // Заморожену власником сторінку не видно й у застосунку — як на сайті (profile/frozen).
        abort_if($user->isFrozen() && ! $viewer?->is($user) && ! $viewer?->isStaff(), 404, 'Сторінку заморожено.');

        $relation = $this->friendships->status($viewer, $user);
        $open = $viewer?->is($user) || ! $user->is_private || $relation === FriendshipService::FRIENDS || $viewer?->isStaff();

        $posts = Post::query()
            ->where('wall_type', $user->getMorphClass())
            ->where('wall_id', $user->id)
            ->visibleTo($viewer, $viewer ? $this->friendships->friendIds($viewer) : [])
            ->orderByDesc('is_pinned')
            ->orderByDesc('id')
            ->paginate(10);
        $shielded = TeenMode::shields($user, $viewer);

        return response()->json([
            'user' => [
                ...$user->toCard(),
                'cover_url' => $user->cover_url,
                'city' => $open && ! $shielded ? $user->city : null,
                'about' => $open ? $user->about : null,
                'website' => $open ? $user->website : null,
                'birthday' => $open && ! $shielded ? $user->birthday?->toDateString() : null,
                'gender' => $open ? $user->gender : null,
                'relation' => $relation,
                'role' => $user->role,
                // Внутрішній номер, як у профілі на сайті (з урахуванням приватності).
                'phone' => app(PhoneNumbers::class)->profileCard($viewer, $user),
                'created_at' => $user->created_at?->toIso8601String(),
                'friends' => count($this->friendships->friendIds($user)),
                'friends_preview' => $open
                    ? $this->friendships->friendsQuery($user)->limit(8)->get()->map(fn (User $friend) => $friend->toCard())->values()
                    : [],
            ],
            'posts' => $open ? $this->page($posts, $this->presenter->many(new Collection($posts->items()), $viewer)) : $this->page($posts, []),
        ]);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $user = $this->user($request);
        $data = $request->validate([
            'first_name' => ['sometimes', 'required', 'string', 'max:64'],
            'last_name' => ['sometimes', 'required', 'string', 'max:64'],
            'username' => ['sometimes', 'required', 'string', 'min:3', 'max:32', 'regex:/^[a-z][a-z0-9_.]*[a-z0-9]$/i', 'not_regex:/^id\d+$/i', Rule::notIn(config('reserved.usernames')), Rule::unique(User::class)->ignore($user->id)],
            'status' => ['nullable', 'string', 'max:140'],
            'about' => ['nullable', 'string', 'max:2000'],
            'city' => ['nullable', 'string', 'max:80'],
            'birthday' => ['nullable', 'date', 'before:today', 'after:1900-01-01'],
            'gender' => ['nullable', Rule::in(['male', 'female'])],
            'website' => ['nullable', 'url:http,https', 'max:255'],
            'is_private' => ['sometimes', 'boolean'],
            'message_privacy' => ['sometimes', Rule::in(User::MESSAGE_PRIVACY)],
            'call_privacy' => ['sometimes', Rule::in(User::CALL_PRIVACY)],
            'group_add' => ['sometimes', Rule::in(User::GROUP_ADD_PRIVACY)],
        ]);

        $user->fill($user->applyContactPrivacy($data))->save();

        return response()->json(['user' => AccountPresenter::make($user->refresh())]);
    }

    public function password(Request $request): JsonResponse
    {
        $user = $this->user($request);
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', Password::default(), 'confirmed'],
        ]);

        if (! Hash::check($data['current_password'], $user->password)) {
            return response()->json(['message' => 'Поточний пароль неправильний.', 'errors' => ['current_password' => ['Поточний пароль неправильний.']]], 422);
        }

        $user->forceFill(['password' => $data['password']])->save();

        return response()->json(['ok' => true]);
    }

    public function connections(Request $request, SocialLogin $social): JsonResponse
    {
        $user = $this->user($request);

        return response()->json([
            'connections' => $social->connections($user, [
                'discord' => filled(config('services.discord.client_id')),
                'google' => filled(config('services.firebase.project_id')),
            ]),
        ]);
    }

    public function unlink(Request $request, string $provider, SocialLogin $social): JsonResponse
    {
        abort_unless(array_key_exists($provider, SocialLogin::PROVIDERS), 404);
        $social->unlink($this->user($request), $provider);

        return response()->json(['ok' => true]);
    }

    public function notifications(Request $request, NotificationController $notifications): JsonResponse
    {
        return $notifications->list($request);
    }

    public function readNotifications(Request $request, NotificationController $notifications): JsonResponse
    {
        return $notifications->markAllRead($request);
    }
}
