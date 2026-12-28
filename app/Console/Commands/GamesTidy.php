<?php

namespace App\Console\Commands;

use App\Services\Games\GameTidy;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;

/** Каталог ігор: злити дублі, перекласти жанри, добрати описи й обкладинки. */
class GamesTidy extends Command
{
    protected $signature = 'games:tidy {--fill-only : Лише добрати описи зі Steam} {--limit=100 : Скільки ігор перевірити в Steam}';

    protected $description = 'Навести лад у каталозі ігор: дублі, описи, обкладинки, жанри';

    public function handle(GameTidy $tidy): int
    {
        if (! $this->option('fill-only')) {
            $this->info("Дублів злито: {$tidy->merge()}, жанрів перекладено: {$tidy->translateGenres()}");
            Cache::forget('games.genres');
        }
        $result = $tidy->fill(max(1, (int) $this->option('limit')));
        $this->info("Перевірено в Steam: {$result['checked']}, доповнено: {$result['filled']}");

        return self::SUCCESS;
    }
}
