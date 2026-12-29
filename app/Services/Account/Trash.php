<?php

namespace App\Services\Account;

use App\Models\Community;
use App\Models\Like;
use App\Models\Photo;
use App\Models\Post;
use App\Models\TrashItem;
use App\Models\User;
use App\Services\Media\ImageThumbs;
use App\Services\Photos\PhotoSignature;
use App\Services\Undo;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Кошик: свої видалені записи й фото чекають DAYS днів, їх можна повернути разом із коментарями й
 * реакціями. Видалене лишається під м’яким видаленням, тож ніде на сайті його не видно. Чуже
 * видалення (модератора, власника стіни) сюди не потрапляє — інакше рішення можна було б скасувати.
 */
class Trash
{
    public const DAYS = 30;

    public const KINDS = [Undo::POST, Undo::PHOTO];

    private const LIST_LIMIT = 200;

    public function __construct(private readonly ImageThumbs $thumbs) {}

    public function put(User $user, string $kind, int $id): void
    {
        $owner = match ($kind) {
            Undo::POST => Post::onlyTrashed()->whereKey($id)->value('author_id'),
            Undo::PHOTO => Photo::onlyTrashed()->whereKey($id)->value('user_id'),
            default => null,
        };
        if ((int) $owner === $user->id) {
            TrashItem::query()->updateOrCreate(['kind' => $kind, 'item_id' => $id], ['user_id' => $user->id, 'created_at' => now()]);
        }
    }

    /** @return list<array<string, mixed>> */
    public function list(User $user): array
    {
        $items = TrashItem::query()->where('user_id', $user->id)->latest('id')->limit(self::LIST_LIMIT)->get();
        $posts = Post::onlyTrashed()->with('attachments')->whereKey($items->where('kind', Undo::POST)->pluck('item_id'))->get()->keyBy('id');
        $photos = Photo::onlyTrashed()->with('album')->whereKey($items->where('kind', Undo::PHOTO)->pluck('item_id'))->get()->keyBy('id');

        return array_values($items->map(function (TrashItem $item) use ($posts, $photos): ?array {
            $post = $item->kind === Undo::POST ? $posts->get($item->item_id) : null;
            $photo = $item->kind === Undo::PHOTO ? $photos->get($item->item_id) : null;
            $model = $post ?? $photo;
            if ($model === null) {
                return null;
            }
            $image = $post?->attachments->firstWhere('type', 'image');

            return [
                'kind' => $item->kind,
                'id' => $item->item_id,
                'title' => $post ? Str::limit(trim((string) $post->body), 160) : (string) ($photo->caption ?? ''),
                'place' => $photo?->album?->title,
                'image' => $photo->url ?? $image?->url,
                'comments_count' => $model->comments_count,
                'likes_count' => $model->likes_count,
                'deleted_at' => $item->created_at->toIso8601String(),
                'days_left' => max(1, (int) ceil(now()->diffInDays($item->created_at->addDays(self::DAYS), false))),
            ];
        })->filter()->all());
    }

    public function restore(User $user, string $kind, int $id): void
    {
        $this->own($user, $kind, $id);
        if ($kind === Undo::POST) {
            $post = Post::onlyTrashed()->findOrFail($id);
            $community = $post->wall_type === (new Community)->getMorphClass() ? Community::query()->find($post->wall_id) : null;
            abort_if($post->wall_type === (new Community)->getMorphClass() && (! $community || ! $community->memberships()->where('user_id', $user->id)->exists()), 422, 'Цей запис був у спільноті, де вас уже немає.');
        } else {
            abort_if(Photo::onlyTrashed()->findOrFail($id)->album()->doesntExist(), 422, 'Альбому цього фото вже немає.');
        }
        DB::transaction(fn () => $this->revive($kind, $id));
    }

    /** Повертає сам запис чи фото — і для кошика, і для «Повернути» одразу після видалення. */
    public function revive(string $kind, int $id): void
    {
        if ($kind === Undo::POST) {
            Post::onlyTrashed()->findOrFail($id)->restore();
        } else {
            $photo = Photo::onlyTrashed()->findOrFail($id);
            $photo->restore();
            $photo->album->recount();
        }
        $this->forget($kind, $id);
    }

    public function destroy(User $user, string $kind, int $id): void
    {
        $this->purge($this->own($user, $kind, $id));
    }

    public function empty(User $user): int
    {
        return $this->purgeAll(TrashItem::query()->where('user_id', $user->id)->get());
    }

    /** Строк минув: зникає і запис, і файли. Прибираємо лише те, що людина сама видалила. */
    public function expire(): int
    {
        $done = 0;
        TrashItem::query()->where('created_at', '<=', now()->subDays(self::DAYS))
            ->chunkById(100, function (Collection $items) use (&$done): void {
                $done += $this->purgeAll($items);
            });

        return $done;
    }

    private function own(User $user, string $kind, int $id): TrashItem
    {
        return TrashItem::query()->where('user_id', $user->id)->where('kind', $kind)->where('item_id', $id)->firstOrFail();
    }

    private function forget(string $kind, int $id): void
    {
        TrashItem::query()->where('kind', $kind)->where('item_id', $id)->delete();
    }

    /** @param Collection<int, TrashItem> $items */
    private function purgeAll(Collection $items): int
    {
        foreach ($items as $item) {
            $this->purge($item);
        }

        return $items->count();
    }

    private function purge(TrashItem $item): void
    {
        $post = $item->kind === Undo::POST;
        $model = $post
            ? Post::onlyTrashed()->with('attachments')->find($item->item_id)
            : Photo::onlyTrashed()->find($item->item_id);
        if ($model === null) {
            $item->delete();

            return;
        }
        $paths = $model instanceof Post ? $model->attachments->pluck('path')->all() : [$model->path];
        DB::transaction(function () use ($model, $item): void {
            Like::query()->where('likeable_type', $model->getMorphClass())->where('likeable_id', $model->getKey())->delete();
            $model->forceDelete();
            $item->delete();
        });
        // Файли — після бази, і лише ті, на які більше ніхто не посилається.
        foreach (array_unique($paths) as $path) {
            if (DB::table('post_attachments')->where('path', $path)->exists() || DB::table('photos')->where('path', $path)->exists()) {
                continue;
            }
            rescue(function () use ($path): void {
                Storage::disk('public')->delete($path);
                $this->thumbs->delete($path);
                app(PhotoSignature::class)->forget($path);
            });
        }
    }
}
