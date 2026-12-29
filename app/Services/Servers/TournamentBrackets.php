<?php

namespace App\Services\Servers;

use App\Models\Tournament;
use App\Models\TournamentEntry;
use App\Models\TournamentMatch;
use Illuminate\Support\Collection;

/**
 * Рушій сіток турніру.
 *
 * Вибування (одиночне, подвійне, плей-оф після груп): кожен матч знає, куди йде переможець
 * і переможений. Матч «готовий», коли закриті всі матчі, що в нього ведуть; тоді один учасник
 * проходить далі сам (вільний прохід), двоє — чекають результату від організатора.
 * Швейцарка: раунди парами за очками без повторних зустрічей, непарному — вільний прохід.
 * Групи: «змійкою» по 4, кожен з кожним; двоє найкращих з групи — у плей-оф.
 */
class TournamentBrackets
{
    public const GROUP_SIZE = 4;

    /** Скільки учасників потрібно щонайменше для формату. */
    public static function minEntries(string $format): int
    {
        return match ($format) {
            Tournament::DOUBLE, Tournament::GROUPS => 4,
            default => 2,
        };
    }

    /** Раундів у швейцарці: стільки, щоб визначився один без поразок. */
    public static function swissRounds(int $entries): int
    {
        return Tournament::roundsFor($entries);
    }

    /**
     * Перший етап турніру; учасники вже з посівом (seed від 1).
     *
     * @param  Collection<int, TournamentEntry>  $entries
     */
    public function build(Tournament $tournament, Collection $entries): void
    {
        $ids = array_values($entries->sortBy('seed')->pluck('id')->map(fn ($id) => (int) $id)->all());
        match ($tournament->format) {
            Tournament::DOUBLE => $this->double($tournament, $ids),
            Tournament::SWISS => $this->swissRound($tournament, 1),
            Tournament::GROUPS => $this->groups($tournament, $ids),
            default => $this->elimination($tournament, $ids, TournamentMatch::UPPER),
        };
        $this->settle($tournament);
    }

    /**
     * Внести переможця. Змінити можна, доки учасники не зіграли наступний матч
     * (у швейцарці — матч наступного раунду, у групах — матч плей-оф).
     */
    public function report(Tournament $tournament, TournamentMatch $match, int $winnerId, ?string $score, ?string $absent = null): void
    {
        abort_unless($match->a_entry_id !== null && $match->b_entry_id !== null, 422, 'У матчі ще немає обох суперників.');
        abort_unless($winnerId === $match->a_entry_id || $winnerId === $match->b_entry_id, 422, 'Переможцем може бути лише учасник цього матчу.');
        $score = filled($score) ? trim((string) $score) : null;
        if ($match->done && $match->winner_entry_id === $winnerId) {
            // Переможець той самий — виправляємо лише рахунок, сітка не змінюється.
            $match->update(['score' => $score, 'absent' => $absent, ...self::NO_DISPUTE]);

            return;
        }
        $this->reopen($tournament, $match);
        $match->update(['winner_entry_id' => $winnerId, 'score' => $score, 'absent' => $absent, 'done' => true, 'live_at' => null, 'live_score' => null]);
        $this->put($match->next_match_id, $match->next_side, $winnerId);
        $this->put($match->loser_match_id, $match->loser_side, $match->loserId());
        $this->advance($tournament);
    }

    /** Не з'явився жоден: матч закрито без переможця, наступний суперник проходить сам. */
    public function bothAbsent(Tournament $tournament, TournamentMatch $match): void
    {
        abort_unless($match->a_entry_id !== null && $match->b_entry_id !== null, 422, 'У матчі ще немає обох суперників.');
        $this->reopen($tournament, $match);
        $match->update(['done' => true, 'absent' => 'both', 'live_at' => null, 'live_score' => null]);
        $this->advance($tournament);
    }

    private const NO_DISPUTE = ['disputed_by' => null, 'dispute_reason' => null, 'disputed_at' => null];

    /** Скасувати результат матчу й забрати його учасників з наступних. Наступні вже зіграно — відмова. */
    public function reopen(Tournament $tournament, TournamentMatch $match): void
    {
        if (! $match->done) {
            return;
        }
        $refuse = 'Наступний матч уже зіграно — спершу скасуйте його результат.';
        $later = TournamentMatch::query()->where('tournament_id', $tournament->id);
        if ($match->stage === TournamentMatch::SWISS || $match->stage === TournamentMatch::GROUP) {
            $later = $match->stage === TournamentMatch::SWISS
                ? $later->where('stage', TournamentMatch::SWISS)->where('round', '>', $match->round)
                : $later->where('stage', TournamentMatch::UPPER);
            abort_if($later->get()->contains(fn (TournamentMatch $m) => $m->played()), 422, $refuse);
            // Наступний етап ще не грали — його складемо заново за новими результатами.
            $later->delete();
        }
        foreach ([[$match->next_match_id, $match->next_side], [$match->loser_match_id, $match->loser_side]] as [$id, $side]) {
            $target = $id === null ? null : TournamentMatch::query()->find($id);
            if ($target === null) {
                continue;
            }
            abort_if($target->played(), 422, $refuse);
            $this->reopen($tournament, $target);
            $target->update([$side === 'a' ? 'a_entry_id' : 'b_entry_id' => null, 'live_at' => null, 'live_score' => null, 'faceit_match_id' => null]);
        }
        // Кімнату Faceit теж відв'язуємо: інакше старий результат зарахувався б знову.
        $match->update(['winner_entry_id' => null, 'score' => null, 'done' => false, 'absent' => null, 'faceit_match_id' => null, ...self::NO_DISPUTE]);
    }

    /** Рухати сітку далі: вільні проходи, наступний раунд, плей-оф. */
    public function advance(Tournament $tournament): void
    {
        $this->settle($tournament);
        $this->nextStage($tournament);
    }

    /** Чи зіграно все до кінця (переможця може не бути, якщо у фінал ніхто не прийшов). */
    public function finished(Tournament $tournament): bool
    {
        $matches = TournamentMatch::query()->where('tournament_id', $tournament->id);
        if ($tournament->format === Tournament::SWISS) {
            return (int) (clone $matches)->max('round') >= self::swissRounds($tournament->entries()->count()) && ! $matches->where('done', false)->exists();
        }
        $last = $tournament->format === Tournament::DOUBLE
            ? $matches->where('stage', TournamentMatch::FINAL)->first()
            : $matches->where('stage', TournamentMatch::UPPER)->orderByDesc('round')->first();

        return $last !== null && $last->done;
    }

    /** Чи визначився переможець усього турніру. */
    public function winnerId(Tournament $tournament): ?int
    {
        $matches = TournamentMatch::query()->where('tournament_id', $tournament->id);
        if ($tournament->format === Tournament::SWISS) {
            $rounds = (clone $matches)->where('stage', TournamentMatch::SWISS)->max('round');
            $total = self::swissRounds($tournament->entries()->count());
            if ((int) $rounds < $total || (clone $matches)->where('stage', TournamentMatch::SWISS)->where('done', false)->exists()) {
                return null;
            }

            return $this->standings($tournament, TournamentMatch::SWISS)[0]['entry_id'] ?? null;
        }
        $final = $tournament->format === Tournament::DOUBLE
            ? (clone $matches)->where('stage', TournamentMatch::FINAL)->first()
            : (clone $matches)->where('stage', TournamentMatch::UPPER)->orderByDesc('round')->first();

        return $final?->done ? $final->winner_entry_id : null;
    }

    /**
     * Таблиця етапу (швейцарка чи група): перемоги, поразки й коефіцієнт Бухгольца (сума перемог суперників).
     *
     * @return list<array{entry_id: int, wins: int, losses: int, buchholz: int}>
     */
    public function standings(Tournament $tournament, string $stage, ?int $group = null): array
    {
        $matches = TournamentMatch::query()->where('tournament_id', $tournament->id)->where('stage', $stage)
            ->when($group !== null, fn ($q) => $q->where('group_no', $group))->get();
        $wins = [];
        $losses = [];
        $opponents = [];
        foreach ($matches as $m) {
            foreach ([$m->a_entry_id, $m->b_entry_id] as $id) {
                if ($id !== null) {
                    $wins[$id] ??= 0;
                    $losses[$id] ??= 0;
                }
            }
            if ($m->absent === 'both') {
                foreach (array_filter([$m->a_entry_id, $m->b_entry_id]) as $id) {
                    $losses[$id]++;
                }
            }
            if (! $m->done || $m->winner_entry_id === null) {
                continue;
            }
            $wins[$m->winner_entry_id] = ($wins[$m->winner_entry_id] ?? 0) + 1;
            if (($loser = $m->loserId()) !== null) {
                $losses[$loser] = ($losses[$loser] ?? 0) + 1;
                $opponents[$m->winner_entry_id][] = $loser;
                $opponents[$loser][] = $m->winner_entry_id;
            }
        }
        $seeds = TournamentEntry::query()->whereIn('id', array_keys($wins))->pluck('seed', 'id');
        $list = [];
        foreach ($wins as $id => $w) {
            $list[] = [
                'entry_id' => (int) $id,
                'wins' => $w,
                'losses' => $losses[$id] ?? 0,
                'buchholz' => array_sum(array_map(fn (int $o) => $wins[$o] ?? 0, $opponents[$id] ?? [])),
                'seed' => (int) ($seeds[$id] ?? 0),
            ];
        }
        usort($list, fn (array $x, array $y) => [$y['wins'], $x['losses'], $y['buchholz'], $x['seed']] <=> [$x['wins'], $y['losses'], $x['buchholz'], $y['seed']]);

        return array_map(fn (array $r) => ['entry_id' => $r['entry_id'], 'wins' => $r['wins'], 'losses' => $r['losses'], 'buchholz' => $r['buchholz']], $list);
    }

    /**
     * Класичний порядок посіву (1–8, 4–5, 2–7, 3–6…): вільні проходи дістаються найвищим посівам.
     *
     * @return list<int>
     */
    private function seedOrder(int $size): array
    {
        $order = [1, 2];
        while (count($order) < $size) {
            $next = [];
            $sum = count($order) * 2 + 1;
            foreach ($order as $seed) {
                array_push($next, $seed, $sum - $seed);
            }
            $order = $next;
        }

        return $order;
    }

    /**
     * Сітка на вибування за списком у порядку посіву.
     *
     * @param  list<int>  $ids
     * @return array<int, array<int, TournamentMatch>> раунд → слот → матч
     */
    private function elimination(Tournament $tournament, array $ids, string $stage): array
    {
        $rounds = Tournament::roundsFor(count($ids));
        $size = 2 ** $rounds;
        $order = $this->seedOrder($size);
        $grid = [];
        for ($round = 1; $round <= $rounds; $round++) {
            for ($slot = 0; $slot < $size / 2 ** $round; $slot++) {
                $grid[$round][$slot] = $tournament->matches()->create([
                    'stage' => $stage,
                    'round' => $round,
                    'slot' => $slot,
                    'a_entry_id' => $round === 1 ? ($ids[$order[$slot * 2] - 1] ?? null) : null,
                    'b_entry_id' => $round === 1 ? ($ids[$order[$slot * 2 + 1] - 1] ?? null) : null,
                ]);
            }
        }
        foreach ($grid as $round => $slots) {
            foreach ($slots as $slot => $match) {
                if (isset($grid[$round + 1])) {
                    $this->link($match, 'next', $grid[$round + 1][intdiv($slot, 2)], $slot % 2 === 0 ? 'a' : 'b');
                }
            }
        }

        return $grid;
    }

    /**
     * Подвійне вибування: верхня сітка, нижня (2·(R−1) раундів) і гранд-фінал.
     * Нижній раунд 2j−1 — переможці попереднього нижнього між собою (у першому — переможені
     * першого верхнього раунду); раунд 2j — його переможці проти переможених верхнього раунду j+1.
     *
     * @param  list<int>  $ids
     */
    private function double(Tournament $tournament, array $ids): void
    {
        $upper = $this->elimination($tournament, $ids, TournamentMatch::UPPER);
        $rounds = count($upper);
        $size = 2 ** $rounds;
        $lower = [];
        for ($j = 1; $j <= $rounds - 1; $j++) {
            $count = intdiv($size, 2 ** ($j + 1));
            foreach ([2 * $j - 1, 2 * $j] as $round) {
                for ($slot = 0; $slot < $count; $slot++) {
                    $lower[$round][$slot] = $tournament->matches()->create(['stage' => TournamentMatch::LOWER, 'round' => $round, 'slot' => $slot]);
                }
            }
        }
        $final = $tournament->matches()->create(['stage' => TournamentMatch::FINAL, 'round' => 1, 'slot' => 0]);

        foreach ($upper[1] as $slot => $match) {
            $this->link($match, 'loser', $lower[1][intdiv($slot, 2)], $slot % 2 === 0 ? 'a' : 'b');
        }
        for ($round = 2; $round <= $rounds; $round++) {
            $target = $lower[2 * ($round - 1)];
            $count = count($upper[$round]);
            foreach ($upper[$round] as $slot => $match) {
                // Зворотний порядок, щоб переможений не зустрів одразу того, хто його щойно обіграв.
                $this->link($match, 'loser', $target[$count - 1 - $slot], 'b');
            }
        }
        $last = 2 * ($rounds - 1);
        foreach ($lower as $round => $slots) {
            foreach ($slots as $slot => $match) {
                if ($round === $last) {
                    $this->link($match, 'next', $final, 'b');
                } elseif ($round % 2 === 1) {
                    $this->link($match, 'next', $lower[$round + 1][$slot], 'a');
                } else {
                    $this->link($match, 'next', $lower[$round + 1][intdiv($slot, 2)], $slot % 2 === 0 ? 'a' : 'b');
                }
            }
        }
        $this->link($upper[$rounds][0], 'next', $final, 'a');
    }

    /**
     * Групи «змійкою» за посівом і всі матчі «кожен з кожним» (метод кола).
     *
     * @param  list<int>  $ids
     */
    private function groups(Tournament $tournament, array $ids): void
    {
        $count = max(1, (int) ceil(count($ids) / self::GROUP_SIZE));
        $groups = array_fill(0, $count, []);
        foreach ($ids as $i => $id) {
            $row = intdiv($i, $count);
            $col = $i % $count;
            $groups[$row % 2 === 0 ? $col : $count - 1 - $col][] = $id;
        }
        $slots = [];
        foreach ($groups as $g => $members) {
            if (count($members) % 2 === 1) {
                $members[] = null;
            }
            $n = count($members);
            for ($round = 1; $round < $n; $round++) {
                for ($i = 0; $i < $n / 2; $i++) {
                    [$a, $b] = [$members[$i], $members[$n - 1 - $i]];
                    if ($a !== null && $b !== null) {
                        $slots[$round] ??= 0;
                        $tournament->matches()->create(['stage' => TournamentMatch::GROUP, 'group_no' => $g + 1, 'round' => $round, 'slot' => $slots[$round]++, 'a_entry_id' => $a, 'b_entry_id' => $b]);
                    }
                }
                // Поворот: перший на місці, решта зсуваються по колу.
                $members = [$members[0], $members[$n - 1], ...array_slice($members, 1, $n - 2)];
            }
        }
    }

    /** Наступний раунд швейцарки: пари за очками без повторних зустрічей, непарному — вільний прохід. */
    private function swissRound(Tournament $tournament, int $round): void
    {
        $ids = array_map('intval', $tournament->entries()->orderBy('seed')->pluck('id')->all());
        $played = [];
        $byes = [];
        foreach (TournamentMatch::query()->where('tournament_id', $tournament->id)->where('stage', TournamentMatch::SWISS)->get() as $m) {
            if ($m->b_entry_id === null) {
                $byes[(int) $m->a_entry_id] = true;
            } else {
                $played[$m->a_entry_id.'-'.$m->b_entry_id] = $played[$m->b_entry_id.'-'.$m->a_entry_id] = true;
            }
        }
        $order = array_column($this->standings($tournament, TournamentMatch::SWISS), 'entry_id');
        $order = [...$order, ...array_values(array_diff($ids, $order))];

        $bye = null;
        if (count($order) % 2 === 1) {
            foreach (array_reverse($order) as $id) {
                if (! isset($byes[$id])) {
                    $bye = $id;
                    break;
                }
            }
            $bye ??= end($order);
            $order = array_values(array_diff($order, [$bye]));
        }

        $slot = 0;
        while ($order !== []) {
            $a = array_shift($order);
            $pick = 0;
            foreach ($order as $i => $b) {
                if (! isset($played[$a.'-'.$b])) {
                    $pick = $i;
                    break;
                }
            }
            $b = $order[$pick];
            array_splice($order, $pick, 1);
            $tournament->matches()->create(['stage' => TournamentMatch::SWISS, 'round' => $round, 'slot' => $slot++, 'a_entry_id' => $a, 'b_entry_id' => $b]);
        }
        if ($bye !== null) {
            $tournament->matches()->create(['stage' => TournamentMatch::SWISS, 'round' => $round, 'slot' => $slot, 'a_entry_id' => $bye, 'winner_entry_id' => $bye, 'done' => true]);
        }
    }

    /** Після результату: новий раунд швейцарки або плей-оф, коли групи зіграно. */
    private function nextStage(Tournament $tournament): void
    {
        $matches = TournamentMatch::query()->where('tournament_id', $tournament->id);
        if ($tournament->format === Tournament::SWISS) {
            $round = (int) (clone $matches)->where('stage', TournamentMatch::SWISS)->max('round');
            $open = (clone $matches)->where('stage', TournamentMatch::SWISS)->where('done', false)->exists();
            if (! $open && $round < self::swissRounds($tournament->entries()->count())) {
                $this->swissRound($tournament, $round + 1);
            }
        }
        if ($tournament->format === Tournament::GROUPS
            && ! (clone $matches)->where('stage', TournamentMatch::GROUP)->where('done', false)->exists()
            && ! (clone $matches)->where('stage', TournamentMatch::UPPER)->exists()) {
            $groups = (clone $matches)->where('stage', TournamentMatch::GROUP)->distinct()->orderBy('group_no')->pluck('group_no')->all();
            $first = [];
            $second = [];
            foreach ($groups as $g) {
                $table = $this->standings($tournament, TournamentMatch::GROUP, (int) $g);
                if (isset($table[0])) {
                    $first[] = $table[0]['entry_id'];
                }
                if (isset($table[1])) {
                    $second[] = $table[1]['entry_id'];
                }
            }
            // Переможці груп проти других місць інших груп (A1–B2, B1–A2…).
            $this->elimination($tournament, [...$first, ...$second], TournamentMatch::UPPER);
            $this->settle($tournament);
        }
    }

    private function link(TournamentMatch $from, string $kind, TournamentMatch $to, string $side): void
    {
        $from->update([$kind.'_match_id' => $to->id, $kind.'_side' => $side]);
    }

    private function put(?int $matchId, ?string $side, ?int $entryId): void
    {
        if ($matchId !== null && $side !== null && $entryId !== null) {
            TournamentMatch::query()->whereKey($matchId)->update([$side === 'a' ? 'a_entry_id' : 'b_entry_id' => $entryId]);
        }
    }

    /** Закрити матчі, де зіграти нікому: один учасник проходить сам, порожній просто закривається. */
    public function settle(Tournament $tournament): void
    {
        // У групі чи швейцарці суперник видалив акаунт — той, хто лишився, перемагає без гри.
        TournamentMatch::query()->where('tournament_id', $tournament->id)->whereIn('stage', [TournamentMatch::GROUP, TournamentMatch::SWISS])->where('done', false)
            ->where(fn ($q) => $q->whereNull('a_entry_id')->orWhereNull('b_entry_id'))->get()
            ->each(fn (TournamentMatch $m) => $m->update(['winner_entry_id' => $m->a_entry_id ?? $m->b_entry_id, 'done' => true]));
        do {
            $changed = false;
            $all = TournamentMatch::query()->where('tournament_id', $tournament->id)->whereIn('stage', [TournamentMatch::UPPER, TournamentMatch::LOWER, TournamentMatch::FINAL])->get();
            $feeders = [];
            foreach ($all as $m) {
                foreach ([$m->next_match_id, $m->loser_match_id] as $target) {
                    if ($target !== null) {
                        $feeders[$target][] = $m->done;
                    }
                }
            }
            foreach ($all as $m) {
                if ($m->done || in_array(false, $feeders[$m->id] ?? [], true)) {
                    continue;
                }
                $present = array_values(array_filter([$m->a_entry_id, $m->b_entry_id]));
                if (count($present) === 2) {
                    continue;
                }
                $m->update(['winner_entry_id' => $present[0] ?? null, 'done' => true]);
                $this->put($m->next_match_id, $m->next_side, $present[0] ?? null);
                $changed = true;
            }
        } while ($changed);
    }
}
