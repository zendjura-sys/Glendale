import { X, Play, Pause, RotateCcw, RotateCw, AlignCenter, Maximize, AlignStartVertical, AlignEndVertical, AlignStartHorizontal, AlignEndHorizontal } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { IconButton } from '@/components/ui';
import { useMe } from '@/lib/me';
import { type Source, StudioEngine, uid } from './engine';
import { mediaStore } from './media-store';
import { canNest, type Rect, normAngle, resetTimer, type TimerMode, toggleTimer } from './pure';
import { FiltersPanel } from './Filters';

export function Properties({ engine, source, onChange }: { engine: StudioEngine; source: Source; onChange: () => void }) {
    const p = source.props;
    const set = (patch: Partial<Source['props']>): void => {
        Object.assign(p, patch);
        onChange();
    };
    const row = (label: string, control: ReactNode): ReactNode => (
        <label className="mb-1.5 flex items-center gap-2 text-xs text-ink/70">
            <span className="w-20 shrink-0">{label}</span>
            {control}
        </label>
    );
    const input = 'min-w-0 flex-1 rounded-lg bg-ink/5 px-2 py-1 text-sm text-ink outline-none';
    return (
        <div>
            {source.kind === 'timer' && (
                <>
                    {row(
                        'Режим',
                        <select className={input} value={p.mode ?? 'down'} onChange={(e) => set({ ...resetTimer(p), mode: e.target.value as TimerMode })}>
                            <option value="down">Зворотний відлік</option>
                            <option value="up">Секундомір</option>
                            <option value="clock">Годинник</option>
                        </select>,
                    )}
                    {(p.mode ?? 'down') === 'down' && row('Хвилин', <input type="number" min={0} max={600} step={0.5} className={input} value={(p.duration ?? 300) / 60} onChange={(e) => set({ duration: Math.max(0, Math.round(Number(e.target.value) * 60)) })} />)}
                    {(p.mode ?? 'down') !== 'clock' && (
                        <div className="mb-1.5 flex gap-1">
                            <button type="button" onClick={() => set(toggleTimer(p, Date.now()))} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-ink/5 py-1 text-xs hover:bg-ink/10">
                                {p.startedAt != null && p.pausedAt == null ? <Pause size={12} /> : <Play size={12} />}
                                {p.startedAt == null ? 'Пуск' : p.pausedAt == null ? 'Пауза' : 'Далі'}
                            </button>
                            <button type="button" onClick={() => set(resetTimer(p))} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-ink/5 py-1 text-xs hover:bg-ink/10">
                                <RotateCcw size={12} /> Скинути
                            </button>
                        </div>
                    )}
                    {row('Підпис', <input className={input} value={p.text ?? ''} placeholder="{t} — місце для часу" onChange={(e) => set({ text: e.target.value })} />)}
                </>
            )}
            {source.kind === 'counter' && (
                <>
                    <div className="mb-1.5 flex gap-1">
                        <button type="button" onClick={() => set({ value: (p.value ?? 0) - 1 })} className="flex-1 rounded-lg bg-ink/5 py-1 text-sm hover:bg-ink/10" aria-label="Мінус один">
                            −1
                        </button>
                        <span className="grid min-w-12 place-items-center font-mono text-sm tabular-nums">{p.value ?? 0}</span>
                        <button type="button" onClick={() => set({ value: (p.value ?? 0) + 1 })} className="flex-1 rounded-lg bg-ink/5 py-1 text-sm hover:bg-ink/10" aria-label="Плюс один">
                            +1
                        </button>
                        <IconButton label="Скинути лічильник" onClick={() => set({ value: 0 })}>
                            <RotateCcw size={13} />
                        </IconButton>
                    </div>
                    {row('Підпис', <input className={input} value={p.text ?? ''} placeholder="{n} — місце для числа" onChange={(e) => set({ text: e.target.value })} />)}
                </>
            )}
            {(source.kind === 'timer' || source.kind === 'counter') && (
                <>
                    {row('Розмір', <input type="range" min={16} max={240} value={p.size ?? 64} onChange={(e) => set({ size: Number(e.target.value) })} className="flex-1 accent-gc-accent" />)}
                    {row('Колір', <input type="color" value={p.color ?? '#ffffff'} onChange={(e) => set({ color: e.target.value })} />)}
                </>
            )}
            {source.kind === 'text' && (
                <>
                    {row('Текст', <input className={input} value={p.text ?? ''} onChange={(e) => set({ text: e.target.value })} />)}
                    {row('Розмір', <input type="range" min={16} max={240} value={p.size ?? 64} onChange={(e) => set({ size: Number(e.target.value) })} className="flex-1 accent-gc-accent" />)}
                    {row('Жирний', <input type="checkbox" checked={!!p.bold} onChange={(e) => set({ bold: e.target.checked })} className="accent-gc-accent" />)}
                    {row('Тло', <input type="color" value={p.background ?? '#000000'} onChange={(e) => set({ background: e.target.value })} />)}
                </>
            )}
            {(source.kind === 'goals' || source.kind === 'poll') && <p className="mb-1.5 text-[11px] text-ink/65">Живе джерело: оновлюється саме під час ефіру LiveCast.</p>}
            {(source.kind === 'text' || source.kind === 'color' || source.kind === 'goals' || source.kind === 'poll') && row(source.kind === 'goals' || source.kind === 'poll' ? 'Акцент' : 'Колір', <input type="color" value={p.color ?? '#ffffff'} onChange={(e) => set({ color: e.target.value })} />)}
            {source.kind === 'media' && (
                <>
                    <ul className="mb-1.5 space-y-0.5 text-xs text-ink/70">
                        {(p.files ?? []).map((f, i) => (
                            <li key={f.key} className="flex items-center gap-1.5 rounded-md bg-ink/[0.03] px-1.5 py-1">
                                <span className="w-4 text-ink/65 tabular-nums">{i + 1}</span>
                                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                                <button
                                    type="button"
                                    aria-label="Прибрати з плейлиста"
                                    className="text-ink/65 hover:text-ink"
                                    onClick={() => {
                                        void mediaStore.remove(f.key);
                                        set({ files: (p.files ?? []).filter((x) => x.key !== f.key) });
                                    }}
                                >
                                    <X size={12} />
                                </button>
                            </li>
                        ))}
                    </ul>
                    <button type="button" className="mb-1.5 text-xs text-gc-accent hover:underline" onClick={() => void chooseMediaFiles().then((files) => files.length && set({ files: [...(p.files ?? []), ...files] }))}>
                        + Додати файли
                    </button>
                    {row('Повтор', <input type="checkbox" checked={!!p.loop} onChange={(e) => set({ loop: e.target.checked })} className="accent-gc-accent" />)}
                    {row(
                        'Гучність',
                        <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={p.volume ?? 1}
                            onChange={(e) => {
                                source.props.volume = Number(e.target.value);
                                engine.setMediaVolume(source);
                                onChange();
                            }}
                            className="flex-1 accent-gc-accent"
                        />,
                    )}
                    <p className="mb-1.5 text-[11px] text-ink/65">Щоразу, як сцена виходить в ефір, медіа грає з початку. Звук іде в ефір.</p>
                </>
            )}
            {source.kind === 'browser' && <BrowserProps engine={engine} source={source} set={set} />}
            {source.kind === 'scene' && (
                <>
                    {row(
                        'Сцена',
                        <select
                            className={input}
                            value={p.scene ?? ''}
                            onChange={(e) => {
                                set({ scene: e.target.value });
                                engine.syncMedia();
                            }}
                        >
                            {engine.config.scenes
                                .filter((x) => x.id === p.scene || canNest(engine.config.scenes, engine.editScene.id, x.id))
                                .map((x) => (
                                    <option key={x.id} value={x.id}>
                                        {x.name}
                                    </option>
                                ))}
                        </select>,
                    )}
                    <p className="mb-1.5 text-[11px] text-ink/65">Уся сцена в цій рамці — як група: змінили сцену, і вона оновилась тут.</p>
                </>
            )}
            {['screen', 'window', 'camera', 'image', 'media', 'browser'].includes(source.kind) &&
                row(
                    'Масштаб',
                    <select className={input} value={p.fit ?? 'contain'} onChange={(e) => set({ fit: e.target.value as 'contain' | 'cover' })}>
                        <option value="contain">Вписати</option>
                        <option value="cover">Заповнити</option>
                    </select>,
                )}
            {source.kind === 'camera' && row('Дзеркало', <input type="checkbox" checked={!!p.mirror} onChange={(e) => set({ mirror: e.target.checked })} className="accent-gc-accent" />)}
            {['screen', 'window', 'camera', 'image', 'media', 'browser'].includes(source.kind) && <FiltersPanel source={source} onChange={onChange} />}
            {engine.config.vertical?.on && (
                <div className="mb-1.5 flex items-center gap-2 text-xs text-ink/70">
                    <label className="flex flex-1 items-center gap-2">
                        <input
                            type="checkbox"
                            checked={!source.v?.hidden}
                            onChange={(e) => {
                                source.v = { ...engine.vrect(source), ...(source.v ?? {}), hidden: !e.target.checked };
                                onChange();
                            }}
                            className="accent-gc-accent"
                        />
                        Показувати у 9:16
                    </label>
                    {source.v && !source.v.hidden && (
                        <button type="button" onClick={() => ((source.v = undefined), onChange())} className="text-ink/65 hover:text-ink">
                            Типове місце
                        </button>
                    )}
                </div>
            )}
            <Transform engine={engine} source={source} onChange={onChange} />
            <p className="mt-1 text-[11px] text-ink/65">
                {source.w}×{source.h} у ({source.x}, {source.y}) · Shift — довільні пропорції · Ctrl — без прилипання · Alt + ручка — обрізати
            </p>
        </div>
    );
}

/** Трансформація: поворот і швидке вирівнювання по полотну основного виходу. */
function Transform({ engine, source, onChange }: { engine: StudioEngine; source: Source; onChange: () => void }) {
    const { width, height } = engine.config.output;
    const angle = source.rotation ?? 0;
    const rotate = (deg: number): void => {
        source.rotation = normAngle(deg) || undefined;
        onChange();
    };
    const place = (patch: Partial<Rect>): void => {
        if (source.locked) return;
        Object.assign(source, patch);
        onChange();
    };
    const btn = 'grid h-7 min-w-7 place-items-center rounded-md bg-ink/5 px-1.5 text-[11px] text-ink/70 hover:bg-ink/10 hover:text-ink disabled:opacity-40';
    return (
        <div className="mt-1 mb-1.5 space-y-1.5">
            <label className="flex items-center gap-2 text-xs text-ink/70">
                <span className="w-20 shrink-0">Поворот</span>
                <input type="range" min={-180} max={180} step={1} value={angle} onChange={(e) => rotate(Number(e.target.value))} className="min-w-0 flex-1 accent-gc-accent" />
                <span className="w-9 text-right text-[11px] text-ink/65 tabular-nums">{angle}°</span>
            </label>
            <div className="flex flex-wrap gap-1">
                <button type="button" className={btn} title="Повернути на −90°" onClick={() => rotate(angle - 90)}>
                    <RotateCcw size={12} />
                </button>
                <button type="button" className={btn} title="Повернути на +90°" onClick={() => rotate(angle + 90)}>
                    <RotateCw size={12} />
                </button>
                <button type="button" className={btn} disabled={source.locked} title="По центру полотна" onClick={() => place({ x: Math.round((width - source.w) / 2), y: Math.round((height - source.h) / 2) })}>
                    <AlignCenter size={12} />
                </button>
                <button type="button" className={btn} disabled={source.locked} title="На весь кадр" onClick={() => place({ x: 0, y: 0, w: width, h: height })}>
                    <Maximize size={12} />
                </button>
                <button type="button" className={btn} disabled={source.locked} title="Ліворуч" onClick={() => place({ x: 0 })}>
                    <AlignStartVertical size={12} />
                </button>
                <button type="button" className={btn} disabled={source.locked} title="Праворуч" onClick={() => place({ x: width - source.w })}>
                    <AlignEndVertical size={12} />
                </button>
                <button type="button" className={btn} disabled={source.locked} title="Догори" onClick={() => place({ y: 0 })}>
                    <AlignStartHorizontal size={12} />
                </button>
                <button type="button" className={btn} disabled={source.locked} title="Донизу" onClick={() => place({ y: height - source.h })}>
                    <AlignEndHorizontal size={12} />
                </button>
            </div>
        </div>
    );
}

/** Вибір відео чи аудіо: файли одразу кладуться в IndexedDB, повертаються ключі й назви. */
export function chooseMediaFiles(): Promise<{ key: string; name: string }[]> {
    return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'video/*,audio/*';
        input.multiple = true;
        input.onchange = async () => {
            const out: { key: string; name: string }[] = [];
            for (const file of Array.from(input.files ?? [])) {
                const key = `media-${uid()}`;
                await mediaStore.put(key, file);
                out.push({ key, name: file.name });
            }
            resolve(out);
        };
        input.click();
    });
}

/** «Браузер»: посилання застосовується кнопкою (а не на кожну літеру), розмір сторінки, свій CSS і готові віджети GameCon. */
function BrowserProps({ engine, source, set }: { engine: StudioEngine; source: Source; set: (patch: Partial<Source['props']>) => void }) {
    const p = source.props;
    const [url, setUrl] = useState(p.url ?? '');
    const [css, setCss] = useState(p.css ?? '');
    useEffect(() => {
        setUrl(p.url ?? '');
        setCss(p.css ?? '');
    }, [source.id, p.url, p.css]);
    const field = 'min-w-0 rounded-lg bg-ink/5 px-2 py-1 text-sm text-ink outline-none';
    const { sections } = useMe();
    const base = engine.broadcastId ? `https://gamecon.online/embed/livecast/${engine.broadcastId}` : null;
    const presets = base
        ? [
              { label: 'Цілі ефіру', url: `${base}/goals` },
              { label: 'Чат ефіру', url: `${base}/chat` },
              { label: 'Нові підписники', url: `${base}/subscribers` },
              // Розділу «Моменти» немає в режимі — немає й віджета.
              ...(sections?.includes('moments') ? [{ label: 'Момент дня', url: `${base}/moment` }] : []),
          ]
        : [];
    const apply = (): void => set({ url: url.trim(), css });
    return (
        <div className="mb-1.5 space-y-1.5 text-xs text-ink/70">
            <form
                className="flex gap-1"
                onSubmit={(e) => {
                    e.preventDefault();
                    apply();
                }}
            >
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… (алерти, чат, віджет донатів)" aria-label="Посилання" className={`${field} flex-1`} />
                <button type="submit" className="rounded-lg bg-gc-accent/20 px-2 text-xs font-semibold ring-1 ring-gc-accent/40 hover:bg-gc-accent/30">
                    Відкрити
                </button>
            </form>
            {presets.length > 0 && (
                <div className="flex flex-wrap gap-1">
                    {presets.map((x) => (
                        <button key={x.url} type="button" onClick={() => (setUrl(x.url), set({ url: x.url }))} className="rounded-full bg-ink/5 px-2 py-0.5 hover:bg-ink/10">
                            GameCon · {x.label}
                        </button>
                    ))}
                </div>
            )}
            <div className="flex items-center gap-1.5">
                <span className="shrink-0">Сторінка</span>
                <input type="number" min={64} max={1920} value={p.pw ?? 800} onChange={(e) => set({ pw: Number(e.target.value) })} aria-label="Ширина сторінки" className={`${field} w-20`} />
                ×
                <input type="number" min={64} max={1080} value={p.ph ?? 600} onChange={(e) => set({ ph: Number(e.target.value) })} aria-label="Висота сторінки" className={`${field} w-20`} />
                <button type="button" onClick={() => void window.gamecon.studio.browserReload(source.id)} className="ml-auto text-gc-accent hover:underline">
                    Оновити
                </button>
            </div>
            <textarea value={css} onChange={(e) => setCss(e.target.value)} onBlur={apply} rows={2} placeholder="Свій CSS, напр. body { background: transparent }" aria-label="Свій CSS" className={`${field} w-full font-mono text-[11px]`} />
        </div>
    );
}
