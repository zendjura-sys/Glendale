<?php

namespace App\Services\Uploads;

use App\Models\User;
use Illuminate\Filesystem\Filesystem;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Великі файли частинами. Зв’язок обірвався — клієнт питає, скільки вже дійшло, і надсилає решту, а не все
 * спочатку. Готовий файл підставляється у звичайний запит полем `_upload[поле]`, тож контролери нічого не знають.
 *
 * Частини лежать у закритій теці storage/app/private/uploads/{id людини}; забуті прибираються за добу.
 */
class ResumableUploads
{
    /** Розмір частини. Невелика частина втрачає менше на слабкому інтернеті. */
    public const CHUNK = 4 * 1024 * 1024;

    private const KEEP_HOURS = 24;

    /** Незавершених файлів і їхнього обсягу на людину. */
    private const MAX_FILES = 40;

    private const MAX_USER_BYTES = 3 * 1024 * 1024 * 1024;

    private const MAX_FILE_BYTES = 1024 * 1024 * 1024;

    public function __construct(private readonly Filesystem $files) {}

    /** @return array{id: string, received: int, chunk: int} */
    public function start(User $user, string $name, int $size): array
    {
        if ($size < 1 || $size > self::MAX_FILE_BYTES) {
            throw ValidationException::withMessages(['size' => 'Файл завеликий.']);
        }
        $dir = $this->dir($user);
        $this->files->ensureDirectoryExists($dir);
        $all = glob($dir.'/*.json') ?: [];
        $bytes = array_sum(array_map(fn (string $f) => (int) ($this->meta($f)['size'] ?? 0), $all));
        if (count($all) >= self::MAX_FILES || $bytes + $size > self::MAX_USER_BYTES) {
            throw ValidationException::withMessages(['size' => 'Забагато незавершених завантажень. Спробуйте трохи згодом.']);
        }
        $id = strtolower((string) Str::uuid());
        $this->files->put($dir.'/'.$id.'.part', '');
        $this->files->put($dir.'/'.$id.'.json', (string) json_encode(['name' => $this->safeName($name), 'size' => $size]));

        return ['id' => $id, 'received' => 0, 'chunk' => self::CHUNK];
    }

    /** Скільки байтів уже є; null — такого завантаження немає. */
    public function received(User $user, string $id): ?int
    {
        $part = $this->part($user, $id);
        clearstatcache(true, $part);

        return is_file($part) ? (int) filesize($part) : null;
    }

    /**
     * Дописує частину. Приймаємо лише ту, що починається там, де файл закінчився: повтор після обриву
     * не зіпсує файл — клієнт отримує справжнє місце й продовжує з нього.
     *
     * @param  resource  $body
     * @return array{received: int, accepted: bool}|null
     */
    public function append(User $user, string $id, int $offset, $body): ?array
    {
        $part = $this->part($user, $id);
        if (! is_file($part)) {
            return null;
        }
        $size = (int) ($this->meta($this->dir($user).'/'.$id.'.json')['size'] ?? 0);
        $file = fopen($part, 'r+b');
        if ($file === false) {
            return null;
        }
        try {
            flock($file, LOCK_EX);
            fseek($file, 0, SEEK_END);
            $now = (int) ftell($file);
            if ($offset !== $now) {
                return ['received' => $now, 'accepted' => false];
            }
            // Рівно до заявленого розміру: зайве не пишемо.
            $written = (int) stream_copy_to_stream($body, $file, min(self::CHUNK, $size - $now));
            fflush($file);

            return ['received' => $now + $written, 'accepted' => true];
        } finally {
            flock($file, LOCK_UN);
            fclose($file);
        }
    }

    public function forget(User $user, string $id): void
    {
        if ($this->valid($id)) {
            $this->files->delete([$this->part($user, $id), $this->dir($user).'/'.$id.'.json']);
        }
    }

    /**
     * Підставляє готові файли в запит.
     *
     * @return list<string> використані завантаження
     */
    public function attach(Request $request): array
    {
        $wanted = $request->input('_upload');
        $user = $request->user();
        if (! is_array($wanted) || ! $user instanceof User) {
            return [];
        }
        $used = [];
        $files = $request->files->all();
        foreach ($wanted as $field => $ids) {
            if (! is_string($field) || preg_match('/^[a-z][a-z0-9_]{0,40}$/i', $field) !== 1) {
                continue;
            }
            foreach (array_slice((array) $ids, 0, self::MAX_FILES, true) as $place => $id) {
                $file = is_string($id) ? $this->file($user, $id) : null;
                if ($file === null) {
                    throw ValidationException::withMessages([$field => 'Файл не догрузився. Завантажте ще раз.']);
                }
                if (is_array($ids)) {
                    $files[$field] = is_array($files[$field] ?? null) ? $files[$field] : [];
                    $files[$field][(int) $place] = $file;
                    ksort($files[$field]);
                } else {
                    $files[$field] = $file;
                }
                $used[] = $id;
            }
        }
        $request->files->replace($files);
        // Laravel запам’ятовує перелік файлів, якщо хтось уже читав запит, — читаємо заново.
        (function (): void {
            $this->convertedFiles = null;
        })->call($request);
        $request->request->remove('_upload');
        $request->json()->remove('_upload');

        return $used;
    }

    /** Прибирає забуті частини. */
    public function prune(): int
    {
        $count = 0;
        clearstatcache();
        foreach (glob($this->root().'/*/*') ?: [] as $path) {
            if (is_file($path) && filemtime($path) < now()->subHours(self::KEEP_HOURS)->getTimestamp()) {
                $this->files->delete($path);
                $count++;
            }
        }

        return $count;
    }

    private function file(User $user, string $id): ?UploadedFile
    {
        $received = $this->received($user, $id);
        $meta = $this->valid($id) ? $this->meta($this->dir($user).'/'.$id.'.json') : [];
        if ($received === null || $received === 0 || $received !== ($meta['size'] ?? null)) {
            return null;
        }

        // test: true — файл прийшов частинами, а не через $_FILES; тип усе одно перевіряється за вмістом.
        return new UploadedFile($this->part($user, $id), (string) ($meta['name'] ?? 'file'), null, null, true);
    }

    /** @return array{name?: string, size?: int} */
    private function meta(string $path): array
    {
        $data = is_file($path) ? json_decode((string) file_get_contents($path), true) : null;

        return is_array($data) ? ['name' => (string) ($data['name'] ?? 'file'), 'size' => (int) ($data['size'] ?? 0)] : [];
    }

    private function safeName(string $name): string
    {
        $name = trim((string) preg_replace('/[\x00-\x1f\/\\\\]+/u', '', $name));

        return $name === '' ? 'file' : mb_substr($name, -180);
    }

    private function valid(string $id): bool
    {
        return preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/', $id) === 1;
    }

    private function part(User $user, string $id): string
    {
        return $this->dir($user).'/'.($this->valid($id) ? $id : 'none').'.part';
    }

    private function dir(User $user): string
    {
        return $this->root().'/'.$user->id;
    }

    private function root(): string
    {
        return storage_path(app()->runningUnitTests() ? 'framework/testing/uploads' : 'app/private/uploads');
    }
}
