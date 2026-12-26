<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\Family;
use App\Services\Leadership\Absences;
use App\Services\Leadership\Groups;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

/** Відпустка в сім’ї та клані. */
class AbsenceController extends Controller
{
    public function __construct(private readonly Groups $groups, private readonly Absences $absences) {}

    public function store(Request $request, string $kind, int $id): RedirectResponse
    {
        $group = $this->group($request, $kind, $id);
        $data = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d'],
            'reason' => ['nullable', 'string', 'max:200'],
        ], ['from.required' => 'Оберіть перший день.', 'to.required' => 'Оберіть останній день.']);
        $this->absences->announce($group, $request->user(), $data['from'], $data['to'], $data['reason'] ?? null);

        return $this->done('Записано. Гарного відпочинку — нагадувань не буде.');
    }

    public function destroy(Request $request, string $kind, int $id): RedirectResponse
    {
        return $this->done($this->absences->finish($this->group($request, $kind, $id), $request->user()));
    }

    public function limit(Request $request, string $kind, int $id): RedirectResponse
    {
        $group = $this->group($request, $kind, $id);
        $data = $request->validate(['days' => ['required', 'integer', 'min:0', 'max:'.Absences::MAX_DAYS]]);
        $this->absences->setLimit($group, $request->user(), (int) $data['days']);

        return $this->done('Збережено.');
    }

    private function group(Request $request, string $kind, int $id): Family|Clan
    {
        app(Plugins::class)->ensure('group_absence');
        $group = $this->groups->on($kind) ? $this->groups->find($kind, $id) : null;
        abort_unless(($group instanceof Family || $group instanceof Clan) && $this->groups->isMember($group, $request->user()), 404);

        return $group;
    }

    private function done(string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }
}
