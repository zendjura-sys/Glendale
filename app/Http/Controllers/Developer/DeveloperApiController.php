<?php

namespace App\Http\Controllers\Developer;

use App\Http\Controllers\Controller;
use App\Http\Controllers\DiscussionController;
use App\Http\Controllers\PostController;
use App\Http\Controllers\StatusPageController;
use App\Models\DeveloperApp;
use App\Models\DeveloperToken;
use App\Models\Discussion;
use App\Models\Post;
use App\Models\User;
use App\Models\UserBlock;
use App\Services\FriendshipService;
use App\Services\Presence\PlayingStatus;
use App\Services\Protect\GcIdProtect;
use App\Services\Protect\Jwe;
use App\Services\Status\ApiMetrics;
use App\Services\Status\HealthChecks;
use App\Support\Developer\ApiCatalog;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Validation\Rule;

/**
 * Публічний API GameCon для сторонніх застосунків: /api/developer/v1/*.
 * Доступ — лише токеном OAuth з потрібним правом; відповідає тим самим даним, що бачить людина на сайті.
 */
class DeveloperApiController extends Controller
{
    /** Публічний стан API для моніторингу розробників: загальний стан, API, вебхуки, активний інцидент. */
    public function health(HealthChecks $health, ApiMetrics $metrics): JsonResponse
    {
        $components = collect($health->components())->keyBy('key');
        $hour = $metrics->lastHour();

        return response()->json([
            'status' => $health->overall(),
            'api' => ['status' => $components['api']['status'], 'requests_last_hour' => $hour['requests'], 'error_rate' => $hour['error_rate'], 'avg_ms' => $hour['avg_ms']],
            'webhooks' => ['status' => $components['webhooks']['status'], 'detail' => $components['webhooks']['detail'] ?? null],
            'incident' => StatusPageController::banner(),
            'page' => url('/status'),
            'checked_at' => now()->toIso8601String(),
        ])->header('Cache-Control', 'public, max-age=30');
    }

    public function catalog(Plugins $plugins): JsonResponse
    {
        $plugins->ensure('developers');

        return response()->json(ApiCatalog::reference());
    }

    public function capabilities(ModuleManager $modules, Plugins $plugins): JsonResponse
    {
        return response()->json(['version' => ApiCatalog::VERSION, 'data' => ApiCatalog::features($modules, $plugins)])->header('Cache-Control', 'private, no-store');
    }

    public function forum(Request $request, ModuleManager $modules, DiscussionController $discussions): JsonResponse
    {
        abort_unless($modules->enabled('families') && $modules->enabled('discussions'), 404);
        $request->validate([
            'category' => ['nullable', Rule::in(array_keys(Discussion::FAMILY_CATEGORIES))],
            'q' => ['nullable', 'string', 'max:80'],
            'sort' => ['nullable', Rule::in(['active', 'new', 'top'])],
            'page' => ['nullable', 'integer', 'min:1', 'max:10000'],
            'mine' => ['prohibited'], 'type' => ['prohibited'], 'id' => ['prohibited'],
        ]);
        $request->merge(['forum' => 'families']);
        $result = $discussions->index($request)->getData(true);
        $page = $result['discussions'];

        return response()->json([
            'categories' => $result['categories'],
            'data' => array_map(static fn (array $topic) => Arr::only($topic, [
                'id', 'title', 'category', 'is_pinned', 'is_locked', 'replies_count',
                'likes_count', 'created_at', 'last_reply_at',
            ]), $page['data']),
            'meta' => Arr::only($page, ['current_page', 'last_page', 'total']),
        ])->header('Cache-Control', 'private, no-store');
    }

    /** Хто дав доступ. Email — лише з правом email. */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        /** @var DeveloperToken $token */
        $token = $request->attributes->get('oauth_token');

        return response()->json(['data' => [
            ...$this->card($user),
            'email' => $token->can('email') ? $user->email : null,
            'email_verified' => $token->can('email') ? $user->email_verified_at !== null : null,
            'scopes' => $token->scopes,
        ]]);
    }

    /**
     * Плаский профіль у стилі OpenID Connect (sub, preferred_username, picture…) — для готових
     * OAuth-модулів форумів і CMS, які не вміють читати вкладене поле «data».
     */
    public function userinfo(Request $request): JsonResponse
    {
        $user = $request->user();
        /** @var DeveloperToken $token */
        $token = $request->attributes->get('oauth_token');
        $email = $token->can('email');

        $info = [
            'sub' => (string) $user->id,
            'id' => $user->id,
            'preferred_username' => $user->username,
            'username' => $user->username,
            'name' => $user->name,
            'picture' => $user->avatar_url,
            'avatar_url' => $user->avatar_url,
            'profile' => url('/u/'.$user->username),
            'email' => $email ? $user->email : null,
            'email_verified' => $email ? $user->email_verified_at !== null : null,
            // Токен для дзвіночка на сайті (embed.js data-gamecon-bell): лише з правом notifications.
            'bell_token' => $token->can('notifications') && $token->app !== null ? EmbedKitController::bellToken($user, $token->app) : null,
        ];
        // GC ID Protect: «X-GameCon-Protect: seal» — профіль зашифровано сертифікатом застосунку (JWE).
        if (strtolower((string) $request->header('X-GameCon-Protect')) === 'seal') {
            $cert = $token->app !== null ? app(GcIdProtect::class)->activeFor($token->app) : null;
            if ($cert === null) {
                return response()->json(['message' => 'У застосунку немає чинного сертифіката GC ID Protect.'], 409);
            }

            return response()->json(['sub' => (string) $user->id, 'kid' => $cert->serial, 'sealed' => Jwe::seal($cert->certificate, $cert->serial, (string) json_encode($info, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES))])
                ->header('Cache-Control', 'no-store');
        }

        return response()->json($info);
    }

    /** Публічний профіль за ніком (закритий профіль — лише ім’я й аватар). */
    public function user(Request $request, string $username): JsonResponse
    {
        $user = User::query()->where('username', $username)->whereNull('banned_at')->firstOrFail();
        abort_if(UserBlock::either($request->user(), $user), 404);

        return response()->json(['data' => $user->is_private && $user->id !== $request->user()->id
            ? [...array_intersect_key($this->card($user), array_flip(['id', 'username', 'name', 'avatar_url', 'url'])), 'private' => true]
            : $this->card($user)]);
    }

    public function friends(Request $request, FriendshipService $friendships): JsonResponse
    {
        $page = User::query()->whereKey($friendships->friendIds($request->user()))->whereNull('banned_at')
            ->orderBy('id')->cursorPaginate(min(100, max(1, (int) $request->query('per_page', 50))));

        return response()->json([
            'data' => collect($page->items())->map(fn (User $u) => array_intersect_key($this->card($u), array_flip(['id', 'username', 'name', 'avatar_url', 'url', 'playing'])))->values(),
            'next_cursor' => $page->nextCursor()?->encode(),
        ]);
    }

    /** Публікації людини, що дала доступ (нові першими). */
    public function posts(Request $request): JsonResponse
    {
        $page = Post::query()->where('author_id', $request->user()->id)->visibleTo($request->user())
            ->orderByDesc('id')->cursorPaginate(min(50, max(1, (int) $request->query('per_page', 20))));

        return response()->json([
            'data' => collect($page->items())->map(fn (Post $p) => $this->post($p))->values(),
            'next_cursor' => $page->nextCursor()?->encode(),
        ]);
    }

    /** Нова публікація від імені людини: текст і видимість, через ті самі перевірки, що й на сайті. */
    public function createPost(Request $request, PostController $posts): JsonResponse
    {
        $request->validate([
            'body' => ['required', 'string', 'max:5000'],
            'visibility' => ['nullable', Rule::in(Post::VISIBILITIES)],
        ]);
        $request->merge(['visibility' => $request->input('visibility', Post::VISIBILITY_PUBLIC)]);
        $post = $posts->publish($request);

        return response()->json(['data' => $this->post($post)], 201);
    }

    /** «Граю в…» від застосунку (наприклад, лаунчер гри). */
    public function status(Request $request, PlayingStatus $status): JsonResponse
    {
        $data = $request->validate([
            'kind' => ['required', Rule::in(['server', 'game'])],
            'id' => ['required', 'integer'],
            'note' => ['nullable', 'string', 'max:60'],
            'hours' => ['nullable', 'integer', Rule::in(PlayingStatus::MANUAL_HOURS)],
        ]);
        $status->manual($request->user(), $data['kind'], (int) $data['id'], $data['note'] ?? null, (int) ($data['hours'] ?? 3));

        return response()->json(['data' => ['playing' => $request->user()->fresh()?->playing()]]);
    }

    public function clearStatus(Request $request, PlayingStatus $status): JsonResponse
    {
        $status->clear($request->user());

        return response()->json(['data' => ['playing' => null]]);
    }

    /** Застосунок, від імені якого працює бот чи публічний ключ. */
    public function app(Request $request): JsonResponse
    {
        /** @var DeveloperApp $app */
        $app = $request->attributes->get('developer_app');

        return response()->json(['data' => [
            'id' => $app->id,
            'name' => $app->name,
            'client_id' => $app->client_id,
            'bot' => (bool) $request->attributes->get('developer_bot'),
            'scopes' => $app->scopes,
        ]]);
    }

    /** Публічний профіль за ключем застосунку (без людини): лише те, що бачить гість. */
    public function publicUser(string $username): JsonResponse
    {
        $user = User::query()->where('username', $username)->whereNull('banned_at')->firstOrFail();

        return response()->json(['data' => $user->is_private
            ? [...array_intersect_key($this->card($user), array_flip(['id', 'username', 'name', 'avatar_url', 'url'])), 'private' => true]
            : $this->card($user)]);
    }

    /** Публічні записи людини (видимість «усім»). */
    public function publicPosts(Request $request, string $username): JsonResponse
    {
        $user = User::query()->where('username', $username)->whereNull('banned_at')->where('is_private', false)->firstOrFail();
        $page = Post::query()->where('author_id', $user->id)->visibleTo(null)->orderByDesc('id')
            ->cursorPaginate(min(50, max(1, (int) $request->query('per_page', 20))));

        return response()->json([
            'data' => collect($page->items())->map(fn (Post $p) => $this->post($p))->values(),
            'next_cursor' => $page->nextCursor()?->encode(),
        ]);
    }

    public function notifications(Request $request): JsonResponse
    {
        return response()->json(['data' => ['unread' => $request->user()->unreadNotifications()->count()]]);
    }

    /** @return array<string, mixed> */
    private function card(User $user): array
    {
        return [
            'id' => $user->id,
            'username' => $user->username,
            'name' => $user->name,
            'avatar_url' => $user->avatar_url,
            'url' => url('/u/'.$user->username),
            'about' => $user->about,
            'city' => $user->city,
            'verified' => (bool) ($user->verified_at ?? false),
            'plus' => $user->isPlus(),
            'playing' => $user->playing(),
            'created_at' => $user->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function post(Post $post): array
    {
        return [
            'id' => $post->id,
            'body' => $post->body,
            'visibility' => $post->visibility,
            'url' => url('/posts/'.$post->id),
            'created_at' => $post->created_at?->toIso8601String(),
            'edited_at' => $post->edited_at?->toIso8601String(),
        ];
    }
}
