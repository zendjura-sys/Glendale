<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyTask;
use App\Services\Families\FamilyTasks;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Сім’я → «Справи»: хто що робить і до коли. */
class FamilyTaskController extends FamilyBaseController
{
    public function index(Request $request, Family $family, FamilyTasks $tasks): Response
    {
        app(Plugins::class)->ensure('family_tasks');
        $member = $this->member($request, $family);
        $manage = $this->gate->can($member, $family, 'tasks.manage');

        return $this->page($family, $member, 'families/tasks', 'tasks', [
            ...$tasks->lists($family, $member, $manage),
            'people' => $manage ? $family->activeMembers()->orderByDesc('rank')->get()->map(fn (FamilyMember $m) => ['id' => $m->id, 'name' => $m->displayName()])->values() : [],
        ]);
    }

    public function store(Request $request, Family $family, FamilyTasks $tasks): RedirectResponse
    {
        return $this->save($request, $family, null, $tasks);
    }

    public function update(Request $request, Family $family, FamilyTask $task, FamilyTasks $tasks): RedirectResponse
    {
        return $this->save($request, $family, $task, $tasks);
    }

    public function act(Request $request, Family $family, FamilyTask $task, string $action, FamilyTasks $tasks): RedirectResponse
    {
        app(Plugins::class)->ensure('family_tasks');
        $member = $this->member($request, $family, write: true);
        abort_unless($task->family_id === $family->id, 404);

        return $this->done($tasks->act($family, $member, $task, $action, $this->gate->can($member, $family, 'tasks.manage')));
    }

    public function destroy(Request $request, Family $family, FamilyTask $task, FamilyTasks $tasks): RedirectResponse
    {
        app(Plugins::class)->ensure('family_tasks');
        $member = $this->member($request, $family, 'tasks.manage', write: true);
        abort_unless($task->family_id === $family->id, 404);
        $tasks->delete($family, $member, $task);

        return $this->done('Справу видалено.');
    }

    private function save(Request $request, Family $family, ?FamilyTask $task, FamilyTasks $tasks): RedirectResponse
    {
        app(Plugins::class)->ensure('family_tasks');
        $member = $this->member($request, $family, 'tasks.manage', write: true);
        abort_unless($task === null || $task->family_id === $family->id, 404);
        $data = $request->validate([
            'title' => ['required', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:500'],
            'due_on' => ['nullable', 'date_format:Y-m-d'],
            'assignee_id' => ['nullable', 'integer'],
        ], ['title.required' => 'Напишіть, що зробити.']);
        $tasks->save($family, $member, $task, [
            'title' => (string) $data['title'],
            'note' => $data['note'] ?? null,
            'due_on' => $data['due_on'] ?? null,
            'assignee_id' => isset($data['assignee_id']) ? (int) $data['assignee_id'] : null,
        ]);

        return $this->done($task === null ? 'Справу додано.' : 'Збережено.');
    }

    private function done(string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }
}
