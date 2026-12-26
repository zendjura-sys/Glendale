<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Settings\AppearanceController;
use App\Models\Clan;
use App\Models\PlayerCardTrade;
use App\Models\PlayerPath;
use App\Models\ProfileQuestion;
use App\Models\SharedCollection;
use App\Models\SharedCollectionItem;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Profile\ClipShowcase;
use App\Services\Profile\GameAvatar;
use App\Services\Profile\PlayerCards;
use App\Services\Profile\PlayerPaths;
use App\Services\Profile\PlayerTimeline;
use App\Services\Profile\ProfileQuestions;
use App\Services\Profile\ProfileShowcase;
use App\Services\Profile\SharedCollections;
use App\Services\Profile\StatusBadge;
use App\Services\Profile\StatusLine;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use App\Support\ProfileBlocks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response as InertiaResponse;

/**
 * Група 10 «Профіль і соціальне»: голосовий статус, єдиний рядок статусу, «дивлюся», анонімні питання,
 * хронологія, картки гравців, аватар у стилі гри, значок для Discord/Steam, спільні добірки, вітрина профілю.
 */
class ProfileSocialController extends Controller
{
    public const VOICE_MAX_SECONDS = 10;

    public function __construct(
        private readonly Plugins $plugins,
        private readonly FriendshipService $friendships,
    ) {}

    /** Усе соціальне для сторінки людини одним запитом (сайт, застосунок, ПК). */
    public function show(Request $request, User $user, StatusLine $status, ProfileShowcase $showcase, ProfileQuestions $questions, PlayerTimeline $timeline, PlayerCards $cards): JsonResponse
    {
        $viewer = $request->user();
        abort_if($user->isBanned() || $user->frozen_at !== null, 404);
        $relation = $this->friendships->status($viewer, $user);
        $open = ! $user->is_private || in_array($relation, [FriendshipService::SELF, FriendshipService::FRIENDS], true) || $viewer?->isStaff();
        $blocks = $open ? $showcase->visible($user, $viewer) : [];
        $on = fn (string $key) => $this->plugins->on($key);

        return response()->json([
            'status' => $status->for($user, $viewer),
            'founder' => $on('founder_badge') && StatusBadge::founder($user),
            'voice' => $on('voice_status') && $user->voice_status_path !== null && in_array('voice', $blocks, true)
                ? ['url' => Storage::disk('public')->url($user->voice_status_path), 'seconds' => (int) $user->voice_status_seconds] : null,
            'showcase' => $on('profile_showcase') ? $blocks : array_values(array_diff($blocks, ['ids'])),
            'questions' => $on('profile_questions') ? [
                'open' => $questions->open($user),
                'answered' => in_array('questions', $blocks, true) ? $questions->answered($user) : [],
            ] : null,
            'timeline' => $on('player_timeline') && in_array('timeline', $blocks, true) ? $timeline->of($user) : null,
            'path' => $open ? app(PlayerPaths::class)->of($user, $viewer) : null,
            'cards' => $on('player_cards') && in_array('cards', $blocks, true) ? $this->topCards($cards, $user) : null,
            'badge_url' => $on('status_badge') ? route('profile.badge', $user->username) : null,
            'game_avatar_offer' => $viewer?->id === $user->id ? $user->pref('game_avatar_offer') : null,
        ]);
    }

    /** Налаштування → «Моя сторінка» (сайт); застосунок і ПК беруть те саме з /settings/social. */
    public function settings(Request $request, ProfileShowcase $showcase, StatusBadge $badge): InertiaResponse|JsonResponse
    {
        $user = $request->user();
        $props = [
            'voice' => $user->voice_status_path ? ['url' => Storage::disk('public')->url($user->voice_status_path), 'seconds' => (int) $user->voice_status_seconds] : null,
            'questionsOpen' => $user->pref('questions_open', false) === true,
            'showWatching' => $user->pref('show_watching', true) !== false,
            'showListening' => $user->showsListening(),
            'path' => app(PlayerPaths::class)->settings($user),
            'showcase' => [...$showcase->settings($user), 'available' => ProfileShowcase::BLOCKS, 'privacy_options' => ProfileShowcase::PRIVACY, 'min' => ProfileShowcase::MIN, 'max' => ProfileShowcase::MAX],
            'styles' => array_keys(GameAvatar::STYLES),
            'avatarOffer' => $user->pref('game_avatar_offer'),
            'badge' => $this->plugins->on('status_badge') ? [...$badge->data($user), 'image' => route('profile.badge', $user->username), 'json' => route('profile.badge-data', $user->username), 'url' => url('/'.$user->username)] : null,
            'maxVoice' => self::VOICE_MAX_SECONDS,
        ];

        return $request->expectsJson() ? response()->json($props) : Inertia::render('settings/social', [
            ...$props,
            'seen' => AppearanceController::seen($user),
            ...AppearanceController::gameTheme($user),
            'profileBlocks' => ProfileBlocks::visible($user->pref('profile_blocks')),
            'profileHidden' => ProfileBlocks::hidden($user),
        ]);
    }

    public function settingsUpdate(Request $request): JsonResponse
    {
        $data = $request->validate(['show_watching' => ['sometimes', 'boolean'], 'show_listening' => ['sometimes', 'boolean'], 'questions_open' => ['sometimes', 'boolean'], PlayerPaths::PREF => ['sometimes', 'boolean']]);
        $request->user()->mergePref(array_map(fn ($v) => (bool) $v, $data));

        return response()->json(['ok' => true]);
    }

    /** Сховати один період зі «Шляху гравця» або повернути. */
    public function pathHide(Request $request, PlayerPath $path, PlayerPaths $paths): JsonResponse
    {
        $paths->hide($request->user(), $path, (bool) $request->validate(['hidden' => ['required', 'boolean']])['hidden']);

        return response()->json(['ok' => true]);
    }

    // ── Голосовий статус ────────────────────────────────────────────

    public function voiceStore(Request $request): JsonResponse
    {
        $this->need('voice_status');
        $data = $request->validate([
            'audio' => ['required', 'file', 'max:1024', 'mimetypes:audio/webm,video/webm,audio/ogg,audio/mp4,audio/m4a,audio/x-m4a,audio/mpeg,audio/wav,audio/x-wav,application/octet-stream'],
            'seconds' => ['required', 'numeric', 'min:1', 'max:'.(self::VOICE_MAX_SECONDS + 0.5)],
        ]);
        $user = $request->user();
        if ($user->voice_status_path !== null) {
            Storage::disk('public')->delete($user->voice_status_path);
        }
        $user->voice_status_path = $data['audio']->store('voice-status', 'public') ?: null;
        $user->voice_status_seconds = (int) round((float) $data['seconds']);
        $user->save();

        return response()->json(['url' => $user->voice_status_path ? Storage::disk('public')->url($user->voice_status_path) : null, 'seconds' => $user->voice_status_seconds]);
    }

    public function voiceDestroy(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user->voice_status_path !== null) {
            Storage::disk('public')->delete($user->voice_status_path);
        }
        $user->voice_status_path = null;
        $user->voice_status_seconds = null;
        $user->save();

        return response()->json(['ok' => true]);
    }

    // ── «Дивлюся» ───────────────────────────────────────────────────

    public function watching(Request $request, ModuleManager $modules): JsonResponse
    {
        $this->need('watching_status');
        abort_unless($modules->enabled('cinema'), 404);
        $data = $request->validate([
            'movie_id' => ['required', 'integer', 'exists:movies,id'],
            'season' => ['nullable', 'integer', 'min:0', 'max:999'],
            'episode' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'party' => ['nullable', 'string', 'max:32'],
        ]);
        $request->user()->mergePref(['watching' => [
            'movie_id' => (int) $data['movie_id'], 'season' => $data['season'] ?? null, 'episode' => $data['episode'] ?? null,
            'party' => $data['party'] ?? null, 'until' => now()->addHours(StatusLine::WATCH_HOURS)->toIso8601String(),
        ]]);

        return response()->json(['status' => app(StatusLine::class)->for($request->user(), $request->user())]);
    }

    public function watchingStop(Request $request): JsonResponse
    {
        $request->user()->mergePref(['watching' => null]);

        return response()->json(['ok' => true]);
    }

    // ── Анонімні питання ────────────────────────────────────────────

    public function ask(Request $request, User $user, ProfileQuestions $questions): JsonResponse
    {
        $this->need('profile_questions');
        $data = $request->validate(['body' => ['required', 'string', 'min:3', 'max:300']]);
        $questions->ask($user, $request->user(), $data['body']);

        return response()->json(['ok' => true, 'message' => 'Питання надіслано анонімно.'], 201);
    }

    public function inbox(Request $request, ProfileQuestions $questions): JsonResponse
    {
        $this->need('profile_questions');

        return response()->json(['open' => $questions->open($request->user()), 'questions' => $questions->inbox($request->user()), 'answered' => $questions->answered($request->user(), 30)]);
    }

    public function questionsSettings(Request $request): JsonResponse
    {
        $data = $request->validate(['open' => ['required', 'boolean']]);
        $request->user()->mergePref(['questions_open' => (bool) $data['open']]);

        return response()->json(['open' => (bool) $data['open']]);
    }

    public function answer(Request $request, ProfileQuestion $question, ProfileQuestions $questions): JsonResponse
    {
        $data = $request->validate(['answer' => ['required', 'string', 'min:1', 'max:1000']]);

        return response()->json(['question' => ProfileQuestions::present($questions->answer($question, $request->user(), $data['answer']))]);
    }

    public function reject(Request $request, ProfileQuestion $question): JsonResponse
    {
        abort_unless($question->user_id === $request->user()->id, 403);
        $question->update(['status' => ProfileQuestion::REJECTED]);

        return response()->json(['ok' => true]);
    }

    // ── Хронологія ──────────────────────────────────────────────────

    public function timeline(Request $request, User $user, PlayerTimeline $timeline, ProfileShowcase $showcase): JsonResponse
    {
        $this->need('player_timeline');
        abort_unless($this->friendships->opens($user, $request->user()) && in_array('timeline', $showcase->visible($user, $request->user()), true) && ! $user->isBanned(), 404);

        return response()->json(['years' => $timeline->of($user)]);
    }

    // ── Картки гравців ──────────────────────────────────────────────

    public function cards(Request $request, PlayerCards $cards): JsonResponse
    {
        $this->need('player_cards');

        return response()->json($cards->album($request->user()));
    }

    public function userCards(User $user, PlayerCards $cards, ProfileShowcase $showcase, Request $request): JsonResponse
    {
        $this->need('player_cards');
        abort_unless($this->friendships->opens($user, $request->user()) && in_array('cards', $showcase->visible($user, $request->user()), true), 404);
        $album = $cards->album($user);
        unset($album['trades'], $album['quota']);

        return response()->json($album);
    }

    public function pull(Request $request, PlayerCards $cards): JsonResponse
    {
        $this->need('player_cards');
        $card = $cards->pull($request->user());

        return response()->json(['card' => PlayerCards::present($card), 'quota' => $cards->quota($request->user())]);
    }

    public function trade(Request $request, PlayerCards $cards): JsonResponse
    {
        $this->need('player_cards');
        $data = $request->validate(['give' => ['required', 'integer'], 'want' => ['required', 'integer']]);
        $cards->propose($request->user(), (int) $data['give'], (int) $data['want']);

        return response()->json(['ok' => true], 201);
    }

    public function settleTrade(Request $request, PlayerCardTrade $trade, PlayerCards $cards): JsonResponse
    {
        $data = $request->validate(['accept' => ['required', 'boolean']]);
        $cards->settle($trade, $request->user(), (bool) $data['accept']);

        return response()->json($cards->album($request->user()));
    }

    // ── Аватар у стилі гри ──────────────────────────────────────────

    public function avatar(Request $request, GameAvatar $avatars): JsonResponse
    {
        $this->need('game_avatar');
        $data = $request->validate([
            'style' => ['required', Rule::in(array_keys(GameAvatar::STYLES))],
            'photo' => ['nullable', 'image', 'max:8192'],
            'description' => ['nullable', 'string', 'max:300', 'required_without:photo'],
        ]);
        $photo = isset($data['photo']) ? ($data['photo']->store('avatars/game/tmp', 'public') ?: null) : null;
        $path = $avatars->make($request->user(), $data['style'], $photo, $data['description'] ?? null);

        return response()->json(['path' => $path, 'url' => Storage::disk('public')->url($path)]);
    }

    public function applyAvatar(Request $request, GameAvatar $avatars): JsonResponse
    {
        $data = $request->validate(['path' => ['required', 'string', 'max:200']]);
        $avatars->apply($request->user(), $data['path']);

        return response()->json(['avatar_url' => $request->user()->avatar_url]);
    }

    public function clanAvatars(Request $request, Clan $clan, GameAvatar $avatars): JsonResponse
    {
        $this->need('game_avatar');
        $data = $request->validate(['style' => ['required', Rule::in(array_keys(GameAvatar::STYLES))]]);

        return response()->json(['made' => $avatars->clanSet($clan, $request->user(), $data['style'])]);
    }

    // ── Значок для Discord і Steam ──────────────────────────────────

    public function badge(User $user, StatusBadge $badge): Response
    {
        $this->need('status_badge');
        abort_if($user->isBanned() || $user->is_private || $user->frozen_at !== null, 404);

        return response($badge->svg($user), 200, ['Content-Type' => 'image/svg+xml; charset=utf-8', 'Cache-Control' => 'public, max-age=600']);
    }

    public function badgeData(User $user, StatusBadge $badge): JsonResponse
    {
        $this->need('status_badge');
        abort_if($user->isBanned() || $user->is_private, 404);

        return response()->json([...$badge->data($user), 'image' => route('profile.badge', $user->username), 'url' => url('/'.$user->username)]);
    }

    // ── Вітрина ─────────────────────────────────────────────────────

    public function showcase(Request $request, ProfileShowcase $showcase): JsonResponse
    {
        return response()->json([...$showcase->settings($request->user()), 'available' => ProfileShowcase::BLOCKS, 'privacy_options' => ProfileShowcase::PRIVACY]);
    }

    public function saveShowcase(Request $request, ProfileShowcase $showcase): JsonResponse
    {
        $this->need('profile_showcase');
        $data = $request->validate([
            'blocks' => ['required', 'array', 'min:'.ProfileShowcase::MIN, 'max:'.ProfileShowcase::MAX],
            'blocks.*' => ['string', Rule::in(ProfileShowcase::BLOCKS)],
            'privacy' => ['sometimes', 'array'],
            'privacy.*' => ['string', Rule::in(ProfileShowcase::PRIVACY)],
        ]);
        $showcase->save($request->user(), array_values($data['blocks']), $data['privacy'] ?? []);

        return response()->json($showcase->settings($request->user()));
    }

    // ── Вітрина кліпів ──────────────────────────────────────────────

    /** Свої кліпи й обране для вітрини (редактор на сайті й у застосунку). */
    public function clips(Request $request, ClipShowcase $clips): JsonResponse
    {
        $this->need('clip_showcase');

        return response()->json($clips->editor($request->user(), $request->getHost()));
    }

    public function saveClips(Request $request, ClipShowcase $clips): JsonResponse
    {
        $this->need('clip_showcase');
        $data = $request->validate([
            'ids' => ['present', 'array', 'max:'.ClipShowcase::MAX],
            'ids.*' => ['integer', 'min:1', 'distinct'],
        ], ['ids.max' => 'У вітрині поміщається до '.ClipShowcase::MAX.' кліпів.']);
        $clips->save($request->user(), array_values($data['ids']));

        return response()->json($clips->editor($request->user(), $request->getHost()));
    }

    // ── Спільні добірки ─────────────────────────────────────────────

    public function collections(Request $request, string $scope, int $id, SharedCollections $collections): JsonResponse
    {
        $this->need('shared_collections');
        abort_unless(in_array($scope, SharedCollection::SCOPES, true) && $collections->member($request->user(), $scope, $id), 403);

        return response()->json(['collections' => $collections->of($scope, $id)]);
    }

    public function collectionStore(Request $request, SharedCollections $collections): JsonResponse
    {
        $this->need('shared_collections');
        $data = $request->validate([
            'scope' => ['required', Rule::in(SharedCollection::SCOPES)],
            'scope_id' => ['required', 'integer'],
            'title' => ['required', 'string', 'min:2', 'max:80'],
        ]);
        abort_unless($collections->member($request->user(), $data['scope'], (int) $data['scope_id']), 403);
        $collection = SharedCollection::query()->create([...$data, 'created_by' => $request->user()->id]);

        return response()->json(['collection' => SharedCollections::present($collection->load('items'))], 201);
    }

    public function collectionItem(Request $request, SharedCollection $collection, SharedCollections $collections): JsonResponse
    {
        abort_unless($collections->member($request->user(), $collection->scope, $collection->scope_id), 403);
        /** @var array{kind: string, title: string, topic?: string|null, url?: string|null, post_id?: int|null} $data */
        $data = $request->validate([
            'kind' => ['required', Rule::in(SharedCollectionItem::KINDS)],
            'title' => ['required', 'string', 'min:2', 'max:160'],
            'topic' => ['nullable', 'string', 'max:40'],
            'url' => ['nullable', 'url:http,https', 'max:500', 'required_unless:kind,post'],
            'post_id' => ['nullable', 'integer', 'required_if:kind,post'],
        ]);
        $collections->add($collection, $request->user(), $data);

        return response()->json(['collection' => SharedCollections::present($collection->fresh(['items.user']) ?? $collection)], 201);
    }

    public function collectionItemDestroy(Request $request, SharedCollectionItem $item, SharedCollections $collections): JsonResponse
    {
        $collection = SharedCollection::query()->findOrFail($item->shared_collection_id);
        abort_unless($item->user_id === $request->user()->id || $collection->created_by === $request->user()->id, 403);
        $item->delete();

        return response()->json(['ok' => true]);
    }

    /** @return list<array<string, mixed>> */
    private function topCards(PlayerCards $cards, User $user): array
    {
        $out = [];
        foreach ($cards->album($user)['seasons'] as $season) {
            foreach ($season['cards'] as $card) {
                $out[] = $card;
            }
        }

        return array_slice($out, 0, 6);
    }

    private function need(string $plugin): void
    {
        abort_unless($this->plugins->on($plugin), 404);
    }
}
