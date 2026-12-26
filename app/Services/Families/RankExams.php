<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyRankExam;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;

/**
 * Екзамен на ранг (T103) — на основі тесту за статутом (FamilyCharter). Правильні відповіді в браузер не
 * йдуть; чужий бал бачить лише той, хто веде склад. Розпочата спроба лишається тією самою, скільки б разів
 * людина її не відкривала, тож підглянути запитання й обійти паузу не вийде.
 */
class RankExams
{
    public const MIN_QUESTIONS = 3;

    public const MAX_QUESTIONS = 20;

    /**
     * @return array{questions: list<array{q: string, options: list<string>, correct: int}>, pass: int, pause_hours: int}|null
     */
    public function exam(Family $family, int $rank): ?array
    {
        $exam = $family->settings['promotion'][$rank]['exam'] ?? null;
        $questions = is_array($exam) ? FamilyCharter::clean((array) ($exam['questions'] ?? []), self::MAX_QUESTIONS) : [];

        return count($questions) < self::MIN_QUESTIONS ? null : [
            'questions' => $questions,
            'pass' => max(50, min(100, (int) ($exam['pass'] ?? 80))),
            'pause_hours' => max(1, min(168, (int) ($exam['pause_hours'] ?? 24))),
        ];
    }

    /**
     * Мій екзамен: скільки запитань, чи складено, коли можна знову. Запитання — лише в розпочатій спробі.
     *
     * @return array<string, mixed>|null
     */
    public function state(Family $family, FamilyMember $member, int $rank): ?array
    {
        $exam = $this->exam($family, $rank);
        $last = $this->last($member, $rank);
        if ($exam === null && $last?->passed !== true) {
            return null;
        }
        $again = $exam !== null && $last?->finished_at !== null && ! $last->passed ? $last->finished_at->copy()->addHours($exam['pause_hours']) : null;

        return [
            'questions' => count($exam['questions'] ?? $last->questions ?? []),
            'pass' => $exam['pass'] ?? $last?->pass,
            'pause_hours' => $exam['pause_hours'] ?? null,
            'passed' => (bool) $last?->passed,
            'result' => $last?->finished_at ? "{$last->score} з ".count($last->questions) : null,
            'again_at' => $again?->isFuture() ? $again->toIso8601String() : null,
            'attempt' => $exam !== null && $last !== null && $last->finished_at === null ? $this->publicQuestions($last) : null,
        ];
    }

    /** @return list<array{q: string, options: list<string>}> */
    public function start(Family $family, FamilyMember $member, int $rank): array
    {
        return Cache::lock("family.exam.{$member->id}", 10)->block(5, function () use ($family, $member, $rank): array {
            $exam = $this->exam($family, $rank) ?? throw ValidationException::withMessages(['exam' => 'Екзамену на цей ранг немає.']);
            $last = $this->last($member, $rank);
            if ($last !== null && $last->finished_at === null) {
                return $this->publicQuestions($last);
            }
            if ($last?->passed) {
                throw ValidationException::withMessages(['exam' => 'Екзамен уже складено.']);
            }
            $again = $last?->finished_at?->copy()->addHours($exam['pause_hours']);
            if ($again?->isFuture()) {
                throw ValidationException::withMessages(['exam' => 'Спробувати знову можна '.$again->timezone('Europe/Kyiv')->format('d.m о H:i').'.']);
            }
            $attempt = FamilyRankExam::query()->create(['member_id' => $member->id, 'rank' => $rank, 'questions' => $exam['questions'], 'pass' => $exam['pass'], 'created_at' => now()]);

            return $this->publicQuestions($attempt);
        });
    }

    /** @param array<int|string, mixed> $answers */
    public function finish(FamilyMember $member, int $rank, array $answers): FamilyRankExam
    {
        return Cache::lock("family.exam.{$member->id}", 10)->block(5, function () use ($member, $rank, $answers): FamilyRankExam {
            $attempt = $this->last($member, $rank);
            if ($attempt === null || $attempt->finished_at !== null) {
                throw ValidationException::withMessages(['exam' => 'Спершу розпочніть екзамен.']);
            }
            $total = count($attempt->questions);
            $score = FamilyCharter::right($attempt->questions, $answers);
            $attempt->update(['score' => $score, 'passed' => $score * 100 >= $attempt->pass * $total, 'finished_at' => now()]);

            return $attempt;
        });
    }

    /**
     * Результати всіх учасників для списку готових: member_id => «8 з 10».
     *
     * @param  list<int>  $memberIds
     * @return Collection<int, FamilyRankExam>
     */
    public function passed(array $memberIds): Collection
    {
        return FamilyRankExam::query()->whereIn('member_id', $memberIds)->where('passed', true)->orderBy('id')->get()->keyBy('member_id')->toBase();
    }

    private function last(FamilyMember $member, int $rank): ?FamilyRankExam
    {
        return FamilyRankExam::query()->where('member_id', $member->id)->where('rank', $rank)
            // Екзамен складають у нинішньому ранзі: після пониження — знову.
            ->when($member->rankSince(), fn ($q, $since) => $q->where('created_at', '>=', $since))
            ->latest('id')->first();
    }

    /** @return list<array{q: string, options: list<string>}> */
    private function publicQuestions(FamilyRankExam $attempt): array
    {
        return array_map(fn (array $item) => ['q' => $item['q'], 'options' => $item['options']], $attempt->questions);
    }
}
