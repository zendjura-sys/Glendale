<?php

namespace App\Console\Commands;

use App\Models\Family;
use App\Services\Families\FamilyBank;
use App\Services\Families\FamilyDaily;
use App\Services\Families\FamilyNewbies;
use App\Services\Families\FamilyPromotions;
use App\Services\Families\FamilyTasks;
use App\Services\Families\LeaderWeeklyReport;
use App\Services\Families\WeeklyDigest;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('families:tick {--digest : Надіслати тижневий звіт виплат} {--force : Надіслати навіть якщо вже надсилали цього тижня} {--family= : Лише для сім’ї з цим slug}')]
#[Description('Виплата депозитів і тижневий звіт виплат сімей')]
class FamiliesTick extends Command
{
    public function handle(FamilyNewbies $newbies, FamilyPromotions $promotions, FamilyDaily $daily, FamilyTasks $tasks, FamilyBank $bank, WeeklyDigest $digest, LeaderWeeklyReport $leaders): int
    {
        $this->info('Депозитів виплачено: '.$bank->matureDue());
        $this->info('Новачків підвищено: '.$newbies->sweep());
        $this->info('Випробувальних термінів завершено: '.$newbies->sweepProbation());
        $this->info('Готові до підвищення: '.$promotions->sweep());
        $this->info('Нагадано про справи: '.$tasks->sweep());
        $this->info('Завдань дня виконано: '.$daily->sweep());

        if (! $this->option('digest')) {
            return self::SUCCESS;
        }

        $families = Family::query()
            ->whereIn('status', Family::WORKING)
            ->when($this->option('family'), fn ($q, $slug) => $q->where('slug', $slug))
            ->get();

        foreach ($families as $family) {
            $result = $digest->send($family, (bool) $this->option('force'));
            $this->line("  [{$family->tag}] {$family->name}: ".($result === null ? 'вже надіслано' : json_encode($result)));
            // Лідеру й заступникам — окреме зведення активності тижня.
            $leaders->send($family, (bool) $this->option('force'));
        }

        return self::SUCCESS;
    }
}
