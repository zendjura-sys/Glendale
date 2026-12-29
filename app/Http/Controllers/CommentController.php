<?php

namespace App\Http\Controllers;

use App\Jobs\CheckImage;
use App\Models\Comment;
use App\Models\Like;
use App\Models\Movie;
use App\Models\Photo;
use App\Models\Post;
use App\Models\UserBlock;
use App\Notifications\PostInteraction;
use App\Services\CommunityWall;
use App\Services\Feed\PostCoauthors;
use App\Services\Feed\SlowMode;
use App\Services\FriendshipService;
use App\Services\ImageStorage;
use App\Services\Mentions;
use App\Services\Moderation\ContentFilter;
use App\Services\Moderation\NsfwCheck;
use App\Services\Moderation\ToxicComments;
use App\Services\PhotoService;
use App\Services\PostPresenter;
use App\Services\ReactionDigest;
use App\Services\Undo;
use App\Support\CommentOrder;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use App\Support\Stickers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CommentController extends Controller
{
    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly PostPresenter $presenter,
        private readonly PhotoService $photos,
    ) {}

    public function index(Request $request, Post $post): JsonResponse
    {
        $viewer = $request->user();
        $this->authorizeView($request, $post);

        $comments = $post->comments()->with('user');
        CommentOrder::apply($comments, $request->query('sort'));
        $comments = $comments->limit(200)->get();
        $liked = Like::query()
            ->where('user_id', $viewer->id)
            ->where('likeable_type', (new Comment)->getMorphClass())
            ->whereIn('likeable_id', $comments->modelKeys())
            ->pluck('likeable_id')
            ->flip();

        $canPin = $viewer->id === $post->author_id || $viewer->isStaff();

        return response()->json([
            'comments' => $comments->map(fn (Comment $c) => $this->presenter->comment($c, $viewer, $liked->has($c->id), $canPin))->values(),
        ]);
    }

    public function store(Request $request, Post $post): JsonResponse
    {
        $user = $request->user();
        $this->authorizeView($request, $post);
        abort_unless($post->comments_enabled, 403, 'Коментарі вимкнено.');

        $maxKb = (int) app(SiteSettings::class)->get('max_upload_mb') * 1024;
        $data = $request->validate([
            'body' => ['nullable', 'string', 'max:2000', 'required_without_all:sticker,image'],
            'parent_id' => ['nullable', 'integer'],
            'spoiler' => ['sometimes', 'boolean'],
            'sticker' => ['nullable', 'string', Rule::in(array_keys(Stickers::ITEMS))],
            'image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp,gif', 'max:'.$maxKb],
        ], ['image.max' => 'Картинка завелика: до '.intdiv($maxKb, 1024).' МБ.']);
        if ($request->hasFile('image')) {
            app(Plugins::class)->ensure('comment_images');
        }

        $filter = app(ContentFilter::class);
        $filter->ensureCanPost($user);
        $data['body'] = trim((string) ($data['body'] ?? ''));
        app(CommunityWall::class)->guardComment($post, $user, $data['body']);
        app(SlowMode::class)->guard($post, $user);
        $original = $data['body'];
        if ($data['body'] !== '') {
            $data['body'] = (string) $filter->clean($data['body']);
        }

        $parentId = isset($data['parent_id'])
            ? $post->comments()->whereKey($data['parent_id'])->value('id')
            : null;

        $file = $request->file('image');
        $image = $file instanceof UploadedFile ? app(ImageStorage::class)->store($file, 'comments', 1600) : null;

        $comment = DB::transaction(function () use ($post, $user, $data, $parentId, $image) {
            $comment = $post->comments()->create([
                'user_id' => $user->id,
                'parent_id' => $parentId,
                'body' => $data['body'],
                'spoiler' => (bool) ($data['spoiler'] ?? false),
                'sticker' => $data['sticker'] ?? null,
                'image_path' => $image['path'] ?? null,
                'image_width' => $image['width'] ?? null,
                'image_height' => $image['height'] ?? null,
            ]);
            $post->increment('comments_count');

            return $comment;
        });

        app(ToxicComments::class)->check($comment, $original);
        if ($image !== null && app(NsfwCheck::class)->configured()) {
            CheckImage::dispatch('comment_image', $comment->id);
        }
        app(SlowMode::class)->afterComment($post);

        if ($post->author_id !== $user->id && $comment->hidden_at === null) {
            $excerpt = $comment->spoiler ? 'Спойлер' : $this->excerpt($comment);
            // Кілька коментарів до того самого запису — одне сповіщення «N людей прокоментували».
            app(ReactionDigest::class)->record($post->author, new PostInteraction(PostInteraction::COMMENT, $user, $post, $excerpt));
        }
        if ($comment->hidden_at === null) {
            app(PostCoauthors::class)->tell($post, new PostInteraction(PostInteraction::COMMENT, $user, $post, $comment->spoiler ? 'Спойлер' : $this->excerpt($comment)));
        }

        // Людині, якій відповіли, — окреме сповіщення; автор запису вже отримав своє, згаданому через @ прийде згадка.
        $parent = $parentId === null ? null : Comment::query()->with('user')->whereKey($parentId)->first();
        if ($parent && $comment->hidden_at === null && ! in_array($parent->user_id, [$user->id, $post->author_id, $post->coauthor_id], true)
            && ! app(Mentions::class)->people($comment->body, $user)->contains('id', $parent->user_id)
            && ! UserBlock::between($parent->user, $user)) {
            $excerpt = $comment->spoiler ? 'Спойлер' : $this->excerpt($comment);
            $parent->user->notify(new PostInteraction(PostInteraction::REPLY, $user, $post, $excerpt));
        }

        app(Mentions::class)->notify($user, $comment->body, route('posts.show', $post, absolute: false));

        return response()->json([
            'comment' => $this->presenter->comment($comment->load('user'), $user, false, $user->id === $post->author_id || $user->isStaff()),
            'comments_count' => $post->fresh()->comments_count,
            'slow_mode' => app(SlowMode::class)->card($post->fresh()),
        ], 201);
    }

    private function excerpt(Comment $comment): ?string
    {
        return match (true) {
            $comment->body !== '' => Str::limit($comment->body, 80),
            $comment->image_path !== null => 'Фотографія',
            default => Stickers::emoji($comment->sticker),
        };
    }

    /** Повільний режим коментарів запису: автор запису або персонал. */
    public function slowMode(Request $request, Post $post): JsonResponse
    {
        $user = $request->user();
        abort_unless($post->author_id === $user->id || $user->isStaff(), 403);
        $data = $request->validate([
            'seconds' => ['required', 'integer', Rule::in(SlowMode::CHOICES)],
            'minutes' => ['nullable', 'integer', 'min:10', 'max:10080'],
        ]);
        $slow = app(SlowMode::class);
        $slow->set($post, $user, (int) $data['seconds'], (int) ($data['minutes'] ?? 60));

        return response()->json(['slow_mode' => $slow->card($post->fresh())]);
    }

    /** Приховати або повернути коментар: автор запису (до свого запису) чи персонал. */
    public function visibility(Request $request, Comment $comment): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate(['hidden' => ['required', 'boolean']]);
        $comment->loadMissing('post');
        $owner = $comment->post instanceof Post && $comment->post->author_id === $user->id;
        abort_unless($owner || $user->isStaff(), 403);
        $toxic = app(ToxicComments::class);
        $data['hidden'] ? $toxic->hideManually($comment, $user) : $toxic->restore($comment, $user);

        return response()->json(['comment' => $this->presenter->comment($comment->fresh('user'), $user, false, $owner || $user->isStaff())]);
    }

    public function pin(Request $request, Comment $comment): JsonResponse
    {
        $user = $request->user();
        $comment->loadMissing('post', 'movie');
        abort_unless($comment->parent_id === null, 422, 'Закріпити можна лише коментар, не відповідь.');

        if ($comment->post_id !== null) {
            $post = $comment->post;
            abort_unless($post instanceof Post, 404);
            $this->authorizeView($request, $post);
            abort_unless($post->author_id === $user->id || $user->isStaff(), 403);
            if (! $comment->is_pinned) {
                Comment::query()->where('post_id', $post->id)->where('is_pinned', true)->update(['is_pinned' => false]);
            }
        } elseif ($comment->movie_id !== null) {
            abort_unless($comment->movie instanceof Movie, 404);
            abort_unless($user->isStaff(), 403);
            if (! $comment->is_pinned) {
                Comment::query()->where('movie_id', $comment->movie_id)->where('is_pinned', true)->update(['is_pinned' => false]);
            }
        } else {
            abort(404);
        }

        $comment->update(['is_pinned' => ! $comment->is_pinned]);

        return response()->json(['id' => $comment->id, 'is_pinned' => $comment->is_pinned]);
    }

    public function destroy(Request $request, Comment $comment): JsonResponse
    {
        $user = $request->user();
        $subject = $comment->post ?? $comment->photo ?? $comment->movie;
        $ownsSubject = match (true) {
            $subject instanceof Post => $subject->wall_type === $user->getMorphClass() && $subject->wall_id === $user->id,
            $subject instanceof Photo => $subject->user_id === $user->id || $this->photos->canManage($subject->album, $user),
            default => false,
        };

        abort_unless($comment->user_id === $user->id || $ownsSubject || $user->isStaff(), 403);

        DB::transaction(function () use ($comment, $subject) {
            $comment->delete();
            $subject?->decrement('comments_count');
        });

        return response()->json(['comments_count' => $subject?->fresh()->comments_count ?? 0, 'undo' => app(Undo::class)->remember($user, Undo::COMMENT, $comment->id)]);
    }

    public function like(Request $request, Comment $comment): JsonResponse
    {
        $user = $request->user();
        if ($comment->photo_id !== null) {
            abort_unless($comment->photo && $this->photos->canView($comment->photo->album, $user), 404);
        } elseif ($comment->movie_id !== null) {
            abort_unless($comment->movie instanceof Movie && ($comment->movie->is_published || $user->isStaff()), 404);
        } else {
            // Допис могли видалити, поки коментар ще на екрані.
            abort_unless($comment->post instanceof Post, 404);
            $this->authorizeView($request, $comment->post);
        }

        $liked = DB::transaction(function () use ($user, $comment) {
            $deleted = Like::query()
                ->where('user_id', $user->id)
                ->where('likeable_type', $comment->getMorphClass())
                ->where('likeable_id', $comment->id)
                ->delete();

            if ($deleted) {
                $comment->decrement('likes_count');

                return false;
            }

            Like::query()->create([
                'user_id' => $user->id,
                'likeable_type' => $comment->getMorphClass(),
                'likeable_id' => $comment->id,
            ]);
            $comment->increment('likes_count');

            return true;
        });

        return response()->json(['liked' => $liked, 'likes_count' => $comment->fresh()->likes_count]);
    }

    private function authorizeView(Request $request, Post $post): void
    {
        $viewer = $request->user();
        $visible = Post::query()
            ->whereKey($post->id)
            ->visibleTo($viewer, $this->friendships->friendIds($viewer))
            ->exists();

        abort_unless($visible, 404);
    }
}
