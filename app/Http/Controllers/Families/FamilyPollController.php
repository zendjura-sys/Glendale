<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyPoll;
use App\Services\Families\FamilyPolls;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Сім’я → Голосування: рішення й вибори з кворумом, таємні чи відкриті. */
class FamilyPollController extends FamilyBaseController
{
    public function index(Request $request, Family $family, FamilyPolls $polls): Response|JsonResponse
    {
        $member = $this->member($request, $family);
        $list = FamilyPoll::query()->with('author')->where('family_id', $family->id)->latest('id')->limit(40)->get();
        foreach ($list as $poll) {
            $polls->closeIfDue($family, $poll);
        }
        $can = $this->gate->abilities($member, $family);

        return $this->page($family, $member, 'families/polls', 'polls', [
            'polls' => $list->map(fn (FamilyPoll $p) => $polls->card($family, $p, $member))->values(),
            'candidates' => ($can['polls.manage'] ?? false)
                ? $family->activeMembers()->orderByDesc('rank')->get()->map(fn (FamilyMember $m) => ['id' => $m->id, 'name' => $m->displayName(), 'rank' => $m->rank])->values()
                : [],
        ]);
    }

    public function store(Request $request, Family $family, FamilyPolls $polls): RedirectResponse
    {
        $member = $this->member($request, $family, 'polls.manage', write: true);
        $data = $request->validate([
            'kind' => ['required', Rule::in(array_keys(FamilyPoll::KINDS))],
            'question' => ['required', 'string', 'max:200'],
            'options' => ['array', 'max:'.FamilyPoll::MAX_OPTIONS],
            'options.*' => ['nullable', 'string', 'max:80'],
            'candidates' => ['array', 'max:'.FamilyPoll::MAX_OPTIONS],
            'candidates.*' => ['integer'],
            'secret' => ['boolean'],
            'quorum' => ['required', 'integer', 'min:0', 'max:100'],
            'min_rank' => ['required', 'integer', 'min:1', 'max:'.Family::LEADER_RANK],
            'hours' => ['required', 'integer', 'min:1', 'max:336'],
        ]);
        $polls->create($family, $member, [
            'kind' => (string) $data['kind'],
            'question' => (string) $data['question'],
            'options' => array_values(array_map('strval', array_filter($data['options'] ?? [], 'is_string'))),
            'candidates' => array_values(array_map('intval', $data['candidates'] ?? [])),
            'secret' => (bool) ($data['secret'] ?? false),
            'quorum' => (int) $data['quorum'],
            'min_rank' => (int) $data['min_rank'],
            'hours' => (int) $data['hours'],
        ]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Голосування почалось — учасники отримали сповіщення.']);

        return back();
    }

    public function vote(Request $request, Family $family, FamilyPoll $poll, FamilyPolls $polls): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        abort_unless($poll->family_id === $family->id, 404);
        $polls->vote($family, $poll, $member, (int) $request->validate(['option' => ['required', 'integer', 'min:0']])['option']);

        return back();
    }

    public function close(Request $request, Family $family, FamilyPoll $poll, FamilyPolls $polls): RedirectResponse
    {
        $member = $this->member($request, $family, 'polls.manage', write: true);
        abort_unless($poll->family_id === $family->id, 404);
        $polls->close($family, $poll, $member);

        return back();
    }
}
