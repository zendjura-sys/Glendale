<?php

namespace App\Services;

use App\Models\Comment;
use App\Models\Photo;
use App\Models\Post;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * «Повернути» замість «Ви впевнені?» (T22). Видалення відбувається одразу, тож закрита сторінка нічого
 * не губить; протягом хвилини той самий, хто видалив, може повернути. Чуже видалення (модератора) — ні.
 */
class Undo
{
    public const POST = 'post';

    public const COMMENT = 'comment';

    public const PHOTO = 'photo';

    public const KINDS = [self::POST, self::COMMENT, self::PHOTO];

    /** Напис видно 5 секунд; запас — на повільний зв’язок. */
    private const SECONDS = 60;

    /** @return array{kind: string, id: int} */
    public function remember(User $user, string $kind, int $id): array
    {
        Cache::put($this->key($user, $kind, $id), 1, self::SECONDS);

        return ['kind' => $kind, 'id' => $id];
    }

    public function restore(User $user, string $kind, int $id): void
    {
        abort_if(Cache::pull($this->key($user, $kind, $id)) === null, 410, 'Повернути вже не можна.');
        DB::transaction(function () use ($kind, $id): void {
            if ($kind === self::POST) {
                Post::onlyTrashed()->findOrFail($id)->restore();
            } elseif ($kind === self::PHOTO) {
                $photo = Photo::onlyTrashed()->findOrFail($id);
                $photo->restore();
                $photo->album?->recount();
            } else {
                $comment = Comment::onlyTrashed()->findOrFail($id);
                $comment->restore();
                ($comment->post ?? $comment->photo ?? $comment->movie)?->increment('comments_count');
            }
        });
    }

    private function key(User $user, string $kind, int $id): string
    {
        return "undo:{$user->id}:{$kind}:{$id}";
    }
}
