<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Modules\ModuleManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Нижня панель на телефоні: які розділи закріплені поруч із «Меню» (спільно для сайту й застосунку).
 */
class NavigationController extends Controller
{
    public function __construct(private readonly ModuleManager $modules) {}

    public function edit(): Response
    {
        return Inertia::render('settings/navigation', [
            'defaults' => User::DEFAULT_NAV,
            'max' => User::MAX_NAV,
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'tabs' => ['required', 'array', 'min:1', 'max:'.User::MAX_NAV],
            'tabs.*' => ['string', 'distinct', Rule::in(array_column($this->modules->navigation(), 'key'))],
        ], [
            'tabs.max' => 'У панелі поміщається не більше '.User::MAX_NAV.' розділів.',
            'tabs.min' => 'Залиште в панелі хоча б один розділ.',
            'tabs.*.in' => 'Цей розділ недоступний.',
        ]);

        $tabs = array_values($data['tabs']);
        $request->user()->forceFill(['nav_tabs' => $tabs === User::DEFAULT_NAV ? null : $tabs])->save();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Нижню панель оновлено.']);

        return back();
    }

    /**
     * Свій порядок розділів у меню (сайт, застосунок, ПК). Порожньо — порядок за замовчуванням.
     */
    public function order(Request $request): RedirectResponse|JsonResponse
    {
        $data = $request->validate([
            'order' => ['present', 'array', 'max:60'],
            'order.*' => ['string', 'distinct', Rule::in(array_column($this->modules->navigation(), 'key'))],
        ], ['order.*.in' => 'Цей розділ недоступний.']);
        $user = $request->user();
        $user->mergePref(['menu_order' => array_values($data['order'])]);

        if ($request->expectsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['menu_order' => self::menuOrder($user)]);
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Порядок розділів збережено.']);

        return back();
    }

    /**
     * @return list<string>
     */
    public static function menuOrder(User $user): array
    {
        $saved = $user->pref('menu_order');

        return is_array($saved) ? array_values(array_filter($saved, 'is_string')) : [];
    }

    /**
     * Розставляє пункти за збереженим порядком; нові розділи, яких людина ще не бачила, — у своїх місцях за замовчуванням.
     *
     * @template T of array{key: string}
     *
     * @param  list<T>  $items
     * @param  list<string>  $order
     * @return list<T>
     */
    public static function applyOrder(array $items, array $order): array
    {
        if ($order === []) {
            return $items;
        }
        $rank = array_flip($order);
        $indexed = [];
        foreach ($items as $i => $item) {
            $indexed[] = [$rank[$item['key']] ?? null, $i, $item];
        }
        // Невпорядковані йдуть поруч із попереднім сусідом за замовчуванням.
        $last = -1;
        foreach ($indexed as &$row) {
            if ($row[0] === null) {
                $row[0] = $last + 0.5;
            } else {
                $last = $row[0];
            }
        }
        unset($row);
        usort($indexed, fn (array $a, array $b) => [$a[0], $a[1]] <=> [$b[0], $b[1]]);

        return array_values(array_map(fn (array $row) => $row[2], $indexed));
    }

    /** Скільки кнопок швидкого переходу вміщає шапка на ПК і планшеті (решта розділів у бічному меню). */
    public const MAX_HEADER = 6;

    /** Сторінка завантаження програми: не розділ, тож доступна в кожному режимі. */
    public const APP_LINK = 'app';

    /** Кнопки шапки, поки людина не вибрала свої: програма, чати, музика. */
    public const DEFAULT_HEADER = [self::APP_LINK, 'messages', 'music'];

    /**
     * Кнопки шапки на ПК і планшеті та їх порядок. Порожній список повертає типові.
     */
    public function header(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'header' => ['present', 'array', 'max:'.self::MAX_HEADER],
            'header.*' => ['string', 'distinct', Rule::in([self::APP_LINK, ...array_column($this->modules->navigation(), 'key')])],
        ], [
            'header.max' => 'У шапці поміщається не більше '.self::MAX_HEADER.' кнопок.',
            'header.*.in' => 'Цей розділ недоступний.',
        ]);
        $request->user()->mergePref(['header_tabs' => array_values($data['header'])]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Шапку оновлено.']);

        return back();
    }

    /**
     * Кнопки шапки, які людина бачить у своєму режимі.
     *
     * @param  list<string>  $modules  розділи режиму
     * @return list<string>
     */
    public static function headerTabs(User $user, array $modules): array
    {
        $saved = $user->pref('header_tabs');
        $tabs = is_array($saved) && $saved !== [] ? array_filter($saved, 'is_string') : self::DEFAULT_HEADER;

        return array_slice(array_values(array_intersect($tabs, [self::APP_LINK, ...$modules])), 0, self::MAX_HEADER);
    }
}
