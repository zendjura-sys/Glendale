<?php

namespace App\Console\Commands;

use App\Services\Chat\ChatStreaks;
use App\Services\Voice\RoomLive;
use Illuminate\Console\Command;

/** Голос і чати: нагадування про серії, що згорають, і прибирання старих субтитрів. */
class VoiceChatTick extends Command
{
    protected $signature = 'voice:tick {what=purge : purge | streaks}';

    protected $description = 'Нагадування про серії з друзями й прибирання субтитрів голосових кімнат';

    public function handle(ChatStreaks $streaks, RoomLive $live): int
    {
        $count = $this->argument('what') === 'streaks' ? $streaks->remind() : $live->purge();
        $this->info((string) $count);

        return self::SUCCESS;
    }
}
