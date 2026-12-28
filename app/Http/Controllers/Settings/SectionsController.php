<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\ModeRules;
use App\Support\NetworkModes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * «Мій GameCon»: що людина бачить. Готовий режим (пресет) або свій — з цілей («Сім’я та RP»,
 * «Музика»…), плюс додаткові функції поверх будь-якого з них. Залежності (сім’я → чати й голос)
 * вмикаються самі. Той самий вибір — на сайті, в застосунку, ПК-програмі й годиннику.
 */
class SectionsController extends Controller
{
    public function __construct(private readonly NetworkModes $modes, private readonly ModeRules $rules) {}

    /** @return list<string> */
    private function ids(): array
    {
        return [...array_column($this->modes->available(), 'id'), NetworkModes::CUSTOM];
    }

    private function reply(Request $request): JsonResponse|RedirectResponse
    {
        return $request->expectsJson() ? response()->json($this->state($request)) : back();
    }

    /** Режим за обставинами: «у грі» чи «в години» → режим. */
    public function rules(Request $request): JsonResponse|RedirectResponse
    {
        $data = $request->validate([
            'rules' => ['present', 'array', 'max:'.ModeRules::MAX_RULES],
            'rules.*.when' => ['required', Rule::in(['game', 'time'])],
            'rules.*.mode' => ['required', 'string', Rule::in($this->ids())],
            'rules.*.days' => ['nullable', 'array', 'max:7'],
            'rules.*.days.*' => ['integer', 'between:1,7'],
            'rules.*.from' => ['nullable', 'date_format:H:i'],
            'rules.*.to' => ['nullable', 'date_format:H:i'],
        ]);
        $request->user()->mergePref(['mode_rules' => $this->rules->normalize($data['rules']), 'mode_override' => null]);

        return $this->reply($request);
    }

    /** Свій режим для телефона, годинника й ПК (null — як усюди). */
    public function devices(Request $request): JsonResponse|RedirectResponse
    {
        $rules = [];
        foreach (ModeRules::DEVICES as $device) {
            $rules[$device] = ['nullable', 'string', Rule::in($this->ids())];
        }
        $data = $request->validate($rules);
        $request->user()->mergePref(['device_modes' => array_filter(array_intersect_key($data, array_flip(ModeRules::DEVICES)), 'is_string')]);

        return $this->reply($request);
    }

    /** Перемикач у доці: одним жестом інший режим (тимчасово, якщо діють правила чи режим пристрою). */
    public function switch(Request $request): JsonResponse|RedirectResponse
    {
        $data = $request->validate(['mode' => ['required', 'string', Rule::in($this->ids())]]);
        abort_if($data['mode'] === NetworkModes::CUSTOM && ! $this->modes->hasCustom($request->user()), 422, 'Спершу зберіть свій режим у «Мій GameCon».');
        $this->modes->quickSwitch($request->user(), $data['mode']);

        return $this->reply($request);
    }

    /** Повернутися до режиму за правилами (скинути ручне перемикання). */
    public function resume(Request $request): JsonResponse|RedirectResponse
    {
        $request->user()->mergePref(['mode_override' => null]);

        return $this->reply($request);
    }

    /** «Тема — частина режиму»: вимкнути чи ввімкнути. */
    public function look(Request $request): JsonResponse|RedirectResponse
    {
        $data = $request->validate(['on' => ['required', 'boolean']]);
        $request->user()->mergePref(['mode_look' => (bool) $data['on']]);

        return $this->reply($request);
    }

    /** Підказку режиму закрито — не показуємо 2 тижні. */
    public function dismissHint(Request $request): JsonResponse|RedirectResponse
    {
        $request->user()->mergePref(['mode_hint_dismissed' => now()->addWeeks(2)->toIso8601String()]);

        return $this->reply($request);
    }

    /** Поділитися набором розділів посиланням (друзям чи клану). */
    public function share(Request $request): JsonResponse
    {
        $code = ModeRules::shareCode($this->modes->choice($request->user()));

        return response()->json(['code' => $code, 'url' => url('/settings/navigation?import='.$code)]);
    }

    /** Що в наборі за посиланням — перед тим, як застосувати. */
    public function shared(Request $request, string $code): JsonResponse
    {
        return response()->json(['preview' => $this->preview($code)]);
    }

    /** Застосувати набір розділів за посиланням. */
    public function import(Request $request): JsonResponse|RedirectResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:1200']]);
        $choice = ModeRules::decode($data['code']);
        abort_unless($choice !== null && in_array($choice['mode'], $this->ids(), true), 422, 'Посилання на режим пошкоджене.');
        abort_if($choice['mode'] === NetworkModes::CUSTOM && $choice['goals'] === [] && $choice['extra'] === [], 422, 'Посилання на режим пошкоджене.');
        $this->modes->choose($request->user(), $choice['mode'], $choice['goals'], $choice['extra'], hidden: $choice['hidden']);

        return $this->reply($request);
    }

    /** @return array{mode: string, name: string, modules: list<string>}|null */
    private function preview(string $code): ?array
    {
        $choice = ModeRules::decode($code);
        if ($choice === null || ! in_array($choice['mode'], $this->ids(), true)) {
            return null;
        }
        $names = $this->modes->moduleNames();
        if ($choice['mode'] === NetworkModes::CUSTOM) {
            $goals = array_values(array_filter($this->modes->goals(), fn (array $g) => in_array($g['id'], $choice['goals'], true)));
            $modules = array_merge(...array_map(fn (array $g) => $g['modules'], $goals ?: [['modules' => []]]));
            $name = implode(': ', array_filter(['Мій GameCon', implode(', ', array_column($goals, 'name'))]));
        } else {
            $mode = collect($this->modes->available())->firstWhere('id', $choice['mode']);
            $modules = $mode['modules'] ?? [];
            $name = (string) ($mode['name'] ?? $choice['mode']);
        }
        $modules = $this->modes->withDependencies(array_values(array_diff(array_unique([...$modules, ...$this->modes->cleanExtra($choice['extra'])]), $choice['mode'] === NetworkModes::CUSTOM ? $choice['hidden'] : [])));

        return ['mode' => $choice['mode'], 'name' => $name, 'modules' => array_values(array_map(fn (string $k) => (string) ($names[$k] ?? $k), $modules))];
    }

    /** Усе для екрана вибору: пресети, цілі, поточний вибір і «Ще в GameCon». */
    public function show(Request $request): JsonResponse
    {
        return response()->json($this->state($request));
    }

    public function update(Request $request): JsonResponse|RedirectResponse
    {
        self::apply($request, $this->modes);

        return $request->expectsJson() ? response()->json($this->state($request)) : back();
    }

    /** «Ще в GameCon» → «Додати»: один розділ поверх режиму. */
    public function add(Request $request): JsonResponse|RedirectResponse
    {
        $data = $request->validate(['key' => ['required', 'string', 'max:40']]);
        $user = $request->user();
        $extra = $this->modes->cleanExtra([...(array) $user->pref('network_extra', []), $data['key']]);
        abort_unless(in_array($data['key'], $extra, true), 422, 'Такого розділу немає.');
        $this->modes->choose($user, $this->modes->for($user)['id'], null, $extra, keepSimple: true);

        return $request->expectsJson() ? response()->json($this->state($request)) : back();
    }

    /** Простий старт новачка: головне й один вибраний розділ на перший тиждень. */
    public function simple(Request $request): JsonResponse|RedirectResponse
    {
        abort_unless($this->modes->simpleOffered($request->user()), 403, 'Простий старт — лише для нових акаунтів.');
        $data = $request->validate(['section' => ['nullable', 'string', Rule::in(array_column($this->modes->simpleSections(), 'key'))]]);
        $this->modes->startSimple($request->user(), $data['section'] ?? null);

        return $this->reply($request);
    }

    /** «Показати все». */
    public function showAll(Request $request): JsonResponse|RedirectResponse
    {
        $this->modes->showAll($request->user());

        return $this->reply($request);
    }

    /**
     * Що діє зараз і чому — для доку й налаштувань.
     *
     * @return array<string, mixed>
     */
    private function context(User $user): array
    {
        $r = $this->rules->resolve($user);
        $mode = $this->modes->for($user);

        return [
            'mode' => $mode['id'],
            'name' => $mode['name'],
            'source' => $r['source'],
            'device' => $r['device'],
            'until' => $r['until'],
            'rule' => $r['rule'],
            'base' => $user->pref('network_mode'),
        ];
    }

    /** Зберегти вибір: режим чи свій вигляд; для новачка з «Усе включено» — ще й шлях на 7 днів. Спільне для налаштувань і /start/mode. */
    public static function apply(Request $request, NetworkModes $modes): void
    {
        $user = $request->user();
        $data = $request->validate([
            'mode' => ['required', 'string', Rule::in([...array_column($modes->available(), 'id'), NetworkModes::CUSTOM])],
            'goals' => ['nullable', 'array', 'max:20'],
            'goals.*' => ['string', 'max:32'],
            'extra' => ['nullable', 'array', 'max:60'],
            'extra.*' => ['string', 'max:40'],
            'hidden' => ['nullable', 'array', 'max:60'],
            'hidden.*' => ['string', 'max:40'],
            'look' => ['nullable', 'array:theme,motion'],
            'look.theme' => ['sometimes', 'string', Rule::in(NetworkModes::THEMES)],
            'look.motion' => ['sometimes', 'boolean'],
            'path' => ['sometimes', 'boolean'],
            'section' => ['nullable', 'string', Rule::in(array_column($modes->simpleSections(), 'key'))],
        ]);
        $list = fn (string $key): ?array => isset($data[$key]) ? array_values(array_map('strval', (array) $data[$key])) : null;
        if ($data['mode'] === NetworkModes::CUSTOM && ($list('goals') ?? []) === [] && $modes->cleanExtra($list('extra') ?? []) === []) {
            throw ValidationException::withMessages(['goals' => 'Оберіть хоча б один розділ.']);
        }
        $modes->choose($user, $data['mode'], $list('goals'), $list('extra'), hidden: $list('hidden'), look: $data['look'] ?? null);
        if ($request->boolean('path') && $data['mode'] === 'all' && $modes->simpleOffered($user)) {
            $modes->startSimple($user, $data['section'] ?? null, 'all');
        }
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
            'simple' => $this->modes->simpleCard($user),
            'simple_sections' => $this->modes->simpleSections(),
            // Шлях новачка: чи пропонувати його й що відкриється за днями.
            'path' => $this->modes->simpleOffered($user) ? $this->modes->pathPlan() : null,
            'own_plugins' => $this->modes->ownPlugins(),
            'modules' => $this->modes->modulesFor($user),
            'depends' => NetworkModes::DEPENDS,
            'module_names' => $this->modes->moduleNames(),
            'feature_names' => $features,
            'catalog' => $this->modes->catalog($user),
            // Група 1: режим за обставинами, свій режим на пристрій, підказка, вигляд режиму.
            'context' => $this->context($user),
            'rules' => $this->rules->rules($user),
            'device_modes' => (object) $this->rules->devices($user),
            'devices' => ModeRules::DEVICE_NAMES,
            'hint' => $this->rules->hint($user, $this->modes),
            'look' => ['on' => $user->pref('mode_look', true) !== false, 'current' => $this->modes->for($user)['look']],
            'import' => is_string($request->query('import')) ? $this->preview($request->query('import')) : null,
        ];
    }
}
