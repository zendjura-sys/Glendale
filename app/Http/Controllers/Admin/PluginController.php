<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Admin\AdminChanges;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class PluginController extends Controller
{
    public function __construct(private readonly Plugins $plugins) {}

    public function index(): Response
    {
        return Inertia::render('admin/plugins', [
            'plugins' => $this->plugins->catalog(),
        ]);
    }

    public function update(Request $request, string $plugin): RedirectResponse
    {
        $data = $request->validate(['enabled' => ['required', 'boolean']]);
        app(AdminChanges::class)->track($request->user(), AdminChanges::PLUGIN, [$plugin], fn () => $this->plugins->set($plugin, $data['enabled']));

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $data['enabled'] ? 'Плагін увімкнено.' : 'Плагін вимкнено.',
        ]);

        return back();
    }

    /** Поступове ввімкнення: яка частка людей бачить функцію (5% → 50% → усім). У журналі. */
    public function rollout(Request $request, string $plugin): RedirectResponse
    {
        $data = $request->validate(['percent' => ['required', 'integer', Rule::in(Plugins::ROLLOUT_STEPS)]]);
        $before = $this->plugins->rollout($plugin);
        app(AdminChanges::class)->track($request->user(), AdminChanges::ROLLOUT, [$plugin], fn () => $this->plugins->setRollout($plugin, (int) $data['percent']));
        Log::info('admin.plugin.rollout', ['by' => $request->user()->id, 'plugin' => $plugin, 'from' => $before, 'to' => (int) $data['percent']]);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => (int) $data['percent'] >= 100 ? 'Функцію ввімкнено всім.' : "Функцію бачать {$data['percent']}% людей.",
        ]);

        return back();
    }
}
