<?php

namespace App\Console\Commands;

use App\Services\Events\HolidayCalendar;
use Illuminate\Console\Command;

/** Щодня: події свят із календаря (лише додає) і зняття тимчасових бейджів, що скінчилися. */
class SiteEventsCalendar extends Command
{
    protected $signature = 'site-events:calendar';

    protected $description = 'Створює події свят (Новий рік, Гелловін, річниця) і знімає прострочені тимчасові бейджі';

    public function handle(HolidayCalendar $calendar): int
    {
        $created = $calendar->sync();
        $removed = $calendar->unequipExpired();
        $this->info('Створено подій: '.count($created).($created ? ' ('.implode(', ', $created).')' : '').'. Знято бейджів: '.$removed.'.');

        return self::SUCCESS;
    }
}
