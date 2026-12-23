import { router, usePage } from '@inertiajs/react';
import { Eye, Gauge, Moon, Signal } from 'lucide-react';
import { useState } from 'react';
import { SettingsSwitch } from '@/layouts/settings/layout';
import { syncDataSaverFlag } from '@/lib/data-saver';
import { tr } from '@/lib/i18n';

/** «Економія трафіку»: фото в стрічці по дотику, відео й живий фон не грають самі. */
export function DataSaverSwitch() {
    const user = usePage().props.auth.user;
    const saved = user?.data_saver === true;
    const savedAuto = user?.data_saver_auto !== false;
    const [pending, setPending] = useState<boolean | null>(null);
    const [pendingAuto, setPendingAuto] = useState<boolean | null>(null);
    const patch = (data: Record<string, boolean>, done: () => void) =>
        router.patch('/settings/data-saver', data, {
            preserveScroll: true,
            preserveState: true,
            onFinish: done,
        });

    return (
        <>
            <SettingsSwitch
                icon={<Gauge />}
                label={tr('Економія трафіку')}
                hint={tr(
                    'Фото в стрічці завантажуються по дотику, відео й живий фон не грають самі, голосові — у нижчій якості',
                )}
                checked={pending ?? saved}
                onChange={(on) => {
                    setPending(on);
                    syncDataSaverFlag(on);
                    patch({ data_saver: on }, () => setPending(null));
                }}
            />
            <SettingsSwitch
                icon={<Signal />}
                label={tr('Сама в мобільній мережі')}
                hint={tr(
                    'Економія вмикається, коли телефон на мобільному інтернеті чи повільному з’єднанні',
                )}
                checked={pendingAuto ?? savedAuto}
                onChange={(on) => {
                    setPendingAuto(on);
                    patch({ data_saver_auto: on }, () => setPendingAuto(null));
                }}
            />
        </>
    );
}

/** «Нічна стрічка»: з 23:00 до 06:00 — лише друзі й сім’я, без автоплею, темніше й порада відпочити. */
export function NightFeedSwitch() {
    const saved = usePage().props.auth.user?.night_feed !== false;
    const [pending, setPending] = useState<boolean | null>(null);

    return (
        <SettingsSwitch
            icon={<Moon />}
            label={tr('Нічна стрічка')}
            hint={tr(
                'З 23:00 до 06:00 — лише друзі й сім’я, відео не грають самі, екран темніший',
            )}
            checked={pending ?? saved}
            onChange={(on) => {
                setPending(on);
                router.patch(
                    '/settings/night-feed',
                    { night_feed: on },
                    {
                        preserveScroll: true,
                        preserveState: true,
                        onFinish: () => setPending(null),
                    },
                );
            }}
        />
    );
}

type ColorVisionMode = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';

/** Режими для дальтоників — ті самі ключі, що App\Support\ColorVision. */
export const COLOR_VISION: {
    id: ColorVisionMode;
    label: string;
    hint: string;
}[] = [
    { id: 'none', label: 'Звичайні кольори', hint: '' },
    {
        id: 'protanopia',
        label: 'Протанопія',
        hint: tr(
            'Слабко видно червоний: зелений → синій, червоний → помаранчевий',
        ),
    },
    {
        id: 'deuteranopia',
        label: 'Дейтеранопія',
        hint: tr(
            'Слабко видно зелений: зелений → синій, червоний → помаранчевий',
        ),
    },
    {
        id: 'tritanopia',
        label: 'Тританопія',
        hint: tr(
            'Слабко видно синій і жовтий: синій → бірюзовий, жовтий → рожевий',
        ),
    },
];

/**
 * «Режим для дальтоників»: палітра без пари «червоний — зелений», статуси зі значком.
 * Палітра міняється одразу (data-cvd на <html>), сервер лише запам’ятовує вибір.
 */
export function ColorVisionPicker() {
    const saved = usePage().props.auth.user?.color_vision ?? 'none';
    const [mode, setMode] = useState<ColorVisionMode>(saved);
    const pick = (next: ColorVisionMode) => {
        setMode(next);
        document.documentElement.dataset.cvd = next;
        router.patch(
            '/settings/color-vision',
            { color_vision: next },
            { preserveScroll: true, preserveState: true },
        );
    };
    const active = COLOR_VISION.find((m) => m.id === mode);

    return (
        <div className="gc-row py-3">
            <div className="flex items-center gap-4">
                <span className="flex shrink-0 text-white/50 [&_svg]:size-[18px]">
                    <Eye />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[15px] text-white">
                        {tr('Режим для дальтоників')}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-white/50">
                        {active && active.hint
                            ? tr(active.hint)
                            : tr(
                                  'Статуси й позначки — не лише кольором, а й значком',
                              )}
                    </span>
                </span>
            </div>
            <div
                role="radiogroup"
                aria-label={tr('Режим для дальтоників')}
                className="mt-3 flex flex-wrap gap-1.5 pl-[34px]"
            >
                {COLOR_VISION.map((m) => (
                    <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={mode === m.id}
                        onClick={() => pick(m.id)}
                        className={
                            mode === m.id
                                ? 'h-9 rounded-xl bg-primary px-3 text-sm font-medium text-white'
                                : 'h-9 rounded-xl bg-white/[0.06] px-3 text-sm text-white/70 hover:text-white'
                        }
                    >
                        {tr(m.label)}
                    </button>
                ))}
            </div>
        </div>
    );
}
