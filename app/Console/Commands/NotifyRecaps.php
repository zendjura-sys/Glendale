<?php

namespace App\Console\Commands;

use App\Services\Notify\Recaps;
use Illuminate\Console\Command;

/** Розсилки «Повернення»: зведення, «Що пропустили», «Цього дня», «Мій тиждень», капсули часу. */
class NotifyRecaps extends Command
{
    protected $signature = 'notify:recaps {kind : digest|missed|memories|week|capsules}';

    protected $description = 'Надіслати підсумкові сповіщення обраного виду';

    public function handle(Recaps $recaps): int
    {
        $sent = match ($this->argument('kind')) {
            'digest' => $recaps->digest(),
            'missed' => $recaps->missed(),
            'memories' => $recaps->memories(),
            'week' => $recaps->week(),
            'capsules' => $recaps->capsules(),
            default => null,
        };
        if ($sent === null) {
            $this->error('Невідомий вид');

            return self::FAILURE;
        }
        $this->info("Надіслано: {$sent}");

        return self::SUCCESS;
    }
}
