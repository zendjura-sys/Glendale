import { Palette, X, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Fragment, type ReactNode, useState } from 'react';
import { type Source, uid } from './engine';
import { mediaStore } from './media-store';
import { CHROMA_DEFAULT, hasFilters, type MaskShape, parseCube, type VideoFilters } from './pure';

/** Фільтри відео джерела: хромакей, кольорокорекція, обрізка, розмиття, прозорість. */
export function FiltersPanel({ source, onChange }: { source: Source; onChange: () => void }) {
    const f = source.filters ?? {};
    const update = (patch: Partial<VideoFilters>): void => {
        source.filters = { ...f, ...patch };
        onChange();
    };
    const crop = f.crop ?? { l: 0, t: 0, r: 0, b: 0 };
    const chroma = f.chroma ?? { ...CHROMA_DEFAULT, on: false };
    const mask = f.mask ?? { shape: 'none' as MaskShape, radius: 0.12 };
    const [lutError, setLutError] = useState<string | null>(null);
    const loadLut = async (file: File): Promise<void> => {
        setLutError(null);
        if (file.size > 8 * 1024 * 1024 || !parseCube(await file.text())) return setLutError('Це не LUT .cube (3D, до 65³).');
        const key = `lut:${uid()}`;
        await mediaStore.put(key, file);
        if (f.lut) void mediaStore.remove(f.lut.key);
        update({ lut: { key, name: file.name.replace(/\.cube$/i, ''), strength: 1 } });
    };
    const slider = (label: string, value: number, min: number, max: number, step: number, apply: (v: number) => void, unit = ''): ReactNode => (
        <label className="mb-1 flex items-center gap-2 text-xs text-ink/70">
            <span className="w-20 shrink-0">{label}</span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => apply(Number(e.target.value))} className="min-w-0 flex-1 accent-gc-accent" />
            <span className="w-10 text-right text-[11px] text-ink/65 tabular-nums">
                {Math.round(value * (unit === '%' && max <= 1 ? 100 : 1))}
                {unit}
            </span>
        </label>
    );
    return (
        <details className="mt-1 mb-1.5 rounded-lg bg-ink/[0.03] px-2 py-1.5" open={hasFilters(source.filters)}>
            <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-ink/75 select-none">
                <SlidersHorizontal size={12} /> Фільтри {hasFilters(source.filters) && <span className="text-[11px] font-normal text-gc-accent">увімкнено</span>}
            </summary>
            <div className="mt-2">
                <label className="mb-1 flex items-center gap-2 text-xs text-ink/75">
                    <input type="checkbox" checked={chroma.on} onChange={(e) => update({ chroma: { ...chroma, on: e.target.checked } })} className="accent-gc-accent" />
                    Хромакей (прибрати фон)
                    {chroma.on && <input type="color" value={chroma.color} onChange={(e) => update({ chroma: { ...chroma, color: e.target.value } })} className="ml-auto h-5 w-7" aria-label="Колір фону" />}
                </label>
                {chroma.on && (
                    <>
                        {slider('Схожість', chroma.similarity, 0.05, 1, 0.01, (v) => update({ chroma: { ...chroma, similarity: v } }), '%')}
                        {slider('Згладжування', chroma.smoothness, 0, 0.5, 0.01, (v) => update({ chroma: { ...chroma, smoothness: v } }), '%')}
                    </>
                )}
                {['camera', 'media', 'image'].includes(source.kind) && (
                    <>
                        <div className="mt-1.5 mb-1 text-[13px] font-semibold text-ink/70">ШІ-фон без зеленого екрана</div>
                        <div className="mb-1 flex gap-1">
                            {(
                                [
                                    ['off', 'Вимк.'],
                                    ['blur', 'Розмити'],
                                    ['remove', 'Прибрати'],
                                ] as const
                            ).map(([id, label]) => (
                                <button
                                    key={id}
                                    type="button"
                                    aria-pressed={(f.bg?.mode ?? 'off') === id}
                                    onClick={() => update({ bg: id === 'off' ? undefined : { mode: id, blur: f.bg?.blur ?? 14 } })}
                                    className={`flex-1 rounded-md px-1.5 py-1 text-[11px] ring-1 ${(f.bg?.mode ?? 'off') === id ? 'bg-gc-accent/25 text-ink ring-gc-accent/50' : 'text-ink/70 ring-ink/10 hover:bg-ink/5'}`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        {f.bg?.mode === 'blur' && slider('Сила', f.bg.blur, 2, 40, 1, (v) => update({ bg: { mode: 'blur', blur: v } }), 'px')}
                    </>
                )}
                <div className="mt-1.5 mb-1 text-[13px] font-semibold text-ink/70">Колір</div>
                {f.lut ? (
                    <>
                        <div className="mb-1 flex items-center gap-2 text-xs text-ink/75">
                            <Palette size={12} className="shrink-0 text-gc-accent" />
                            <span className="min-w-0 flex-1 truncate" title={f.lut.name}>
                                LUT: {f.lut.name}
                            </span>
                            <button
                                type="button"
                                aria-label="Прибрати LUT"
                                onClick={() => {
                                    void mediaStore.remove(f.lut!.key);
                                    update({ lut: undefined });
                                }}
                                className="text-ink/65 hover:text-ink"
                            >
                                <X size={12} />
                            </button>
                        </div>
                        {slider('Сила LUT', f.lut.strength, 0, 1, 0.01, (v) => update({ lut: { ...f.lut!, strength: v } }), '%')}
                    </>
                ) : (
                    <label className="mb-1 flex cursor-pointer items-center gap-1.5 text-xs text-ink/70 hover:text-ink">
                        <Palette size={12} /> Завантажити LUT (.cube)
                        <input type="file" accept=".cube" className="hidden" onChange={(e) => e.target.files?.[0] && void loadLut(e.target.files[0])} />
                    </label>
                )}
                {lutError && <p className="mb-1 text-[11px] text-rose-300">{lutError}</p>}
                {slider('Яскравість', f.brightness ?? 100, 0, 200, 1, (v) => update({ brightness: v }), '%')}
                {slider('Контраст', f.contrast ?? 100, 0, 200, 1, (v) => update({ contrast: v }), '%')}
                {slider('Насиченість', f.saturate ?? 100, 0, 200, 1, (v) => update({ saturate: v }), '%')}
                {slider('Відтінок', f.hue ?? 0, -180, 180, 1, (v) => update({ hue: v }), '°')}
                {slider('Розмиття', f.blur ?? 0, 0, 30, 1, (v) => update({ blur: v }), 'px')}
                {slider('Прозорість', f.opacity ?? 1, 0, 1, 0.01, (v) => update({ opacity: v }), '%')}
                <div className="mt-1.5 mb-1 text-[13px] font-semibold text-ink/70">Маска</div>
                <div className="mb-1 flex gap-1">
                    {(
                        [
                            ['none', 'Без маски'],
                            ['circle', 'Коло'],
                            ['rounded', 'Кути'],
                        ] as const
                    ).map(([id, label]) => (
                        <button
                            key={id}
                            type="button"
                            aria-pressed={mask.shape === id}
                            onClick={() => update({ mask: id === 'none' ? undefined : { ...mask, shape: id } })}
                            className={`flex-1 rounded-md px-1.5 py-1 text-[11px] ring-1 ${mask.shape === id ? 'bg-gc-accent/25 text-ink ring-gc-accent/50' : 'text-ink/70 ring-ink/10 hover:bg-ink/5'}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                {mask.shape === 'rounded' && slider('Радіус', mask.radius, 0.02, 0.5, 0.01, (v) => update({ mask: { ...mask, radius: v } }), '%')}
                <div className="mt-1.5 mb-1 text-[13px] font-semibold text-ink/70">Обрізка країв</div>
                {(['l', 't', 'r', 'b'] as const).map((side) => (
                    <Fragment key={side}>{slider({ l: 'Ліворуч', t: 'Зверху', r: 'Праворуч', b: 'Знизу' }[side], crop[side], 0, 0.45, 0.01, (v) => update({ crop: { ...crop, [side]: v } }), '%')}</Fragment>
                ))}
                {hasFilters(source.filters) && (
                    <button type="button" onClick={() => ((source.filters = undefined), onChange())} className="mt-1 flex items-center gap-1 text-xs text-ink/65 hover:text-ink">
                        <RotateCcw size={11} /> Скинути фільтри
                    </button>
                )}
            </div>
        </details>
    );
}
