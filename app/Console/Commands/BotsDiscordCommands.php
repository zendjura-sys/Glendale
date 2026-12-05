<?php

namespace App\Console\Commands;

use App\Http\Controllers\Bots\DiscordInteractionsController;
use App\Services\Bots\DiscordApi;
use Illuminate\Console\Command;

/** Реєструє слеш-команди бота в Discord (/panel, /events, /members, /me, /music). */
class BotsDiscordCommands extends Command
{
    protected $signature = 'bots:discord-commands';

    protected $description = 'Зареєструвати слеш-команди бота Discord';

    public function handle(DiscordApi $discord): int
    {
        if (! $discord->configured()) {
            $this->warn('Бот Discord не налаштовано — пропускаю.');

            return self::SUCCESS;
        }
        $commands = [];
        foreach (DiscordInteractionsController::COMMANDS as $name => $command) {
            $commands[] = ['name' => $name, 'description' => $command['description'], 'type' => 1, 'dm_permission' => false]
                + (isset($command['uk']) ? ['name_localizations' => ['uk' => $command['uk']]] : []);
        }
        if (! $discord->registerCommands($commands)) {
            $this->error('Discord не прийняв команди.');

            return self::FAILURE;
        }
        $this->info('Команд зареєстровано: '.count($commands));

        return self::SUCCESS;
    }
}
