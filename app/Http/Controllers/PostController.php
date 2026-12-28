<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\FriendMark;
use App\Models\Like;
use App\Models\Movie;
use App\Models\Poll;
use App\Models\PollOption;
use App\Models\PollVote;
use App\Models\Post;
use App\Models\PostAttachment;
use App\Models\PostEdit;
use App\Models\PostHide;
use App\Models\Track;
use App\Models\User;
use App\Models\UserMute;
use App\Notifications\PostInteraction;
use App\Services\CommunityService;
use App\Services\CommunityWall;
use App\Services\Feed\FeedTaste;
use App\Services\Feed\PostCoauthors;
use App\Services\FriendshipService;
use App\Services\ImageStorage;
use App\Services\Media\GifSearch;
use App\Services\Media\LinkPreview;
use App\Services\Media\YoutubePreview;
use App\Services\Moderation\ContentFilter;
use App\Services\Plus\Plus;
use App\Services\PostCards;
use App\Services\PostPresenter;
use App\Services\ReactionDigest;
use App\Services\Reactors;
use App\Services\ScheduledPosts;
use App\Services\Spotify\SpotifyClient;
use App\Services\Undo;
use App\Support\I18n\LanguageGuess;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use App\Support\Stickers;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class PostController extends Controller
{
    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly PostPresenter $presenter,
        private readonly ImageStorage $images,
        private readonly SiteSettings $settings,
        private readonly CommunityService $communities,
        private readonly ScheduledPosts $scheduled,
    ) {}

    public function show(Request $request, Post $post): Response
    {
        $viewer = $request->user();
        $this->authorizeView($viewer, $post);

        return Inertia::render('posts/show', [
            'post' => $this->presenter->one($post, $viewer),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $post = $this->publish($request);
        if ($post->is_pending && ! $post->is_draft) {
            Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис надіслано на перевірку керівникам спільноти.']);

            return back();
        }
        if ($post->is_draft || $post->publish_at?->isFuture()) {
            Inertia::flash('toast', ['type' => 'success', 'message' => $post->is_draft ? 'Чернетку збережено.' : 'Запис заплановано.']);

            return to_route('posts.drafts');
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис опубліковано.']);

        return back();
    }

    public function drafts(Request $request): Response
    {
        $posts = Post::query()
            ->where('author_id', $request->user()->id)
            ->where(fn (Builder $query) => $query->where('is_draft', true)->orWhere('publish_at', '>', now()))
            ->latest('id')
            ->limit(30)
            ->get();

        return Inertia::render('posts/drafts', [
            'drafts' => $posts->map(fn (Post $post) => [
                'id' => $post->id,
                'body' => $post->body,
                'created_at' => $post->created_at->toIso8601String(),
                'publish_at' => $post->publish_at?->toIso8601String(),
            ])->values(),
        ]);
    }

    public function release(Request $request, Post $post): RedirectResponse
    {
        $waiting = $post->publish_at?->isFuture() === true;
        abort_unless($post->author_id === $request->user()->id && ($post->is_draft || $waiting), 403);
        $post->forceFill(['is_draft' => false, 'publish_at' => null, 'created_at' => now()])->save();
        $wall = $post->wall;
        if ($post->is_pending && $wall instanceof Community) {
            app(CommunityWall::class)->announcePending($post, $wall);
            Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис надіслано на перевірку керівникам спільноти.']);

            return to_route('communities.show', $wall);
        }
        $this->scheduled->announce($post);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис опубліковано.']);

        return to_route('posts.show', $post);
    }

    public function publish(Request $request): Post
    {
        $user = $request->user();
        app(ContentFilter::class)->ensureCanPost($user);
        $maxFiles = (int) $this->settings->get('max_attachments');
        $maxKb = (int) $this->settings->get('max_upload_mb') * 1024;

        $data = $request->validate([
            'body' => ['nullable', 'string', 'max:'.(int) $this->settings->get('max_post_length'), 'required_without_all:images,music,movie_id,poll,card,sticker,gif'],
            'sticker' => ['nullable', 'string', Rule::in(array_keys(Stickers::ITEMS))],
            'card' => ['nullable', 'array'],
            'gif' => ['nullable', 'array'],
            'gif.url' => ['required_with:gif', 'string', 'max:300'],
            'gif.title' => ['nullable', 'string', 'max:120'],
            'card.kind' => ['required_with:card', Rule::in(['movie', 'game', 'server', 'game_event', 'server_event'])],
            'card.id' => ['required_with:card', 'integer', 'min:1'],
            'poll' => ['nullable', 'array'],
            'poll.question' => ['required_with:poll', 'string', 'max:200'],
            'poll.options' => ['required_with:poll', 'array', 'min:2', 'max:4'],
            'poll.options.*' => ['required', 'string', 'max:80'],
            'poll.anonymous' => ['nullable', 'boolean'],
            // Картинка варіанта — під тим самим номером, що й варіант (плагін poll_images).
            'poll.images' => ['nullable', 'array', 'max:4'],
            'poll.images.*' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'subscribers_only' => ['nullable', 'boolean'],
            'visibility' => ['required', Rule::in(Post::VISIBILITIES)],
            'audience' => ['nullable', 'required_if:visibility,'.Post::VISIBILITY_LIST, Rule::in(FriendMark::LISTS)],
            'spoiler' => ['sometimes', 'boolean'],
            'draft' => ['sometimes', 'boolean'],
            'publish_at' => ['nullable', 'date'],
            'wall' => ['nullable', 'string', 'exists:users,username'],
            'community' => ['nullable', 'string'],
            'as_community' => ['nullable', 'boolean'],
            'tag' => ['nullable', 'string', 'max:24'],
            'carousel_poster' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240', 'dimensions:min_width=440,min_height=200,max_width=8192,max_height=8192'],
            'images' => ['nullable', 'array', 'max:'.$maxFiles],
            // Фото й відео разом — до max_attachments; відео до 50 МБ (фото — за налаштуванням сайту).
            'images.*' => ['file', 'mimes:jpg,jpeg,png,webp,gif,mp4,webm,mov', 'max:'.max($maxKb, 51200), function (string $attribute, mixed $file, \Closure $fail) use ($maxKb) {
                if ($file instanceof UploadedFile && str_starts_with((string) $file->getMimeType(), 'image/') && $file->getSize() > $maxKb * 1024) {
                    $fail('Фото завелике: до '.intdiv($maxKb, 1024).' МБ.');
                }
            }],
            'music' => ['nullable', 'array'],
            'music.source' => ['required_with:music', Rule::in(['local', 'spotify'])],
            'music.id' => ['required_with:music'],
            'music.title' => ['required_if:music.source,spotify', 'nullable', 'string', 'max:200'],
            'music.artist' => ['required_if:music.source,spotify', 'nullable', 'string', 'max:300'],
            'music.album' => ['nullable', 'string', 'max:200'],
            'music.duration' => ['nullable', 'integer', 'min:0', 'max:7200'],
            'music.cover_url' => ['nullable', 'string', 'max:500'],
            'movie_id' => ['nullable', 'integer'],
        ], [
            'body.required_without_all' => 'Напишіть щось, додайте фото, музику або фільм.',
        ]);

        $movieId = null;
        if (isset($data['movie_id'])) {
            $movieId = Movie::query()->published()->whereKey($data['movie_id'])->value('id');
            if (! $movieId) {
                throw ValidationException::withMessages(['movie_id' => 'Фільм не знайдено.']);
            }
        }

        $music = isset($data['music']) ? $this->music($data['music']) : null;
        $asCommunity = false;
        $pending = false;
        $tag = null;

        if (isset($data['community'])) {
            $wallOwner = Community::query()->where('slug', $data['community'])->firstOrFail();
            $membership = $wallOwner->membershipFor($user);
            abort_unless($this->communities->canPost($wallOwner, $membership), 403, 'Публікувати в цій спільноті можуть лише її керівники.');
            $asCommunity = $wallOwner->isPublic() ? true : (bool) ($data['as_community'] ?? false) && $membership->isManager();
            $data['visibility'] = Post::VISIBILITY_PUBLIC;
            $rules = app(CommunityWall::class);
            $rules->guard($wallOwner, $user, $membership, $data['body'] ?? null);
            $tag = $rules->tag($wallOwner, $data['tag'] ?? null);
            $pending = $rules->needsReview($wallOwner, $membership);
        } else {
            $wallOwner = isset($data['wall']) ? User::query()->where('username', $data['wall'])->firstOrFail() : $user;
        }

        if ($wallOwner instanceof User && $wallOwner->isNot($user)) {
            abort_unless(
                $this->friendships->status($user, $wallOwner) === FriendshipService::FRIENDS,
                403,
                'Писати на стіні можуть лише друзі.',
            );
        }

        $card = null;
        if (isset($data['gif']) && app(Plugins::class)->on('gif_search')) {
            $card = app(GifSearch::class)->card($data['gif']);
        } elseif (isset($data['card'])) {
            $card = app(PostCards::class)->resolve($data['card']['kind'], (int) $data['card']['id']);
            if ($card === null) {
                throw ValidationException::withMessages(['card' => 'Картку не знайдено.']);
            }
        }

        $publishAt = $this->schedule($request, $data);

        $post = DB::transaction(function () use ($request, $user, $wallOwner, $data, $asCommunity, $music, $movieId, $card, $publishAt, $pending, $tag) {
            $poster = $request->file('carousel_poster');
            $post = Post::query()->create([
                'carousel_poster_path' => $poster instanceof UploadedFile
                    ? $this->images->store($poster, 'carousel', 1320, [1320, 600])['path'] : null,
                'author_id' => $user->id,
                'wall_type' => $wallOwner->getMorphClass(),
                'wall_id' => $wallOwner->id,
                'as_community' => $asCommunity,
                'body' => isset($data['body']) && trim($data['body']) !== '' ? app(ContentFilter::class)->clean(trim($data['body'])) : null,
                'sticker' => $data['sticker'] ?? null,
                'music' => $music,
                'movie_id' => $movieId,
                'link' => $this->linkCard($data['body'] ?? null),
                'card' => $card,
                'visibility' => $data['visibility'],
                'audience' => $data['visibility'] === Post::VISIBILITY_LIST ? $data['audience'] : null,
                'spoiler' => (bool) ($data['spoiler'] ?? false),
                'is_draft' => $request->boolean('draft'),
                'publish_at' => $publishAt,
                'is_pending' => $pending,
                'tag' => $tag,
                'lang' => LanguageGuess::guess($data['body'] ?? null),
                // Лише для платних підписників: тільки на власній стіні й коли в автора є рівні підписки.
                'subscribers_only' => $request->boolean('subscribers_only') && $wallOwner instanceof User && $wallOwner->id === $user->id
                    && app(Plugins::class)->on('author_subscriptions') && DB::table('author_tiers')->where('user_id', $user->id)->exists(),
            ]);

            if (isset($data['poll'])) {
                $poll = Poll::query()->create([
                    'post_id' => $post->id,
                    'question' => trim($data['poll']['question']),
                    // Відкрите опитування (видно, хто як голосував) — лише якщо плагін увімкнено.
                    'is_anonymous' => ! (app(Plugins::class)->on('open_polls') && array_key_exists('anonymous', $data['poll']) && ! filter_var($data['poll']['anonymous'], FILTER_VALIDATE_BOOLEAN)),
                ]);
                $pictures = app(Plugins::class)->on('poll_images') ? (array) $request->file('poll.images', []) : [];
                foreach (array_values($data['poll']['options']) as $position => $label) {
                    $picture = $pictures[$position] ?? null;
                    $poll->options()->create([
                        'image_path' => $picture instanceof UploadedFile ? $this->images->store($picture, 'polls', 800)['path'] : null,
                        'label' => trim((string) $label),
                        'position' => $position,
                    ]);
                }
            }

            foreach (array_values($request->file('images', [])) as $position => $file) {
                // Відео — як є (браузер грає mp4/webm); фото проходять обробку й стискання.
                if (str_starts_with((string) $file->getMimeType(), 'video/')) {
                    $post->attachments()->create([
                        'type' => PostAttachment::TYPE_VIDEO,
                        'path' => $file->store('posts/videos', 'public'),
                        'mime' => (string) $file->getMimeType(),
                        'width' => null,
                        'height' => null,
                        'size' => (int) $file->getSize(),
                        'position' => $position,
                    ]);

                    continue;
                }
                $stored = $this->images->store($file, 'posts');
                $post->attachments()->create([
                    'type' => PostAttachment::TYPE_IMAGE,
                    'path' => $stored['path'],
                    'mime' => $stored['mime'],
                    'width' => $stored['width'],
                    'height' => $stored['height'],
                    'size' => $stored['size'],
                    'tint' => $stored['tint'],
                    'position' => $position,
                ]);
            }

            return $post;
        });

        if ($pending && ! $post->is_draft && $wallOwner instanceof Community) {
            app(CommunityWall::class)->announcePending($post, $wallOwner);
        } elseif (! $pending && ! $post->is_draft && $publishAt === null) {
            $this->scheduled->announce($post);
        }

        return $post;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function schedule(Request $request, array $data): ?Carbon
    {
        if ($request->boolean('draft') || empty($data['publish_at'])) {
            return null;
        }
        app(Plugins::class)->ensure('scheduled_posts');
        $at = Carbon::parse((string) $data['publish_at'], 'Europe/Kyiv');
        if ($at->lte(now()) || $at->gt(now()->addDays(30))) {
            throw ValidationException::withMessages(['publish_at' => 'Оберіть час у найближчі 30 днів.']);
        }

        return $at;
    }

    public function update(Request $request, Post $post): RedirectResponse
    {
        app(Plugins::class)->ensure('post_edit');
        abort_unless($this->editable($request->user(), $post), 403, 'Час на редагування минув.');
        $data = $request->validate([
            'body' => ['required', 'string', 'max:'.(int) $this->settings->get('max_post_length')],
        ]);
        app(ContentFilter::class)->ensureCanPost($request->user());
        $body = (string) app(ContentFilter::class)->clean(trim($data['body']));
        if ($body !== (string) $post->body) {
            $link = $this->linkCard($body);
            // Чернетку ще ніхто не бачив: її правки не зберігаємо.
            $published = ! $post->is_draft && ! $post->publish_at?->isFuture();
            DB::transaction(function () use ($post, $body, $link, $published) {
                if ($published) {
                    $post->edits()->create(['body' => $post->body, 'written_at' => $post->edited_at ?? $post->publish_at ?? $post->created_at]);
                }
                $post->update([
                    'body' => $body,
                    'link' => $link,
                    'lang' => LanguageGuess::guess($body),
                    'edited_at' => $published ? now() : null,
                ]);
            });
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис змінено.']);

        return back();
    }

    /** Історія правок: теперішній текст і попередні, найновіший перший. */
    public function history(Request $request, Post $post): JsonResponse
    {
        app(Plugins::class)->ensure('post_history');
        $user = $request->user();
        $this->authorizeView($user, $post);
        abort_unless($post->historyFor($user), 403, 'Історію правок бачать лише автор і модератори.');

        return response()->json(['versions' => [
            ['id' => 0, 'body' => $post->body, 'at' => $post->edited_at?->toIso8601String()],
            ...$post->edits()->reorder('id', 'desc')->limit(100)->get()
                ->map(fn (PostEdit $edit) => ['id' => $edit->id, 'body' => $edit->body, 'at' => $edit->written_at?->toIso8601String()]),
        ]]);
    }

    private function editable(?User $user, Post $post): bool
    {
        if (! $user || $post->author_id !== $user->id) {
            return false;
        }
        if ($post->is_draft || $post->publish_at?->isFuture()) {
            return true;
        }

        return $post->created_at->greaterThan(now()->subMinutes(Post::EDIT_MINUTES));
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function music(array $input): array
    {
        if ($input['source'] === 'local') {
            $track = Track::query()->find((int) $input['id']);
            if (! $track) {
                throw ValidationException::withMessages(['music' => 'Трек не знайдено.']);
            }

            return ['source' => 'local', 'id' => $track->id];
        }

        if (! is_string($input['id']) || preg_match('/^[A-Za-z0-9]{22}$/', $input['id']) !== 1) {
            throw ValidationException::withMessages(['music' => 'Некоректний трек Spotify.']);
        }

        return SpotifyClient::sanitize($input);
    }

    public function destroy(Request $request, Post $post): RedirectResponse
    {
        $user = $request->user();
        $onOwnWall = $post->wall_type === $user->getMorphClass() && $post->wall_id === $user->id;

        abort_unless($post->author_id === $user->id || $onOwnWall || $this->managesWall($user, $post) || $user->isStaff(), 403);

        $post->delete();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис видалено.', 'undo' => app(Undo::class)->remember($user, Undo::POST, $post->id)]);

        return back();
    }

    public function hide(Request $request, Post $post): RedirectResponse|JsonResponse
    {
        app(Plugins::class)->ensure('not_interested');
        $user = $request->user();
        $this->authorizeView($user, $post);
        abort_if($post->author_id === $user->id, 422);

        $data = $request->validate([
            'scope' => ['sometimes', Rule::in(['post', ...FeedTaste::KINDS])],
            'value' => ['sometimes', 'string', 'max:80'],
        ]);
        $scope = $data['scope'] ?? 'author';
        PostHide::query()->firstOrCreate(
            ['user_id' => $user->id, 'post_id' => $post->id],
            ['author_id' => $post->author_id, 'scope' => $scope === 'author' ? 'author' : 'post'],
        );
        if ($scope !== 'post') {
            app(FeedTaste::class)->less($user, $post, $scope, (string) ($data['value'] ?? ''));
        }

        return $request->wantsJson() ? response()->json(['hidden' => true]) : back();
    }

    /** «Повернути» одразу після «Не цікаво». */
    public function unhide(Request $request, Post $post): JsonResponse
    {
        PostHide::query()->where('user_id', $request->user()->id)->where('post_id', $post->id)->delete();

        return response()->json(['hidden' => false]);
    }

    /** Знову показувати автора, тему чи гру (налаштування стрічки). */
    public function restoreTaste(Request $request, FeedTaste $taste): JsonResponse
    {
        $data = $request->validate(['kind' => ['required', Rule::in(FeedTaste::KINDS)], 'value' => ['required', 'string', 'max:80']]);
        $taste->restore($request->user(), $data['kind'], $data['value']);

        return response()->json(['less' => $taste->all($request->user())]);
    }

    /** Що людина просила показувати рідше. */
    public function taste(Request $request, FeedTaste $taste): JsonResponse
    {
        return response()->json(['less' => $taste->all($request->user())]);
    }

    public function mute(Request $request, Post $post): RedirectResponse
    {
        app(Plugins::class)->ensure('mute_author');
        $user = $request->user();
        $this->authorizeView($user, $post);
        abort_if($post->author_id === $user->id, 422);

        $existing = UserMute::query()
            ->where('user_id', $user->id)
            ->where('muted_id', $post->author_id)
            ->first();

        if ($existing) {
            $existing->delete();
        } else {
            UserMute::query()->create([
                'user_id' => $user->id,
                'muted_id' => $post->author_id,
            ]);
        }

        return back();
    }

    public function share(Request $request, Post $post): RedirectResponse
    {
        app(Plugins::class)->ensure('share_post');
        $user = $request->user();
        $this->authorizeView($user, $post);
        abort_if($post->is_draft || $post->publish_at?->isFuture(), 422);

        $source = $post->shared_post_id
            ? Post::query()->find($post->shared_post_id) ?? $post
            : $post;
        abort_if($source->author_id === $user->id, 422);
        $source->loadMissing('author');

        $copy = Post::query()->create([
            'author_id' => $user->id,
            'wall_type' => $user->getMorphClass(),
            'wall_id' => $user->id,
            'body' => $source->body,
            'lang' => $source->lang,
            'visibility' => Post::VISIBILITY_PUBLIC,
            'spoiler' => $source->spoiler,
            'link' => $source->link,
            'shared_post_id' => $source->id,
        ]);

        if ($source->author && $source->author->isNot($user)) {
            $excerpt = $source->spoiler ? 'Спойлер' : Str::limit((string) $source->body, 80);
            $source->author->notify(new PostInteraction(PostInteraction::SHARE, $user, $copy, $excerpt));
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис на вашій стіні.']);

        return back();
    }

    public function quote(Request $request, Post $post): RedirectResponse
    {
        app(Plugins::class)->ensure('quote_post');
        $user = $request->user();
        $this->authorizeView($user, $post);
        abort_if($post->is_draft || $post->publish_at?->isFuture(), 422);

        $data = $request->validate([
            'body' => ['required', 'string', 'max:'.(int) $this->settings->get('max_post_length')],
        ]);
        app(ContentFilter::class)->ensureCanPost($user);
        $body = (string) app(ContentFilter::class)->clean(trim($data['body']));
        abort_if($body === '', 422);

        $copy = Post::query()->create([
            'author_id' => $user->id,
            'wall_type' => $user->getMorphClass(),
            'wall_id' => $user->id,
            'body' => $body,
            'visibility' => Post::VISIBILITY_PUBLIC,
            'quoted_post_id' => $post->id,
        ]);

        $post->loadMissing('author');
        if ($post->author && $post->author->isNot($user)) {
            $post->author->notify(new PostInteraction(PostInteraction::QUOTE, $user, $copy, Str::limit($body, 80)));
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Цитату опубліковано.']);

        return back();
    }

    public function pin(Request $request, Post $post): RedirectResponse
    {
        $user = $request->user();
        abort_unless(($post->wall_type === $user->getMorphClass() && $post->wall_id === $user->id) || $this->managesWall($user, $post), 403);

        // На своїй стіні — до трьох записів (з GameCon+ — до п’яти); на інших стінах — один.
        // Понад ліміт новий запис замінює найстаріший закріплений — про це кажемо тостом.
        $limit = $post->wall_type === $user->getMorphClass() && $post->wall_id === $user->id
            ? (int) app(Plus::class)->limit($user, 'pinned_posts')
            : 1;
        $replaced = false;
        DB::transaction(function () use ($post, $limit, &$replaced) {
            if ($post->is_pinned) {
                $post->update(['is_pinned' => false]);

                return;
            }
            $pinned = Post::query()
                ->where('wall_type', $post->wall_type)
                ->where('wall_id', $post->wall_id)
                ->where('is_pinned', true)
                ->orderBy('updated_at')
                ->pluck('id');
            if ($pinned->count() >= $limit) {
                Post::query()->whereIn('id', $pinned->take($pinned->count() - $limit + 1))->update(['is_pinned' => false]);
                $replaced = $limit > 1;
            }
            $post->update(['is_pinned' => true]);
        });
        if ($replaced) {
            Inertia::flash('toast', ['type' => 'info', 'message' => "Закріплено. Можна до {$limit} записів — найстаріший закріплений відкріплено."]);
        }

        return back();
    }

    public function vote(Request $request, Post $post): JsonResponse
    {
        app(Plugins::class)->ensure('polls');
        $user = $request->user();
        $this->authorizeView($user, $post);
        $poll = $post->poll()->with('options')->firstOrFail();
        $data = $request->validate(['option_id' => ['required', 'integer']]);
        $option = $poll->options->firstWhere('id', (int) $data['option_id']);
        abort_unless($option instanceof PollOption, 422);

        DB::transaction(function () use ($user, $poll, $option) {
            $existing = PollVote::query()->where('poll_id', $poll->id)->where('user_id', $user->id)->lockForUpdate()->first();
            if ($existing?->option_id === $option->id) {
                return;
            }
            if ($existing) {
                PollOption::query()->whereKey($existing->option_id)->where('votes_count', '>', 0)->decrement('votes_count');
                $existing->update(['option_id' => $option->id]);
            } else {
                PollVote::query()->create([
                    'poll_id' => $poll->id,
                    'option_id' => $option->id,
                    'user_id' => $user->id,
                ]);
            }
            $option->increment('votes_count');
        });

        return response()->json($this->presenter->one($post->fresh(), $user)['poll']);
    }

    public function like(Request $request, Post $post): JsonResponse
    {
        app(Plugins::class)->ensure('reactions');
        $user = $request->user();
        $this->authorizeView($user, $post);

        $reaction = $request->validate([
            // GameCon+ відкриває ще п’ять емоцій.
            'reaction' => ['nullable', Rule::in(['like', 'fire', 'laugh', 'gg', 'sad', ...($user->isPlus() ? (array) config('plus.reactions') : [])])],
        ])['reaction'] ?? 'like';

        $created = false;
        $current = DB::transaction(function () use ($user, $post, $reaction, &$created) {
            $existing = Like::query()
                ->where('user_id', $user->id)
                ->where('likeable_type', $post->getMorphClass())
                ->where('likeable_id', $post->id)
                ->lockForUpdate()
                ->first();

            if ($existing && $existing->reaction === $reaction) {
                $existing->delete();
                $post->decrement('likes_count');

                return null;
            }
            if ($existing) {
                $existing->update(['reaction' => $reaction]);

                return $reaction;
            }

            Like::query()->create([
                'user_id' => $user->id,
                'likeable_type' => $post->getMorphClass(),
                'likeable_id' => $post->id,
                'reaction' => $reaction,
            ]);
            $post->increment('likes_count');
            $created = true;

            return $reaction;
        });

        if ($created && $post->author_id !== $user->id) {
            $post->loadMissing('author');
            app(ReactionDigest::class)->record($post->author, new PostInteraction(PostInteraction::LIKE, $user, $post));
        }
        if ($created) {
            app(PostCoauthors::class)->tell($post, new PostInteraction(PostInteraction::LIKE, $user, $post));
        }

        return response()->json([
            'liked' => $current !== null,
            'reaction' => $current,
            'likes_count' => $post->fresh()->likes_count,
        ]);
    }

    /**
     * @return array{url: string, title: string, thumbnail: string|null, author: string|null, site: string}|null
     */
    private function linkCard(?string $text): ?array
    {
        return app(YoutubePreview::class)->fromText($text) ?? app(LinkPreview::class)->fromText($text);
    }

    private function managesWall(User $user, Post $post): bool
    {
        return $post->wall_type === 'community'
            && in_array($post->wall_id, $this->communities->managedIds($user));
    }

    /** Хто поставив реакцію — окремим запитом, по 50 людей. */
    public function reactors(Request $request, Post $post, Reactors $reactors): JsonResponse
    {
        app(Plugins::class)->ensure('reactions');
        $user = $request->user();
        $this->authorizeView($user, $post);
        $data = $request->validate(['reaction' => ['nullable', 'string', 'max:16'], 'page' => ['nullable', 'integer', 'min:1', 'max:1000']]);
        $likes = Like::query()->where('likeable_type', $post->getMorphClass())->where('likeable_id', $post->id);

        return response()->json($reactors->list($likes, 'reaction', $user, $data['reaction'] ?? null, (int) ($data['page'] ?? 1)));
    }

    private function authorizeView(?User $viewer, Post $post): void
    {
        if ($post->is_draft || $post->publish_at?->isFuture() || $post->is_pending || $post->archived_at !== null) {
            abort_unless($viewer && ($viewer->id === $post->author_id || $viewer->isStaff()), 404);

            return;
        }

        $visible = Post::query()
            ->whereKey($post->id)
            ->visibleTo($viewer, $viewer ? $this->friendships->friendIds($viewer) : [])
            ->exists();

        abort_unless($visible, 404);
    }
}
