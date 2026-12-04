<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Support\NetworkModes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * «Мій GameCon»: що людина бачить. Готовий режим (пресет) або свій — з цілей («Сім’я та RP»,
 * «Музика»…), плюс додаткові функції поверх будь-якого з них. Залежності (сім’я → чати й голос)
 * вмикаються самі. Той самий вибір — на сайті, в застосунку, ПК-програмі й годиннику.
 */
class SectionsController extends Controller
{
    public function __construct(private readonly NetworkModes $modes) {}

    /** Усе для екрана вибору: пресети, цілі, поточний вибір і «Ще в GameCon». */
    public function show(Request $request): JsonResponse
    {
        return response()->json($this->state($request));
    }

    public function update(Request $request): JsonResponse|RedirectResponse
    {
        $data = $this->validated($request);
        $this->modes->choose($request->user(), $data['mode'], $data['goals'] ?? null, $data['extra'] ?? null);

        return $request->expectsJson() ? response()->json($this->state($request)) : back();
    }

    /** «Ще в GameCon» → «Додати»: один розділ поверх режиму. */
    public function add(Request $request): JsonResponse|RedirectResponse
    {
        $data = $request->validate(['key' => ['required', 'string', 'max:40']]);
        $user = $request->user();
        $extra = $this->modes->cleanExtra([...(array) $user->pref('network_extra', []), $data['key']]);
        abort_unless(in_array($data['key'], $extra, true), 422, 'Такого розділу немає.');
        $this->modes->choose($user, $this->modes->for($user)['id'], null, $extra);

        return $request->expectsJson() ? response()->json($this->state($request)) : back();
    }

    /**
     * @return array{mode: string, goals?: list<string>, extra?: list<string>}
     */
    private function validated(Request $request): array
    {
        $ids = [...array_column($this->modes->available(), 'id'), NetworkModes::CUSTOM];
        $data = $request->validate([
            'mode' => ['required', 'string', Rule::in($ids)],
            'goals' => ['nullable', 'array', 'max:20', Rule::requiredIf(fn () => $request->input('mode') === NetworkModes::CUSTOM)],
            'goals.*' => ['string', 'max:32'],
            'extra' => ['nullable', 'array', 'max:60'],
            'extra.*' => ['string', 'max:40'],
        ], ['goals.required' => 'Оберіть хоча б одну ціль.']);

        return [
            'mode' => (string) $data['mode'],
            ...(isset($data['goals']) ? ['goals' => array_values(array_map('strval', (array) $data['goals']))] : []),
            ...(isset($data['extra']) ? ['extra' => array_values(array_map('strval', (array) $data['extra']))] : []),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function state(Request $request): array
    {
        $user = $request->user();
        $features = ['stories' => 'Історії', 'live' => 'Ефіри (LiveCast, GameCast)', 'playing' => '«Граю в…» для друзів'];

        return [
            'presets' => array_map(fn (array $mode) => ['id' => $mode['id'], 'name' => $mode['name'], 'description' => $mode['description'], 'icon' => $mode['icon'], 'modules' => $mode['modules']], $this->modes->available()),
            'goals' => $this->modes->goals(),
            'choice' => $this->modes->choice($user),
            'modules' => $this->modes->modulesFor($user),
            'depends' => NetworkModes::DEPENDS,
            'module_names' => $this->modes->moduleNames(),
            'feature_names' => $features,
            'catalog' => $this->modes->catalog($user),
        ];
    }
}
