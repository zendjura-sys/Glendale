<?php

namespace App\Jobs;

use App\Services\Media\ImageThumbs;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Легкі копії щойно завантаженої картинки. */
class MakeImageThumbs implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 60;

    public function __construct(public string $path) {}

    public function handle(ImageThumbs $thumbs): void
    {
        $thumbs->make($this->path);
    }
}
