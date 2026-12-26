<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\LeadershipRequest;
use App\Models\User;
use App\Services\Leadership\Groups;
use App\Services\Leadership\LeaderDesk;
use App\Services\Leadership\Leadership;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Панель лідера й зміна лідера — однаково для сім’ї, клану та спільноти. */
class LeaderController extends Controller
{
    public function __construct(
        private readonly Groups $groups,
        private readonly LeaderDesk $desk,
        private readonly Leadership $leadership,
    ) {}

    public function index(Request $request): Response
    {
        return Inertia::render('leader/index', ['groups' => $this->desk->board($request->user())]);
    }

    public function answer(Request $request, string $kind, int $id, User $user): RedirectResponse
    {
        $group = $this->managed($request, $kind, $id);
        $accept = (bool) $request->validate(['accept' => ['required', 'boolean']])['accept'];
        $this->desk->answer($group, $request->user(), $user, $accept);

        return $this->done($accept ? 'Заявку прийнято.' : 'Заявку відхилено.');
    }

    public function nudge(Request $request, string $kind, int $id, User $user): RedirectResponse
    {
        $this->desk->nudge($this->managed($request, $kind, $id), $request->user(), $user);

        return $this->done('Нагадування надіслано.');
    }

    public function block(Request $request, string $kind, int $id): RedirectResponse
    {
        $group = $this->led($request, $kind, $id);
        $data = $request->validate(['username' => ['required', 'string', 'max:32', 'exists:users,username']], ['username.exists' => 'Такої людини немає. Перевірте нік.']);
        $this->desk->block($group, $request->user(), User::query()->where('username', $data['username'])->firstOrFail());

        return $this->done('Людину додано до чорного списку.');
    }

    public function unblock(Request $request, string $kind, int $id, User $user): RedirectResponse
    {
        $this->desk->unblock($this->led($request, $kind, $id), $request->user(), $user);

        return $this->done('Людину прибрано з чорного списку.');
    }

    public function claim(Request $request, string $kind, int $id): RedirectResponse
    {
        $this->leadership->claim($this->group($kind, $id), $request->user());

        return $this->done('Прохання надіслано. Лідер має '.Leadership::CLAIM_DAYS.' днів, щоб повернутися.');
    }

    public function decide(Request $request, LeadershipRequest $leadership, string $action): RedirectResponse
    {
        $this->leadership->decide($leadership, $request->user(), $action);

        return $this->done(['accept' => 'Вітаємо! Тепер ви лідер.', 'decline' => 'Пропозицію відхилено.', 'cancel' => 'Скасовано. Лідер лишається той самий.'][$action]);
    }

    private function group(string $kind, int $id): Family|Clan|Community
    {
        $group = $this->groups->on($kind) ? $this->groups->find($kind, $id) : null;
        abort_if($group === null, 404);

        return $group;
    }

    private function managed(Request $request, string $kind, int $id): Family|Clan|Community
    {
        $group = $this->group($kind, $id);
        abort_unless($this->groups->canManage($group, $request->user()), 403, 'Це може лише керівництво.');
        abort_if($group instanceof Family && $group->isSuspended(), 403, 'Сім’ю призупинено платформою — зміни недоступні.');

        return $group;
    }

    /** Чорний список веде лише лідер. */
    private function led(Request $request, string $kind, int $id): Family|Clan|Community
    {
        app(Plugins::class)->ensure('family_blacklist');
        $group = $this->group($kind, $id);
        abort_unless($group->owner_id === $request->user()->id, 403, 'Чорний список веде лише лідер.');

        return $group;
    }

    private function done(string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }
}
