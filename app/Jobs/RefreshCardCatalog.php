<?php

namespace App\Jobs;

use App\Services\Cards\CardCatalog;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Перезібрати каталог карток. Скільки б змін не сталося за кілька хвилин — збірка одна. */
class RefreshCardCatalog implements ShouldBeUniqueUntilProcessing, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 300;

    public int $uniqueFor = 900;

    public function handle(CardCatalog $catalog): void
    {
        $catalog->rebuild();
    }
}
