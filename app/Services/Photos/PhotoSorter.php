<?php

namespace App\Services\Photos;

use App\Models\Game;
use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\User;
use App\Services\Ai\AiAssistant;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Фото без альбомів і ШІ-сортування.
 *  - «Без альбому» (kind=inbox): вільне завантаження без вибору альбому.
 *  - «Розкласти»: фото з «Без альбому» й з ШІ-альбомів (kind=ai) розкладаються за категоріями
 *    (гра — з прив’язки скриншота, решта — ШІ за зображенням; без ШІ — за місяцем зйомки).
 *    Повторний запуск перегруповує всі фото заново; порожні ШІ-альбоми прибираються.
 *  - Свої альбоми людини не чіпаємо: для їхніх фото лише пропонуємо переміщення.
 */
class PhotoSorter
{
    /** Скільки фото за раз відправляти на ШІ-розпізнавання (решта — на наступний запуск). */
    public const AI_BATCH = 60;

    public function __construct(private readonly AiAssistant $ai) {}

    public function inbox(User $user): PhotoAlbum
    {
        $album = PhotoAlbum::query()->whereMorphedTo('owner', $user)->where('kind', PhotoAlbum::KIND_INBOX)->first();
        if ($album !== null) {
            return $album;
        }
        $album = new PhotoAlbum(['title' => 'Без альбому', 'privacy' => PhotoAlbum::PRIVACY_PRIVATE, 'kind' => PhotoAlbum::KIND_INBOX]);
        $album->owner()->associate($user);
        $album->save();

        return $album;
    }

    /**
     * @return array{moved: int, albums: list<array{id: int, title: string, photos_count: int}>, suggestions: list<array{photo_id: int, thumb: string, from: string, to: string}>, pending: int}
     */
    public function sort(User $user): array
    {
        $albums = PhotoAlbum::query()->whereMorphedTo('owner', $user)->get()->keyBy('id');
        $photos = Photo::query()->whereIn('album_id', $albums->keys())->where('user_id', $user->id)->get();
        $games = Game::query()->whereIn('id', $photos->pluck('game_id')->filter()->unique())->pluck('name', 'id');

        $budget = self::AI_BATCH;
        $pending = 0;
        $target = [];
        foreach ($photos as $photo) {
            $category = $this->category($photo, $games->all(), $budget);
            if ($category === null) {
                $pending++;

                continue;
            }
            $target[$photo->id] = $category;
        }

        $moved = 0;
        $suggestions = [];
        $byTitle = $albums->filter(fn (PhotoAlbum $a) => $a->kind === PhotoAlbum::KIND_AI)->keyBy('title');
        DB::transaction(function () use ($user, $photos, $albums, $target, &$byTitle, &$moved, &$suggestions) {
            foreach ($photos as $photo) {
                $category = $target[$photo->id] ?? null;
                $from = $albums[$photo->album_id];
                if ($category === null || ($from->kind === PhotoAlbum::KIND_AI && $from->title === $category)) {
                    continue;
                }
                if ($from->kind === null) {
                    // Свій альбом людини — лише пропозиція, якщо категорія не збігається з назвою.
                    if (mb_strtolower($from->title) !== mb_strtolower($category)) {
                        $suggestions[] = ['photo_id' => $photo->id, 'thumb' => $photo->url, 'from' => $from->title, 'to' => $category];
                    }

                    continue;
                }
                $album = $byTitle[$category] ?? null;
                if ($album === null) {
                    $album = new PhotoAlbum(['title' => $category, 'privacy' => PhotoAlbum::PRIVACY_PRIVATE, 'kind' => PhotoAlbum::KIND_AI]);
                    $album->owner()->associate($user);
                    $album->save();
                    $byTitle[$category] = $album;
                }
                $photo->forceFill(['album_id' => $album->id])->save();
                $moved++;
            }
        });

        $this->recountAll($user);

        $result = PhotoAlbum::query()->whereMorphedTo('owner', $user)->where('kind', PhotoAlbum::KIND_AI)->orderBy('title')->get();

        return [
            'moved' => $moved,
            'albums' => array_values($result->map(fn (PhotoAlbum $a) => ['id' => $a->id, 'title' => $a->title, 'photos_count' => $a->photos_count])->all()),
            'suggestions' => array_slice($suggestions, 0, 100),
            'pending' => $pending,
        ];
    }

    /**
     * Перемістити фото зі своїх альбомів за пропозиціями (людина підтвердила).
     *
     * @param  list<array{photo_id: int, to: string}>  $moves
     */
    public function apply(User $user, array $moves): int
    {
        $count = 0;
        DB::transaction(function () use ($user, $moves, &$count) {
            foreach ($moves as $move) {
                $photo = Photo::query()->whereKey($move['photo_id'])->where('user_id', $user->id)->first();
                if ($photo === null || ! $photo->album?->owner?->is($user)) {
                    continue;
                }
                $album = PhotoAlbum::query()->whereMorphedTo('owner', $user)->where('title', $move['to'])
                    ->whereIn('kind', [PhotoAlbum::KIND_AI])->first()
                    ?? tap(new PhotoAlbum(['title' => $move['to'], 'privacy' => PhotoAlbum::PRIVACY_PRIVATE, 'kind' => PhotoAlbum::KIND_AI]), function (PhotoAlbum $a) use ($user) {
                        $a->owner()->associate($user);
                        $a->save();
                    });
                $photo->forceFill(['album_id' => $album->id])->save();
                $count++;
            }
        });
        $this->recountAll($user);

        return $count;
    }

    /**
     * @param  array<int, string>  $games
     */
    private function category(Photo $photo, array $games, int &$budget): ?string
    {
        if ($photo->game_id !== null && isset($games[$photo->game_id])) {
            return $games[$photo->game_id];
        }
        if ($photo->ai_category !== null) {
            return $photo->ai_category;
        }
        if ($budget > 0) {
            $budget--;
            $category = $this->ai->photoCategory($photo->path, $photo->caption);
            if ($category !== null) {
                $photo->forceFill(['ai_category' => $category])->saveQuietly();

                return $category;
            }
        } else {
            return null;
        }

        // Без ШІ — за місяцем зйомки (завантаження).
        $date = $photo->created_at->copy();
        $date->setLocale('uk');

        return Str::ucfirst($date->isoFormat('MMMM YYYY'));
    }

    private function recountAll(User $user): void
    {
        PhotoAlbum::query()->whereMorphedTo('owner', $user)->get()->each(function (PhotoAlbum $album) {
            $album->recount();
            // Порожній ШІ-альбом прибираємо (фото з нього вже в інших альбомах).
            if ($album->kind === PhotoAlbum::KIND_AI && $album->photos()->count() === 0) {
                $album->delete();
            }
        });
    }
}
