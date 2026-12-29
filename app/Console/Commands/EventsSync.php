<?php

namespace App\Console\Commands;

use App\Services\Events\GameEventSync;
use Illuminate\Console\Command;

class EventsSync extends Command
{
    protected $signature = 'events:sync {--games : Сумісність зі старим розкладом}';

    protected $description = 'Підтягує події й виходи ігор з IGDB у календар';

    public function handle(GameEventSync $games): int
    {
        $result = $games->sync();
        $this->info("Ігри: подій {$result['events']}, виходів {$result['releases']}.");

        return self::SUCCESS;
    }
}
