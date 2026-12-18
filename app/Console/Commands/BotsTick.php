<?php

namespace App\Console\Commands;

use App\Models\BotInteraction;
use App\Services\Bots\BotBuilder;
use Illuminate\Console\Command;

/**
 * Щохвилини: пости за розкладом ботів з конструктора (Dev Pro) і прибирання прострочених взаємодій.
 */
class BotsTick extends Command
{
    protected $signature = 'bots:tick';

    protected $description = 'Розклад постів ботів з конструктора й прибирання старих взаємодій';

    public function handle(BotBuilder $builder): int
    {
        $sent = $builder->runSchedule();
        BotInteraction::query()->where('expires_at', '<', now()->subDay())->limit(1000)->delete();
        $this->info("Постів за розкладом: {$sent}");

        return self::SUCCESS;
    }
}
