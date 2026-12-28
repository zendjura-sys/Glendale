<?php

namespace App\Jobs;

use App\Services\Antispam\Lookalikes;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Відбиток щойно поставленого аватара — для попередження про двійників. */
class HashAvatar implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 60;

    public function __construct(public int $userId) {}

    public function handle(Lookalikes $lookalikes): void
    {
        $lookalikes->hash($this->userId);
    }
}
