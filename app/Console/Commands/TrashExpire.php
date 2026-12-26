<?php

namespace App\Console\Commands;

use App\Services\Account\Trash;
use Illuminate\Console\Command;

class TrashExpire extends Command
{
    protected $signature = 'trash:expire';

    protected $description = 'Прибрати з кошиків те, що пролежало 30 днів';

    public function handle(Trash $trash): int
    {
        $count = $trash->expire();
        if ($count > 0) {
            $this->info("Прибрано назавжди: {$count}");
        }

        return self::SUCCESS;
    }
}
