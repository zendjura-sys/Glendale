<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyPoll;
use App\Models\FamilyPollVote;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Голосування в сім’ї: рішення й вибори з кворумом. Голосують активні учасники з рангу min_rank.
 * Після завершення підсумок фіксується (result) і пишеться в чат сім’ї. Вибори лише показують
 * переможця — передачу лідерства робить лідер сам, автоматика ранги не змінює.
 */
class FamilyPolls
{
    public function __construct(
        private readonly FamilyChat $chat,
        private readonly FamilyNotifier $notifier,
        private readonly FamilyAudit $audit,
    ) {}

    /**
     * @param  array{kind: string, question: string, options: list<string>, candidates: list<int>, secret: bool, quorum: int, min_rank: int, hours: int}  $data
     */
    public function create(Family $family, FamilyMember $author, array $data): FamilyPoll
    {
        if ($data['kind'] === 'election') {
            $members = $family->activeMembers()->whereIn('id', $data['candidates'])->get()->keyBy('id');
            $options = collect($data['candidates'])->unique()->filter(fn (int $id) => $members->has($id))
                ->map(fn (int $id) => ['label' => $members[$id]->displayName(), 'member_id' => $id])->values()->all();
        } else {
            $options = collect($data['options'])->map(fn (string $o) => trim($o))->filter()->unique()
                ->map(fn (string $o) => ['label' => mb_substr($o, 0, 80)])->values()->all();
        }
        if (count($options) < 2) {
            throw ValidationException::withMessages(['options' => 'Потрібно щонайменше два варіанти.']);
        }

        $poll = FamilyPoll::query()->create([
            'family_id' => $family->id,
            'author_member_id' => $author->id,
            'kind' => $data['kind'],
            'question' => trim($data['question']),
            'options' => array_slice($options, 0, FamilyPoll::MAX_OPTIONS),
            'secret' => $data['secret'],
            'quorum' => max(0, min(100, $data['quorum'])),
            'min_rank' => max(1, min(Family::LEADER_RANK, $data['min_rank'])),
            'ends_at' => now()->addHours(max(1, min(24 * 14, $data['hours']))),
        ]);
        $this->audit->log($family, 'POLL_CREATE', $author, null, ['poll' => $poll->id, 'question' => $poll->question]);
        $url = route('families.polls', $family, absolute: false);
        $this->notifier->members($this->eligible($family, $poll)->reject(fn (FamilyMember $m) => $m->id === $author->id), $family, 'poll', "Голосування: «{$poll->question}». Ваш голос важливий.", $url);
        $this->chat->announce($family, "🗳 Нове голосування: «{$poll->question}». Голосуйте до ".$poll->ends_at->timezone('Europe/Kyiv')->format('d.m H:i').'.');

        return $poll;
    }

    public function vote(Family $family, FamilyPoll $poll, FamilyMember $member, int $option): void
    {
        $this->closeIfDue($family, $poll);
        if (! $poll->isOpen()) {
            throw ValidationException::withMessages(['option' => 'Голосування вже завершилось.']);
        }
        if ($member->rank < $poll->min_rank) {
            throw ValidationException::withMessages(['option' => 'У цьому голосуванні голосують ранги від '.$poll->min_rank.'.']);
        }
        if ($option < 0 || $option >= count($poll->options)) {
            throw ValidationException::withMessages(['option' => 'Немає такого варіанта.']);
        }
        // Голос можна змінити, поки голосування відкрите.
        FamilyPollVote::query()->updateOrCreate(['poll_id' => $poll->id, 'member_id' => $member->id], ['option' => $option, 'created_at' => now()]);
    }

    public function close(Family $family, FamilyPoll $poll, ?FamilyMember $by = null): void
    {
        if ($poll->closed_at !== null) {
            return;
        }
        DB::transaction(function () use ($family, $poll, $by) {
            $poll->forceFill(['closed_at' => now(), 'result' => $this->tally($family, $poll)])->save();
            $this->audit->log($family, 'POLL_CLOSE', $by, null, ['poll' => $poll->id, 'early' => $by !== null]);
        });
        $this->chat->announce($family, '🗳 '.$this->summary($poll));
    }

    /** Ліниво закрити те, у чого вийшов час (без окремого розкладу). */
    public function closeIfDue(Family $family, FamilyPoll $poll): void
    {
        if ($poll->closed_at === null && ! $poll->ends_at->isFuture()) {
            $this->close($family, $poll);
        }
    }

    /**
     * @return array{counts: list<int>, voted: int, eligible: int, quorum_met: bool, winner: int|null}
     */
    public function tally(Family $family, FamilyPoll $poll): array
    {
        $counts = array_fill(0, count($poll->options), 0);
        foreach ($poll->votes()->pluck('option') as $option) {
            if (isset($counts[$option])) {
                $counts[$option]++;
            }
        }
        $voted = array_sum($counts);
        $eligible = max(1, $this->eligible($family, $poll)->count());
        $quorumMet = $voted * 100 >= $poll->quorum * $eligible;
        $max = $counts === [] ? 0 : max($counts);
        $leaders = array_keys($counts, $max, true);
        $winner = $quorumMet && $max > 0 && count($leaders) === 1 ? $leaders[0] : null;

        return ['counts' => array_values($counts), 'voted' => $voted, 'eligible' => $eligible, 'quorum_met' => $quorumMet, 'winner' => $winner];
    }

    public function summary(FamilyPoll $poll): string
    {
        $r = $poll->result ?? ['counts' => [], 'voted' => 0, 'eligible' => 0, 'quorum_met' => false, 'winner' => null];
        $head = "Підсумок «{$poll->question}»: проголосували {$r['voted']} з {$r['eligible']}.";
        if (! $r['quorum_met']) {
            return $head.' Кворуму ('.$poll->quorum.'%) немає — рішення не прийнято.';
        }
        if ($r['winner'] === null) {
            return $head.' Нічия — рішення не прийнято.';
        }

        return $head.' '.($poll->kind === 'election' ? 'Обрано: ' : 'Рішення: ').$poll->options[$r['winner']]['label'].'.';
    }

    /**
     * @return Collection<int, FamilyMember>
     */
    public function eligible(Family $family, FamilyPoll $poll): Collection
    {
        return $family->activeMembers()->with('user')->where('rank', '>=', $poll->min_rank)->get();
    }

    /**
     * Картка голосування для сторінки: у таємному — лише кількість, у відкритому — хто як голосував.
     *
     * @return array<string, mixed>
     */
    public function card(Family $family, FamilyPoll $poll, FamilyMember $viewer): array
    {
        $votes = $poll->votes()->with('member')->get();
        $mine = $votes->firstWhere('member_id', $viewer->id);
        $open = $poll->isOpen();
        $result = $poll->result ?? $this->tally($family, $poll);

        return [
            'id' => $poll->id,
            'kind' => $poll->kind,
            'question' => $poll->question,
            'secret' => $poll->secret,
            'quorum' => $poll->quorum,
            'min_rank' => $poll->min_rank,
            'ends_at' => $poll->ends_at->toIso8601String(),
            'open' => $open,
            'author' => $poll->author?->displayName(),
            'my_vote' => $mine?->option,
            'can_vote' => $open && $viewer->rank >= $poll->min_rank,
            'voted' => $result['voted'],
            'eligible' => $result['eligible'],
            'quorum_met' => $result['quorum_met'],
            'winner' => $open ? null : $result['winner'],
            'summary' => $open ? null : $this->summary($poll),
            'options' => collect($poll->options)->map(fn (array $o, int $i) => [
                'label' => $o['label'],
                'member_id' => $o['member_id'] ?? null,
                // Поки йде таємне голосування — підсумки по варіантах не показуємо, щоб не впливати.
                'count' => $poll->secret && $open ? null : ($result['counts'][$i] ?? 0),
                'voters' => $poll->secret ? [] : $votes->where('option', $i)->map(fn (FamilyPollVote $v) => $v->member?->displayName())->filter()->values()->all(),
            ])->values()->all(),
        ];
    }
}
