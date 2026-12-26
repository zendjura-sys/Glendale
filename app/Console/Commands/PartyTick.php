<?php

namespace App\Console\Commands;

use App\Services\Party\Challenges;
use App\Services\Party\PartyBoard;
use App\Services\Party\PartyExtras;
use App\Services\Party\PlayNow;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/** Паті й гра з друзями: завершити виклики (переможець у стрічку), створити повторювані паті, прибрати чергу підбору. */
#[Signature('party:tick')]
#[Description('Виклики між друзями, повторювані паті й черга «Хочу грати зараз».')]
class PartyTick extends Command
{
    public function handle(Challenges $challenges, PartyExtras $extras, PlayNow $play, PartyBoard $board): int
    {
        $closed = $challenges->closeDue();
        $repeats = $extras->spawnRepeats();
        $play->purge();
        $abandoned = $board->closeAbandoned();
        $this->info("Виклики: {$closed}, повтори паті: {$repeats}, закрито покинутих: {$abandoned}");

        return self::SUCCESS;
    }
}
