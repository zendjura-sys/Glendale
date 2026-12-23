<?php

namespace App\Services\Moments;

use App\Models\Moment;
use App\Models\User;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

/**
 * Файли власних кліпів. Відкриті для всіх лежать на публічному диску; приховані («Друзі», «Лише я») —
 * на закритому й віддаються лише за тимчасовим посиланням, виданим конкретній людині. Під час кожного
 * запиту перевіряємо, чи вона досі має бачити кліп.
 */
class MomentFiles
{
    public const KINDS = ['video', 'vertical', 'poster'];

    /** Скільки годин діє посилання (адреса стала протягом години, щоб відео не перезапускалося). */
    private const HOURS = 6;

    public static function hidden(Moment $moment): bool
    {
        return $moment->visibility !== Moment::VISIBLE_ALL;
    }

    /** Де файли кліпу мають лежати зараз. */
    public function disk(Moment $moment): Filesystem
    {
        return Storage::disk(self::hidden($moment) ? 'local' : 'public');
    }

    /** Шлях файлу в сховищі; null — файлу немає або він не наш (кадр YouTube, кліп Twitch). */
    public function path(Moment $moment, string $kind): ?string
    {
        if ($kind === 'poster') {
            $url = (string) ($moment->getAttributes()['thumbnail'] ?? '');

            return preg_match('#/storage/(moments/[A-Za-z0-9._/-]+)$#', $url, $m) && ! str_contains($m[1], '..') ? $m[1] : null;
        }

        return $kind === 'vertical' ? $moment->vertical_path : $moment->video_path;
    }

    /** Повний шлях до файлу, хоч би на якому диску він лежав. */
    public function locate(Moment $moment, string $kind): ?string
    {
        $path = $this->path($moment, $kind);
        foreach ($path === null ? [] : ['local', 'public'] as $disk) {
            if (Storage::disk($disk)->exists($path)) {
                return Storage::disk($disk)->path($path);
            }
        }

        return null;
    }

    /** Адреса файлу для того, хто зараз дивиться: публічна або особиста тимчасова. */
    public function url(Moment $moment, string $kind): ?string
    {
        $path = $this->path($moment, $kind);
        if ($path === null) {
            return null;
        }
        if (! self::hidden($moment)) {
            return Storage::disk('public')->url($path);
        }
        $viewer = auth()->id();
        if ($viewer === null) {
            return null;
        }

        return url(URL::temporarySignedRoute('moments.file', now()->startOfHour()->addHours(self::HOURS), [
            'moment' => $moment->id, 'kind' => $kind, 'u' => $viewer,
        ], absolute: false));
    }

    /** Перенести файли туди, де їм місце за видимістю. Повертає, скільки перенесено. */
    public function sync(Moment $moment): int
    {
        return DB::transaction(function () use ($moment) {
            // Видимість могла змінитися, поки кліп оброблявся: беремо свіжу й тримаємо рядок до кінця перенесення.
            $fresh = Moment::query()->lockForUpdate()->find($moment->id);
            if ($fresh === null) {
                return 0;
            }
            $from = Storage::disk(self::hidden($fresh) ? 'public' : 'local');
            $to = $this->disk($fresh);
            $moved = 0;
            foreach (self::KINDS as $kind) {
                $path = $this->path($fresh, $kind);
                if ($path === null || ! $from->exists($path)) {
                    continue;
                }
                $stream = $from->readStream($path);
                if ($stream === null || ! $to->writeStream($path, $stream)) {
                    throw new \RuntimeException("Не вдалося перенести файл кліпу {$fresh->id}.");
                }
                if (is_resource($stream)) {
                    fclose($stream);
                }
                $from->delete($path);
                $moved++;
            }

            return $moved;
        });
    }

    /** Прибрати файли разом із кліпом. */
    public function delete(Moment $moment): void
    {
        foreach (self::KINDS as $kind) {
            $path = $this->path($moment, $kind);
            if ($path !== null) {
                Storage::disk('public')->delete($path);
                Storage::disk('local')->delete($path);
            }
        }
    }

    public function allowed(Moment $moment, int $userId): bool
    {
        $viewer = User::query()->find($userId);

        return $viewer !== null && ! $viewer->isBanned() && ! $viewer->isFrozen()
            && Moment::query()->whereKey($moment->id)->visibleTo($viewer)->exists();
    }
}
