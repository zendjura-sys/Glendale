<?php

namespace App\Console\Commands;

use App\Services\Clans\ClanFollows;
use Illuminate\Console\Command;

/** Нагадує підписникам кіберкоманд про матч ліги за годину до гри. */
class ClanFollowReminders extends Command
{
    protected $signature = 'clans:follow-reminders';

    protected $description = 'Нагадати підписникам команд про матчі, що скоро почнуться';

    public function handle(ClanFollows $follows): int
    {
        $count = $follows->remind();
        if ($count > 0) {
            $this->info("Нагадано про матчів: {$count}");
        }

        return self::SUCCESS;
    }
}
