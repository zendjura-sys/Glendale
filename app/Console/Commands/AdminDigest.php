<?php

namespace App\Console\Commands;

use App\Services\System\OwnerDigest;
use Illuminate\Console\Command;

/** Щоденне зведення адміністраторам о 08:41 за Києвом (сторінка /admin/digest). */
class AdminDigest extends Command
{
    protected $signature = 'admin:digest';

    protected $description = 'Надіслати адміністраторам зведення за вчора';

    public function handle(OwnerDigest $digest): int
    {
        $this->info('Надіслано зведень: '.$digest->send());

        return self::SUCCESS;
    }
}
