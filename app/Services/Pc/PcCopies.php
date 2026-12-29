<?php

namespace App\Services\Pc;

use App\Models\PcCopy;
use App\Models\User;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Налаштування ПК-програми, що переїжджають на інший комп’ютер. */
class PcCopies
{
    public const PLUGIN = 'pc_copy';

    /** Стільки комп’ютерів пам’ятаємо; найдавніший поступається новому. */
    public const MAX = 5;

    public const MAX_BYTES = 256 * 1024;

    /** Програма сама цього не надсилає; тут — друга перевірка, щоб ключ ефіру ніколи не ліг у базу. */
    private const FORBIDDEN = ['key', 'password', 'token', 'secret', 'stream_key', 'streamkey', 'rtmp', 'restream', 'url', 'src', 'folder', 'deviceid', 'captureid'];

    /**
     * @return list<array{device: string, platform: string, format: int, data: mixed, updated_at: string|null}>
     */
    public function list(User $user): array
    {
        return array_values(PcCopy::query()->where('user_id', $user->id)->orderByDesc('updated_at')->orderByDesc('id')->get()
            ->map(fn (PcCopy $c) => ['device' => $c->device, 'platform' => $c->platform, 'format' => $c->format, 'data' => json_decode($c->data), 'updated_at' => $c->updated_at?->toIso8601String()])->all());
    }

    /** Розділи копії: інших програма не має. */
    private const PARTS = ['look', 'hotkeys', 'studio'];

    public function save(User $user, string $device, string $platform, int $format, string $json): PcCopy
    {
        $raw = json_decode($json, false, 40);
        if (! $raw instanceof stdClass || array_diff(array_keys(get_object_vars($raw)), self::PARTS) !== []) {
            throw ValidationException::withMessages(['data' => 'Копію не розпізнано.']);
        }
        $data = (string) json_encode(self::clean($raw), JSON_UNESCAPED_UNICODE);
        if (strlen($data) > self::MAX_BYTES) {
            throw ValidationException::withMessages(['data' => 'Налаштувань забагато для копії: приберіть зайві колекції сцен.']);
        }
        $copy = PcCopy::query()->updateOrCreate(['user_id' => $user->id, 'device' => $device], ['platform' => $platform, 'format' => $format, 'data' => $data]);
        $old = PcCopy::query()->where('user_id', $user->id)->whereKeyNot($copy->id)->orderByDesc('updated_at')->orderByDesc('id')->skip(self::MAX - 1)->take(100)->pluck('id');
        if ($old->isNotEmpty()) {
            PcCopy::query()->whereKey($old->all())->delete();
        }

        return $copy;
    }

    private static function clean(mixed $value): mixed
    {
        if (is_array($value)) {
            return array_map(self::clean(...), $value);
        }
        if (! $value instanceof stdClass) {
            return $value;
        }
        $out = new stdClass;
        foreach (get_object_vars($value) as $key => $inner) {
            if (! in_array(mb_strtolower((string) $key), self::FORBIDDEN, true)) {
                $out->{$key} = self::clean($inner);
            }
        }

        return $out;
    }
}
