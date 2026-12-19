import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/me';

/** Режими для дальтоників — ті самі ключі, що App\Support\ColorVision на сайті й у телефоні. */
export const COLOR_VISION = [
    { key: 'none', label: 'Звичайні кольори', hint: '' },
    { key: 'protanopia', label: 'Протанопія', hint: 'Зелений → синій, червоний → помаранчевий' },
    { key: 'deuteranopia', label: 'Дейтеранопія', hint: 'Зелений → синій, червоний → помаранчевий' },
    { key: 'tritanopia', label: 'Тританопія', hint: 'Синій → бірюзовий, жовтий → рожевий' },
] as const;

export type ColorVisionMode = (typeof COLOR_VISION)[number]['key'];

export function normalizeColorVision(value: unknown): ColorVisionMode {
    return COLOR_VISION.some((m) => m.key === value) ? (value as ColorVisionMode) : 'none';
}

/** Палітра на <html data-cvd>: CSS міняє зелений/червоний і додає значки статусам. */
export function applyColorVision(mode: ColorVisionMode): void {
    document.documentElement.dataset.cvd = mode;
}


/** Тримає data-cvd у лад з акаунтом (вибір із сайту чи телефона теж діє тут). */
export function ColorVisionSync(): null {
    const { me } = useMe();
    const mode = normalizeColorVision(me?.prefs?.color_vision);
    useEffect(() => applyColorVision(mode), [mode]);
    return null;
}

/** «Режим для дальтоників» у налаштуваннях ПК. */
export function ColorVisionPicker() {
    const { me, reload } = useMe();
    const [mode, setMode] = useState<ColorVisionMode>(normalizeColorVision(me?.prefs?.color_vision));
    const pick = (next: ColorVisionMode): void => {
        setMode(next);
        applyColorVision(next);
        api('PATCH', '/api/v1/site/settings/color-vision', { color_vision: next })
            .then(() => reload())
            .catch(() => undefined);
    };
    const active = COLOR_VISION.find((m) => m.key === mode);
    return (
        <div>
            <div role="radiogroup" aria-label="Режим для дальтоників" className="grid grid-cols-4 gap-1.5">
                {COLOR_VISION.map((m) => (
                    <button
                        key={m.key}
                        type="button"
                        role="radio"
                        aria-checked={mode === m.key}
                        onClick={() => pick(m.key)}
                        className={`rounded-xl px-3 py-2 text-left text-sm ring-1 transition ${mode === m.key ? 'bg-[#6b8afd]/20 text-white ring-[#6b8afd]/40' : 'text-white/65 ring-white/5 hover:bg-white/5'}`}
                    >
                        {m.label}
                    </button>
                ))}
            </div>
            <p className="mt-1.5 text-xs text-white/40">{active?.hint || 'Статуси й позначки — не лише кольором, а й значком.'}</p>
        </div>
    );
}
