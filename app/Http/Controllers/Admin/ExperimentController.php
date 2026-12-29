<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Experiment;
use App\Services\Growth\Experiments;
use App\Support\NetworkModes;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Адмінка → A/B-тести: два–чотири варіанти пресета, тексту чи онбордингу для нових людей
 * і їхнє утримання через 1 і 7 днів. Кожна дія — у журналі.
 */
class ExperimentController extends Controller
{
    public function index(Experiments $experiments, NetworkModes $modes): Response
    {
        $slots = config('experiments');

        return Inertia::render('admin/experiments', [
            'slots' => collect(is_array($slots) ? $slots : [])->map(fn (array $slot, string $key) => [
                'key' => $key,
                'label' => $slot['label'],
                'hint' => $slot['hint'] ?? '',
                'kind' => $slot['kind'],
                'variants' => array_map(fn (string $k) => ['key' => $k, 'label' => (string) $slot['variants'][$k]], array_keys(is_array($slot['variants'] ?? null) ? $slot['variants'] : [])),
            ])->values(),
            'modes' => collect($modes->available())->map(fn (array $m) => ['key' => $m['id'], 'label' => $m['name']])->values(),
            'experiments' => Experiment::query()->latest('id')->limit(30)->get()->map(fn (Experiment $e) => [
                'id' => $e->id,
                'slot' => $e->slot,
                'name' => $e->name,
                'status' => $e->status,
                'winner' => $e->winner,
                'started_at' => $e->started_at?->toIso8601String(),
                'ended_at' => $e->ended_at?->toIso8601String(),
                'variants' => $e->variants,
                'stats' => $e->status === Experiment::DRAFT ? [] : $experiments->stats($e),
            ])->values(),
        ]);
    }

    public function store(Request $request, NetworkModes $modes): RedirectResponse
    {
        $slots = (array) config('experiments');
        $data = $request->validate([
            'slot' => ['required', 'string', Rule::in(array_keys($slots))],
            'name' => ['required', 'string', 'min:3', 'max:120'],
            'variants' => ['required', 'array', 'min:2', 'max:4'],
            'variants.*.key' => ['required', 'string', 'max:40'],
            'variants.*.value' => ['nullable', 'string', 'max:120'],
        ]);
        $slot = $slots[$data['slot']];
        $allowed = match ($slot['kind']) {
            'mode' => array_column($modes->available(), 'name', 'id'),
            'fixed' => $slot['variants'],
            default => null,
        };
        $variants = [];
        foreach (array_values($data['variants']) as $i => $variant) {
            if ($allowed !== null && ! array_key_exists($variant['key'], $allowed)) {
                throw ValidationException::withMessages(['variants' => 'Такого варіанта немає.']);
            }
            $value = $slot['kind'] === 'text' ? trim((string) ($variant['value'] ?? '')) : null;
            if ($slot['kind'] === 'text' && $value === '') {
                throw ValidationException::withMessages(['variants' => 'Впишіть текст кожного варіанта.']);
            }
            $key = $allowed !== null ? $variant['key'] : chr(97 + $i);
            $variants[$key] = [
                'key' => $key,
                'label' => $allowed !== null ? (string) $allowed[$key] : 'Варіант '.Str::upper($key),
                'value' => $value,
                'weight' => 1,
            ];
        }
        if (count($variants) < 2) {
            throw ValidationException::withMessages(['variants' => 'Потрібно щонайменше два різні варіанти.']);
        }
        $experiment = Experiment::query()->create([
            'slot' => $data['slot'], 'name' => $data['name'], 'status' => Experiment::DRAFT,
            'variants' => array_values($variants), 'created_by' => $request->user()->id,
        ]);
        Log::info('admin.experiment.create', ['by' => $request->user()->id, 'experiment' => $experiment->id, 'slot' => $data['slot']]);

        return back()->with('success', 'Тест створено. Запустіть, коли будете готові.');
    }

    /** start | finish (з переможцем або без) */
    public function status(Request $request, Experiment $experiment, Experiments $experiments): RedirectResponse
    {
        $data = $request->validate([
            'action' => ['required', Rule::in(['start', 'finish'])],
            'winner' => ['nullable', 'string', Rule::in(array_column($experiment->variants, 'key'))],
        ]);
        if ($data['action'] === 'start') {
            abort_unless($experiment->status === Experiment::DRAFT, 422);
            $busy = Experiment::query()->where('slot', $experiment->slot)->where('status', Experiment::RUNNING)->exists();
            if ($busy) {
                return back()->with('error', 'Для цього місця вже йде тест — спершу завершіть його.');
            }
            $experiment->forceFill(['status' => Experiment::RUNNING, 'started_at' => now()])->save();
        } else {
            abort_unless($experiment->status === Experiment::RUNNING, 422);
            $experiment->forceFill(['status' => Experiment::FINISHED, 'ended_at' => now(), 'winner' => $data['winner'] ?? null])->save();
        }
        $experiments->forget($experiment->slot);
        Log::info('admin.experiment.'.$data['action'], ['by' => $request->user()->id, 'experiment' => $experiment->id, 'winner' => $data['winner'] ?? null]);

        return back()->with('success', match (true) {
            $data['action'] === 'start' => 'Тест запущено: нові люди отримуватимуть варіанти.',
            ($data['winner'] ?? null) !== null => 'Тест завершено, переможця застосовано до учасників і новачків.',
            default => 'Тест завершено без переможця.',
        });
    }

    public function destroy(Request $request, Experiment $experiment, Experiments $experiments): RedirectResponse
    {
        abort_if($experiment->status === Experiment::RUNNING, 422);
        $experiment->delete();
        $experiments->forget($experiment->slot);
        Log::info('admin.experiment.delete', ['by' => $request->user()->id, 'experiment' => $experiment->id]);

        return back()->with('success', 'Тест видалено.');
    }
}
