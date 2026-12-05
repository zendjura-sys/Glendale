<?php

namespace App\Console\Commands;

use App\Services\Clans\ClanLeague;
use App\Services\Servers\TournamentFaceit;
use Illuminate\Console\Command;

/** Підтягує результати матчів турнірів і ліги кланів, прив’язаних до кімнат Faceit. */
class FaceitResultsSync extends Command
{
    protected $signature = 'faceit:results';

    protected $description = 'Зарахувати завершені матчі Faceit у турнірах і лізі кланів';

    public function handle(TournamentFaceit $tournaments, ClanLeague $league): int
    {
        $count = $tournaments->tick() + $league->tickFaceit();
        if ($count > 0) {
            $this->info("Зараховано матчів з Faceit: {$count}");
        }

        return self::SUCCESS;
    }
}
