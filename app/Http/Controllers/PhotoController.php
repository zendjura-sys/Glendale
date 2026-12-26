<?php

namespace App\Http\Controllers;

use App\Models\Comment;
use App\Models\Community;
use App\Models\Like;
use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\User;
use App\Notifications\PhotoInteraction;
use App\Services\Moderation\ContentFilter;
use App\Services\Moderation\ToxicComments;
use App\Services\Photos\PhotoInsights;
use App\Services\Photos\PhotoSignature;
use App\Services\Photos\PhotoSorter;
use App\Services\PhotoService;
use App\Services\PostPresenter;
use App\Services\ReactionDigest;
use App\Services\Undo;
use App\Support\CommentOrder;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use App\Support\Stickers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PhotoController extends Controller
{
    public const PER_PAGE = 30;

    public const PREVIEW_COMMENTS = 30;

    public function __construct(
        private readonly PhotoService $photos,
        private readonly PostPresenter $presenter,
    ) {}

    public function index(Request $request): RedirectResponse
    {
        return to_route('photos.user', $request->user());
    }

    public function user(Request $request, User $user): Response
    {
        abort_if($user->isBanned() && ! $request->user()->isStaff(), 404);

        return $this->overview($request, $user);
    }

    public function community(Request $request, Community $community): Response
    {
        return $this->overview($request, $community);
    }

    public function show(Request $request, Photo $photo): JsonResponse
    {
        $viewer = $request->user();
        $photo->load(['album.owner', 'album.cover', 'user']);
        $album = $photo->album;
        abort_unless($this->photos->canView($album, $viewer), 404);

        $photo->increment('views_count');

        $comments = $photo->comments()->with('user')->orderBy('id')->limit(self::PREVIEW_COMMENTS)->get();
        $likedComments = Like::query()
            ->where('user_id', $viewer->id)
            ->where('likeable_type', (new Comment)->getMorphClass())
            ->whereIn('likeable_id', $comments->modelKeys())
            ->pluck('likeable_id')
            ->flip();

        $position = $album->photos()->where('id', '>', $photo->id)->count();
        $previous = $album->photos()->where('id', '>', $photo->id)->orderBy('id')->first();
        $next = $album->photos()->where('id', '<', $photo->id)->orderByDesc('id')->first();

        return response()->json([
            'photo' => [
                ...$photo->toThumb(),
                'caption' => $photo->caption,
                'alt' => $photo->alt,
                'is_sensitive' => $photo->is_sensitive,
                'views_count' => $photo->views_count,
                'created_at' => $photo->created_at->toIso8601String(),
                'user' => $photo->user?->toCard(),
                'liked' => $photo->likes()->where('user_id', $viewer->id)->exists(),
                'is_cover' => $album->cover_photo_id === $photo->id,
                'position' => $position + 1,
                'album' => [
                    ...$this->photos->albumCard($album),
                    'owner' => $this->photos->ownerCard($album->owner),
                ],
                'prev_id' => $previous?->id,
                'next_id' => $next?->id,
                // Сусідні фото вантажаться наперед; чутливі — лише коли їх відкриють.
                'prev_url' => $previous && ! $previous->is_sensitive ? $previous->url : null,
                'next_url' => $next && ! $next->is_sensitive ? $next->url : null,
                // Чисту копію без підпису бачить лише той, хто завантажив.
                'clean' => $photo->user_id === $viewer->id && app(PhotoSignature::class)->clean($photo->path) !== null,
                'tags' => $photo->tags()->get()->map->toCard()->values(),
                'can' => [
                    'edit' => $this->photos->canManage($album, $viewer) || $photo->user_id === $viewer->id,
                    'delete' => $this->photos->canDeletePhoto($photo, $viewer),
                    'cover' => $this->photos->canManage($album, $viewer),
                    'comment' => $album->comments_enabled,
                ],
            ],
            'comments' => $comments->map(fn (Comment $c) => $this->presenter->comment($c, $viewer, $likedComments->has($c->id)))->values(),
        ]);
    }

    public function update(Request $request, Photo $photo): JsonResponse
    {
        $user = $request->user();
        abort_unless($this->photos->canManage($photo->album, $user) || $photo->user_id === $user->id, 403);

        $data = $request->validate([
            'caption' => ['sometimes', 'nullable', 'string', 'max:500'],
            'alt' => ['sometimes', 'nullable', 'string', 'max:200'],
            'is_sensitive' => ['sometimes', 'boolean'],
            'game_id' => ['sometimes', 'nullable', 'integer', 'exists:games,id'],
        ]);
        $changes = [];
        if (array_key_exists('game_id', $data)) {
            $changes['game_id'] = $data['game_id'] !== null ? (int) $data['game_id'] : null;
        }
        if (array_key_exists('caption', $data)) {
            $changes['caption'] = trim((string) $data['caption']) ?: null;
        }
        if (array_key_exists('alt', $data)) {
            $changes['alt'] = trim((string) $data['alt']) ?: null;
        }
        if (array_key_exists('is_sensitive', $data)) {
            $changes['is_sensitive'] = (bool) $data['is_sensitive'];
        }
        $photo->update($changes);

        return response()->json([
            'caption' => $photo->caption,
            'alt' => $photo->alt,
            'is_sensitive' => $photo->is_sensitive,
        ]);
    }

    public function cover(Request $request, Photo $photo): JsonResponse
    {
        $album = $photo->album;
        abort_unless($this->photos->canManage($album, $request->user()), 403);

        $album->forceFill(['cover_photo_id' => $photo->id])->save();

        return response()->json(['cover_photo_id' => $photo->id]);
    }

    public function destroy(Request $request, Photo $photo): JsonResponse
    {
        abort_unless($this->photos->canDeletePhoto($photo, $request->user()), 403);

        $this->photos->delete($photo);

        return response()->json(['deleted' => true, 'undo' => app(Undo::class)->remember($request->user(), Undo::PHOTO, $photo->id)]);
    }

    public function tag(Request $request, Photo $photo): JsonResponse
    {
        $actor = $request->user();
        $data = $request->validate(['username' => ['required', 'string']]);
        $friend = User::query()->where('username', $data['username'])->first();
        abort_unless($friend instanceof User, 422, 'Людину не знайдено.');
        $already = $photo->tags()->whereKey($friend->id)->exists();
        $this->photos->tag($photo, $actor, $friend);
        if (! $already && $friend->isNot($actor)) {
            $friend->notify(new PhotoInteraction(PhotoInteraction::TAG, $actor, $photo));
        }

        return response()->json(['user' => $friend->toCard()]);
    }

    public function untag(Request $request, Photo $photo, User $user): JsonResponse
    {
        $this->photos->untag($photo, $request->user(), $user);

        return response()->json(['ok' => true]);
    }

    public function like(Request $request, Photo $photo): JsonResponse
    {
        $user = $request->user();
        abort_unless($this->photos->canView($photo->album, $user), 404);

        $liked = $this->photos->toggleLike($photo, $user);

        if ($liked && $photo->user && $photo->user_id !== $user->id) {
            app(ReactionDigest::class)->record($photo->user, new PhotoInteraction(PhotoInteraction::LIKE, $user, $photo));
        }

        return response()->json(['liked' => $liked, 'likes_count' => $photo->fresh()->likes_count]);
    }

    public function comments(Request $request, Photo $photo): JsonResponse
    {
        $viewer = $request->user();
        abort_unless($this->photos->canView($photo->album, $viewer), 404);

        $comments = $photo->comments()->with('user');
        CommentOrder::apply($comments, $request->query('sort'));
        $comments = $comments->limit(500)->get();
        $liked = Like::query()
            ->where('user_id', $viewer->id)
            ->where('likeable_type', (new Comment)->getMorphClass())
            ->whereIn('likeable_id', $comments->modelKeys())
            ->pluck('likeable_id')
            ->flip();

        return response()->json([
            'comments' => $comments->map(fn (Comment $c) => $this->presenter->comment($c, $viewer, $liked->has($c->id)))->values(),
        ]);
    }

    public function comment(Request $request, Photo $photo): JsonResponse
    {
        $user = $request->user();
        $album = $photo->album;
        abort_unless($this->photos->canView($album, $user), 404);
        abort_unless($album->comments_enabled, 403, 'Коментарі до цього альбому вимкнено.');

        $data = $request->validate([
            'body' => ['nullable', 'string', 'max:2000', 'required_without:sticker'],
            'parent_id' => ['nullable', 'integer'],
            'sticker' => ['nullable', 'string', Rule::in(array_keys(Stickers::ITEMS))],
        ]);

        $filter = app(ContentFilter::class);
        $filter->ensureCanPost($user);
        $original = trim((string) ($data['body'] ?? ''));
        $comment = $photo->comments()->create([
            'user_id' => $user->id,
            'parent_id' => isset($data['parent_id']) ? $photo->comments()->whereKey($data['parent_id'])->value('id') : null,
            'body' => (string) $filter->clean($original),
            'sticker' => $data['sticker'] ?? null,
        ]);
        $photo->increment('comments_count');
        app(ToxicComments::class)->check($comment, $original);

        if ($photo->user && $photo->user_id !== $user->id && $comment->hidden_at === null) {
            $excerpt = $comment->body !== '' ? Str::limit($comment->body, 80) : Stickers::emoji($comment->sticker);
            $photo->user->notify(new PhotoInteraction(PhotoInteraction::COMMENT, $user, $photo, $excerpt));
        }

        return response()->json([
            'comment' => $this->presenter->comment($comment->load('user'), $user),
            'comments_count' => $photo->fresh()->comments_count,
        ], 201);
    }

    /** Підпис на нових фото: чи ставити, у якому кутку й наскільки помітний. */
    public function signature(Request $request, PhotoSignature $signature): JsonResponse
    {
        app(Plugins::class)->ensure('photo_sign');
        $data = $request->validate([
            'on' => ['required', 'boolean'],
            'corner' => ['required', Rule::in(PhotoSignature::CORNERS)],
            'bold' => ['required', 'boolean'],
        ]);
        $user = $request->user();
        $user->mergePref([PhotoSignature::PREF => ['on' => (bool) $data['on'], 'corner' => $data['corner'], 'bold' => (bool) $data['bold']]]);

        return response()->json(['signature' => $signature->settings($user)]);
    }

    /** Оригінал без підпису — лише тому, хто завантажив. */
    public function clean(Request $request, Photo $photo, PhotoSignature $signature): StreamedResponse
    {
        abort_unless($photo->user_id === $request->user()->id, 404);
        $path = $signature->clean($photo->path);
        abort_if($path === null, 404);

        return Storage::disk('local')->download($path, 'gamecon-'.$photo->id.'.webp');
    }

    /** Вільне завантаження без вибору альбому — у «Без альбому». */
    public function quickUpload(Request $request, PhotoSorter $sorter, SiteSettings $settings): JsonResponse
    {
        app(Plugins::class)->ensure('photo_sort');
        $request->validate([
            'photos' => ['required', 'array', 'max:'.PhotoAlbumController::MAX_UPLOAD],
            'photos.*' => ['image', 'mimes:jpg,jpeg,png,webp,gif', 'max:'.(int) $settings->get('max_upload_mb') * 1024],
        ], ['photos.max' => 'За раз можна завантажити до '.PhotoAlbumController::MAX_UPLOAD.' фото.']);
        $album = $sorter->inbox($request->user());
        $created = $this->photos->upload($album, $request->user(), array_values($request->file('photos', [])));

        return response()->json(['message' => 'Завантажено фото: '.count($created).'. Натисніть «Розкласти», і ШІ розкладе їх по альбомах.', 'album_id' => $album->id, 'count' => count($created)]);
    }

    /** ШІ розкладає фото по альбомах; для фото зі своїх альбомів — лише пропозиції. */
    public function sort(Request $request, PhotoSorter $sorter): JsonResponse
    {
        app(Plugins::class)->ensure('photo_sort');
        $result = $sorter->sort($request->user());
        $message = $result['moved'] > 0 ? 'Розкладено фото: '.$result['moved'].'.' : 'Усі фото вже на своїх місцях.';
        if ($result['pending'] > 0) {
            $message .= ' Ще '.$result['pending'].' — натисніть «Розкласти» ще раз.';
        }

        return response()->json(['message' => $message, ...$result]);
    }

    /** Підтверджені переміщення зі своїх альбомів. */
    public function applySort(Request $request, PhotoSorter $sorter): JsonResponse
    {
        app(Plugins::class)->ensure('photo_sort');
        $data = $request->validate([
            'moves' => ['required', 'array', 'max:100'],
            'moves.*.photo_id' => ['required', 'integer'],
            'moves.*.to' => ['required', 'string', 'max:80'],
        ]);
        $count = $sorter->apply($request->user(), array_values(array_map(fn (array $m) => ['photo_id' => (int) $m['photo_id'], 'to' => (string) $m['to']], $data['moves'])));

        return response()->json(['message' => 'Переміщено фото: '.$count.'.', 'count' => $count]);
    }

    /** Дублікати й схожі фото: групи з позначкою «найкраще». Нічого не видаляємо — людина вирішує сама. */
    public function duplicates(Request $request, PhotoInsights $insights): JsonResponse
    {
        app(Plugins::class)->ensure('photo_duplicates');

        return response()->json($insights->duplicates($request->user()));
    }

    /** Карта спогадів: місця й дати з EXIF власних фото. Бачить лише автор. */
    public function memoriesMap(Request $request, PhotoInsights $insights): JsonResponse|Response
    {
        app(Plugins::class)->ensure('memory_map');
        $places = $insights->places($request->user());

        return $request->expectsJson() && ! $request->header('X-Inertia')
            ? response()->json(['places' => $places])
            : Inertia::render('photos/map', ['places' => $places]);
    }

    private function overview(Request $request, User|Community $owner): Response
    {
        $viewer = $request->user();
        $privacies = $this->photos->allowedPrivacies($owner, $viewer);
        abort_if($owner instanceof Community && $privacies === [], 404);

        $albums = $this->photos->visibleAlbums($owner, $viewer)
            ->with('cover')
            ->latest('updated_at')
            ->get();

        $photos = Photo::query()
            ->whereIn('album_id', $albums->modelKeys())
            ->latest('id')
            ->paginate(self::PER_PAGE);
        $photos->setCollection($photos->getCollection()->map(fn (Photo $p) => [...$p->toThumb(), 'album_id' => $p->album_id]));

        return Inertia::render('photos/index', [
            'owner' => $this->photos->ownerCard($owner),
            'albums' => $albums->map(fn (PhotoAlbum $a) => $this->photos->albumCard($a))->values(),
            'photos' => Inertia::scroll(fn () => $photos),
            'total' => (int) $albums->sum('photos_count'),
            'can' => ['create' => $this->photos->canCreateAlbum($owner, $viewer), 'sort' => $owner instanceof User && $owner->is($viewer) && app(Plugins::class)->on('photo_sort'), 'duplicates' => $owner instanceof User && $owner->is($viewer) && app(Plugins::class)->on('photo_duplicates'), 'map' => $owner instanceof User && $owner->is($viewer) && app(Plugins::class)->on('memory_map')],
            'signature' => $owner->is($viewer) && app(Plugins::class)->on('photo_sign') ? app(PhotoSignature::class)->settings($viewer) : null,
            'privacyOptions' => $owner instanceof Community ? [PhotoAlbum::PRIVACY_PUBLIC, PhotoAlbum::PRIVACY_PRIVATE] : PhotoAlbum::PRIVACIES,
        ]);
    }
}
