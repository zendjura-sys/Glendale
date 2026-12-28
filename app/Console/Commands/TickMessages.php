<?php

namespace App\Console\Commands;

use App\Services\Chat\MessageReminders;
use App\Services\Messenger;
use App\Services\Notify\SnoozedNotifications;
use App\Services\Voice\CallPlans;
use Illuminate\Console\Command;

/** Випускає відкладені повідомлення, прибирає ті, що мали зникнути, і нагадує про вибрані й про заплановані дзвінки, повертає відкладені сповіщення. */
class TickMessages extends Command
{
    protected $signature = 'messages:tick';

    protected $description = 'Опублікувати відкладені повідомлення і видалити прострочені';

    public function handle(Messenger $messenger, MessageReminders $reminders, CallPlans $calls, SnoozedNotifications $snoozed): int
    {
        $published = $messenger->publishDue();
        $expired = $messenger->expireDue();
        $reminders->tick();
        $calls->tick();
        $snoozed->tick();
        if ($published > 0) {
            $this->info("Опубліковано повідомлень: {$published}");
        }
        if ($expired > 0) {
            $this->info("Зникло повідомлень: {$expired}");
        }

        return self::SUCCESS;
    }
}
