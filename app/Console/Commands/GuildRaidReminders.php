<?php

namespace App\Console\Commands;

use App\Services\Clans\GuildRaids;
use Illuminate\Console\Command;

/** Нагадує записаним на рейд гільдії за годину до старту. */
class GuildRaidReminders extends Command
{
    protected $signature = 'guilds:raid-reminders';

    protected $description = 'Нагадати учасникам рейдів гільдій про старт';

    public function handle(GuildRaids $raids): int
    {
        $count = $raids->remind();
        if ($count > 0) {
            $this->info("Нагадано про рейдів: {$count}");
        }

        return self::SUCCESS;
    }
}
