<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Services\Families\FamilyPromotions;
use App\Services\Families\RankExams;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Сім’я → «Підвищення»: мій поступ та екзамен, а лідеру — хто готовий і які умови. */
class FamilyPromotionController extends FamilyBaseController
{
    public function index(Request $request, Family $family, FamilyPromotions $promotions): Response
    {
        app(Plugins::class)->ensure('family_promotions');
        $member = $this->member($request, $family);
        $can = $this->gate->abilities($member, $family);

        return $this->page($family, $member, 'families/promotions', 'promotions', [
            'mine' => $promotions->mine($family, $member),
            'ready' => $can['members.manage'] ? $promotions->ready($family, $member) : null,
            // Правильні відповіді — лише тим, хто складає запитання.
            'rules' => $can['ranks.manage'] ? array_values(array_filter($promotions->rules($family), fn (array $r) => $member->user_id === $family->owner_id || $r['rank'] < $member->rank)) : null,
        ]);
    }

    public function rule(Request $request, Family $family, int $rank, FamilyPromotions $promotions): RedirectResponse
    {
        app(Plugins::class)->ensure('family_promotions');
        $member = $this->member($request, $family, 'ranks.manage', write: true);
        abort_unless($rank >= 2 && $rank <= Family::DEPUTY_RANK, 404);
        $data = $request->validate([
            'on' => ['required', 'boolean'],
            'days' => ['required', 'integer', 'min:0', 'max:365'],
            'reports' => ['required', 'integer', 'min:0', 'max:500'],
            'shifts' => ['required', 'integer', 'min:0', 'max:200'],
            'exam' => ['nullable', 'array'],
            'exam.pass' => ['required_with:exam', 'integer', 'min:50', 'max:100'],
            'exam.pause_hours' => ['required_with:exam', 'integer', 'min:1', 'max:168'],
            'exam.questions' => ['present_with:exam', 'array', 'max:'.RankExams::MAX_QUESTIONS, function (string $attribute, mixed $value, \Closure $fail) {
                if (is_array($value) && $value !== [] && count($value) < RankExams::MIN_QUESTIONS) {
                    $fail('Для екзамену потрібно щонайменше '.RankExams::MIN_QUESTIONS.' запитання.');
                }
            }],
            'exam.questions.*.q' => ['required', 'string', 'max:200'],
            'exam.questions.*.options' => ['required', 'array', 'min:2', 'max:4'],
            'exam.questions.*.options.*' => ['required', 'string', 'max:120'],
            'exam.questions.*.correct' => ['required', 'integer', 'min:0', 'max:3'],
        ], ['exam.questions.*.q.required' => 'Напишіть запитання.', 'exam.questions.*.options.*.required' => 'Заповніть усі варіанти відповіді.']);
        $promotions->saveRule($family, $member, $rank, $data);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Умови збережено.']);

        return back();
    }

    public function decide(Request $request, Family $family, FamilyMember $member, FamilyPromotions $promotions): RedirectResponse
    {
        app(Plugins::class)->ensure('family_promotions');
        $actor = $this->member($request, $family, 'members.manage', write: true);
        abort_unless($member->family_id === $family->id, 404);
        $data = $request->validate(['action' => ['required', Rule::in(['promote', 'later'])], 'rank' => ['required', 'integer']]);
        $data['action'] === 'promote'
            ? $promotions->promote($family, $actor, $member, (int) $data['rank'])
            : $promotions->later($family, $actor, $member, (int) $data['rank']);
        Inertia::flash('toast', ['type' => 'success', 'message' => $data['action'] === 'promote'
            ? "{$member->displayName()} — тепер «{$family->rankTitle((int) $data['rank'])}»."
            : 'Нагадаємо за '.FamilyPromotions::LATER_DAYS.' днів.']);

        return back();
    }

    public function start(Request $request, Family $family, RankExams $exams, FamilyPromotions $promotions): JsonResponse
    {
        app(Plugins::class)->ensure('family_promotions');
        $member = $this->member($request, $family, write: true);
        abort_if($promotions->mine($family, $member) === null, 404);

        return response()->json(['questions' => $exams->start($family, $member, $member->rank + 1)]);
    }

    public function finish(Request $request, Family $family, RankExams $exams): JsonResponse
    {
        app(Plugins::class)->ensure('family_promotions');
        $member = $this->member($request, $family, write: true);
        $answers = $request->validate(['answers' => ['present', 'array', 'max:'.RankExams::MAX_QUESTIONS], 'answers.*' => ['nullable', 'integer']])['answers'];
        $attempt = $exams->finish($member, $member->rank + 1, $answers);

        return response()->json(['passed' => $attempt->passed, 'score' => $attempt->score, 'total' => count($attempt->questions)]);
    }
}
