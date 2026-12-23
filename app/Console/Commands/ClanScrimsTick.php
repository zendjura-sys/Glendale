<?php

namespace App\Console\Commands;

use App\Services\Clans\ClanScrims;
use Illuminate\Console\Command;

/** Скріми кланів: нагадування за годину, автопідтвердження рахунку, прострочені пропозиції. */
class ClanScrimsTick extends Command
{
    protected $signature = 'clans:scrims';

    protected $description = 'Нагадати про скріми й закрити ті, що чекають надто довго';

    public function handle(ClanScrims $scrims): int
    {
        $this->info('Скрімів оброблено: '.$scrims->tick());

        return self::SUCCESS;
    }
}
