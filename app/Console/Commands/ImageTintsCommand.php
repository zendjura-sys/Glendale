<?php

namespace App\Console\Commands;

use App\Services\Media\ImageTint;
use Illuminate\Console\Command;

class ImageTintsCommand extends Command
{
    protected $signature = 'images:tints {--limit=1000 : Скільки старих фото обробити за раз}';

    protected $description = 'Колірні плями для старих фото: їх видно, доки фото вантажиться';

    public function handle(ImageTint $tint): int
    {
        $this->info('Оброблено фото: '.$tint->backfill((int) $this->option('limit')).'.');

        return self::SUCCESS;
    }
}
