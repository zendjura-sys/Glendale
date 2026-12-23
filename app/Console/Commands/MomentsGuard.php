<?php

namespace App\Console\Commands;

use App\Models\Moment;
use App\Services\Moments\MomentFiles;
use Illuminate\Console\Command;

/** Файли прихованих кліпів — на закритий диск, відкритих — назад. Страховка для старих кліпів і збоїв. */
class MomentsGuard extends Command
{
    protected $signature = 'moments:guard';

    protected $description = 'Перевірити, що файли прихованих кліпів не лежать у відкритому доступі';

    public function handle(MomentFiles $files): int
    {
        $moved = 0;
        $failed = 0;
        Moment::query()->where('provider', 'upload')->where('status', '!=', 'processing')
            ->chunkById(200, function ($moments) use ($files, &$moved, &$failed) {
                foreach ($moments as $moment) {
                    try {
                        $moved += $files->sync($moment);
                    } catch (\Throwable $e) {
                        report($e);
                        $failed++;
                    }
                }
            });
        $this->info("Перенесено файлів: {$moved}, помилок: {$failed}");

        return $failed === 0 ? self::SUCCESS : self::FAILURE;
    }
}
