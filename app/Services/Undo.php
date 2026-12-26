<?php

namespace App\Services;

use App\Models\Comment;
use App\Models\User;
use App\Services\Account\Trash;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * «Повернути» замість «Ви впевнені?» (T22). Видалення відбувається одразу, тож закрита сторінка нічого
 * не губить; протягом хвилини той самий, хто видалив, може повернути. Чуже видалення (модератора) — ні.
 * Свої записи й фото після цього ще лежать у кошику (App\Services\Account\Trash).
 */
class Undo
{
    public const POST = 'post';

    public const COMMENT = 'comment';

    public const PHOTO = 'photo';

    public const KINDS = [self::POST, self::COMMENT, self::PHOTO];

    /** Напис видно 5 секунд; запас — на повільний зв’язок. */
    private const SECONDS = 60;

    public function __construct(private readonly Trash $trash) {}

    /** @return array{kind: string, id: int} */
    public function remember(User $user, string $kind, int $id): array
    {
        Cache::put($this->key($user, $kind, $id), 1, self::SECONDS);
        $this->trash->put($user, $kind, $id);

        return ['kind' => $kind, 'id' => $id];
    }

    public function restore(User $user, string $kind, int $id): void
    {
        abort_if(Cache::pull($this->key($user, $kind, $id)) === null, 410, 'Повернути вже не можна.');
        DB::transaction(function () use ($kind, $id): void {
            if ($kind !== self::COMMENT) {
                $this->trash->revive($kind, $id);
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
