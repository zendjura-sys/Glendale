<?php

namespace App\Jobs;

use App\Models\User;
use App\Support\SettingsDefaults;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;

/** Своя картинка фону після «Повернути типові»: стираємо, коли скасувати скидання вже не можна. */
class DropOldWallpaper implements ShouldQueue
{
    use Queueable;

    public function __construct(public int $userId, public string $path) {}

    public function handle(SettingsDefaults $defaults): void
    {
        $user = User::query()->find($this->userId);
        // Людина повернула фото або ще може це зробити.
        if ($user !== null && ($user->pref('web_wallpaper') === $this->path || $defaults->remembers($user, $this->path))) {
            return;
        }
        if (str_starts_with($this->path, 'wallpapers/'.$this->userId.'/')) {
            Storage::disk('local')->delete($this->path);
        }
    }
}
