<?php

namespace App\Services\Voice;

use App\Models\User;
use App\Models\VoiceRoom;
use App\Models\VoiceSound;
use App\Services\Music\AudioProbe;
use App\Support\Plugins\Plugins;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Свій звук входу в голосову кімнату. Посилання їде в метаданих токена LiveKit: сайт, застосунок і ПК грають його,
 * щойно людина з’явилася, без окремого запиту. Підмінити чуже посилання клієнт не може — токен підписує сервер.
 */
class JoinSounds
{
    /** Власник рядка voice_sounds: такий звук не потрапляє на звукову панель. */
    public const OWNER = 'join';

    public const OWN = 'own';

    public const MAX_SECONDS = 2;

    /** Людина виходить і заходить — звук чути не частіше, ніж раз на стільки секунд. */
    private const EVERY_SECONDS = 60;

    public function __construct(private readonly Plugins $plugins, private readonly AudioProbe $audio) {}

    /** @return array{choice: string|null, own: array{id: int, url: string}|null, sounds: list<array{id: string, name: string, emoji: string, url: string}>, can_upload: bool} */
    public function state(User $user): array
    {
        $own = $this->own($user);
        $choice = $user->pref('voice_join_sound');

        return [
            'choice' => $choice === self::OWN && $own === null ? null : $choice,
            'own' => $own ? ['id' => $own->id, 'url' => $this->url($own)] : null,
            'sounds' => array_values(array_map(fn (string $k, array $v) => ['id' => $k, 'name' => $v[0], 'emoji' => $v[1], 'url' => url("/sounds/join/{$k}.mp3")], array_keys(RoomLive::BUILTIN), RoomLive::BUILTIN)),
            'can_upload' => $this->audio->available(),
        ];
    }

    public function choose(User $user, ?string $choice): void
    {
        $this->plugins->ensure('voice_join_sound');
        abort_if($choice === self::OWN && $this->own($user) === null, 422, 'Спершу додайте свій звук.');
        $user->mergePref(['voice_join_sound' => $choice]);
    }

    /** Свій звук: обрізаємо до двох секунд і вирівнюємо гучність, тож крикнути на всю кімнату не вийде. */
    public function upload(User $user, UploadedFile $file): VoiceSound
    {
        $this->plugins->ensure('voice_join_sound');
        $path = 'voice-sounds/join-'.Str::random(24).'.mp3';
        $temp = (string) tempnam(sys_get_temp_dir(), 'join').'.mp3';
        try {
            abort_unless($this->audio->shortClip((string) $file->getRealPath(), $temp, self::MAX_SECONDS), 422, 'Не вдалося прочитати звук. Спробуйте інший файл.');
            Storage::disk('public')->put($path, (string) file_get_contents($temp));
        } finally {
            @unlink($temp);
            @unlink(substr($temp, 0, -4));
        }
        $old = $this->own($user);
        $sound = VoiceSound::query()->create(['user_id' => $user->id, 'owner_type' => self::OWNER, 'owner_id' => $user->id, 'name' => 'Звук входу', 'path' => $path]);
        if ($old !== null) {
            $this->delete($old);
        }
        $user->mergePref(['voice_join_sound' => self::OWN]);

        return $sound;
    }

    public function deleteOwn(User $user): void
    {
        $own = $this->own($user);
        if ($own !== null) {
            $this->delete($own);
        }
        if ($user->pref('voice_join_sound') === self::OWN) {
            $user->mergePref(['voice_join_sound' => null]);
        }
    }

    public function delete(VoiceSound $sound): void
    {
        Storage::disk('public')->delete($sound->path);
        $sound->delete();
    }

    /**
     * Що почує кімната, коли людина зайде. Null — нічого: не вибрано, тиха кімната, вимкнено керівником
     * або людина щойно вже заходила.
     */
    public function announce(User $user, VoiceRoom $room): ?string
    {
        if ($room->is_quiet || $room->join_sounds_off || ! $this->plugins->on('voice_join_sound')) {
            return null;
        }
        $choice = $user->pref('voice_join_sound');
        $url = match (true) {
            $choice === self::OWN => ($own = $this->own($user)) ? $this->url($own) : null,
            is_string($choice) && isset(RoomLive::BUILTIN[$choice]) => url("/sounds/join/{$choice}.mp3"),
            default => null,
        };

        return $url !== null && RateLimiter::attempt('voice-join-sound:'.$user->id, 1, fn () => true, self::EVERY_SECONDS) ? $url : null;
    }

    /**
     * Свої (не з набору) звуки людей, на які можна поскаржитися: людина => звук.
     *
     * @param  list<int>  $users
     * @return array<int, int>
     */
    public function reportable(array $users): array
    {
        return $users === [] ? [] : VoiceSound::query()->where('owner_type', self::OWNER)->whereIn('owner_id', $users)->pluck('id', 'owner_id')->all();
    }

    private function own(User $user): ?VoiceSound
    {
        return VoiceSound::query()->where('owner_type', self::OWNER)->where('owner_id', $user->id)->latest('id')->first();
    }

    private function url(VoiceSound $sound): string
    {
        return url(Storage::disk('public')->url($sound->path));
    }
}
