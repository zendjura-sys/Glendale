<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\Family;
use App\Models\User;
use App\Services\Leadership\Deputies;
use App\Services\Leadership\Groups;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

/** Заступник на час у сім’ї та клані. */
class DeputyController extends Controller
{
    public function __construct(private readonly Groups $groups, private readonly Deputies $deputies) {}

    public function store(Request $request, string $kind, int $id): RedirectResponse
    {
        $group = $this->group($request, $kind, $id);
        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'to' => ['required', 'date_format:Y-m-d'],
            'permissions' => ['required', 'array', 'max:30'],
            'permissions.*' => ['string', 'max:40'],
        ], ['user_id.required' => 'Оберіть людину.', 'to.required' => 'Оберіть останній день.', 'permissions.required' => 'Позначте хоча б одне право.']);
        $this->deputies->appoint($group, $request->user(), User::query()->whereKey((int) $data['user_id'])->firstOrFail(), array_values($data['permissions']), $data['to']);

        return $this->done('Права передано. Вони зникнуть самі.');
    }

    public function destroy(Request $request, string $kind, int $id): RedirectResponse
    {
        $this->deputies->cancel($this->group($request, $kind, $id), $request->user());

        return $this->done('Доручення завершено.');
    }

    private function group(Request $request, string $kind, int $id): Family|Clan
    {
        app(Plugins::class)->ensure('group_deputy');
        $group = $this->groups->on($kind) ? $this->groups->find($kind, $id) : null;
        abort_unless(($group instanceof Family || $group instanceof Clan) && $this->groups->isMember($group, $request->user()), 404);
        abort_if($group instanceof Family && $group->isSuspended(), 423, 'Сім’ю призупинено платформою — зміни недоступні.');

        return $group;
    }

    private function done(string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }
}
