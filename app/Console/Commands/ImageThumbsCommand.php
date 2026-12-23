<?php

namespace App\Console\Commands;

use App\Services\Media\ImageThumbs;
use Illuminate\Console\Command;

class ImageThumbsCommand extends Command
{
    protected $signature = 'images:thumbs {--limit=1500 : Скільки старих картинок обробити за раз}';

    protected $description = 'Легкі копії картинок: зробити відсутні й прибрати зайві';

    public function handle(ImageThumbs $thumbs): int
    {
        $removed = $thumbs->prune();
        $made = $thumbs->backfill((int) $this->option('limit'));
        $this->info("Зроблено для {$made} картинок, прибрано зайвих копій: {$removed}.");

        return self::SUCCESS;
    }
}
