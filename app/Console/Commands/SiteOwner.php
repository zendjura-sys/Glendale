<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;

/** Для deploy/update/install.sh: номер адміністратора за ніком. */
class SiteOwner extends Command
{
    protected $signature = 'site:owner {username}';

    protected $description = 'Вивести номер адміністратора за ніком (для встановлення кнопки «Оновити сайт»)';

    public function handle(): int
    {
        $user = User::query()->where('username', mb_strtolower(ltrim((string) $this->argument('username'), '@')))->first();
        if ($user === null || ! $user->isAdmin()) {
            $this->error('Такого адміністратора немає.');

            return self::FAILURE;
        }
        $this->line((string) $user->id);

        return self::SUCCESS;
    }
}
