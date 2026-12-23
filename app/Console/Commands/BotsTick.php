<?php

namespace App\Console\Commands;

use App\Models\BotInteraction;
use App\Services\Bots\BotBuilder;
use App\Services\Bots\BotGateway;
use App\Services\Bots\BotHealth;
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
        if (now()->minute % 5 === 0) {
            app(BotHealth::class)->checkGateway(app(BotGateway::class));
        }
        if (now()->minute === 7) {
            app(BotGateway::class)->prune();
        }
        $this->info("Постів за розкладом: {$sent}");

        return self::SUCCESS;
    }
}
