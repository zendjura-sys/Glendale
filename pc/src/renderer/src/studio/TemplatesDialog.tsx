import { Check, Download, Gauge, Palette, Trash2, Upload, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { IconButton } from '@/components/ui';
import { recommendBitrate } from '../../../main/encoders';
import { addCollection } from './collections';
import { type StudioEngine, uid } from './engine';
import { buildTemplate, backgroundSvg, contrastOn, exportTheme, parseTheme, styleOf, TEMPLATE_STYLES, type Theme, THEME_MAX_BYTES } from './templates';

const input = 'min-w-0 rounded-lg bg-white/5 px-2 py-1.5 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-neon-cyan/50';

const readImage = (accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'): Promise<string | null> =>
    new Promise((resolve) => {
        const el = document.createElement('input');
        el.type = 'file';
        el.accept = accept;
        el.onchange = () => {
            const file = el.files?.[0];
            if (!file) return resolve(null);
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.readAsDataURL(file);
        };
        el.click();
    });

/**
 * «Шаблони й теми»: готові сцени GameCon («Скоро почнемо», «Гра», «Перерва», «Кінець») в обраній темі —
 * вбудованій або своїй (стример завантажує файл теми або збирає її тут: кольори, шрифт, свій фон, рамка, плашка).
 * Під час першого запуску — майстер: спершу тест інтернету й кодувальника, потім оформлення.
 * Шаблон додається новою колекцією сцен — наявні сцени не змінюються.
 */
export function TemplatesDialog({ engine, firstRun, onChange, onClose }: { engine: StudioEngine; firstRun: boolean; onChange: () => void; onClose: () => void }) {
    const config = engine.config;
    const themes = (config.themes ??= []);
    const [step, setStep] = useState<'check' | 'look'>(firstRun ? 'check' : 'look');
    const [themeId, setThemeId] = useState(themes.at(-1)?.id ?? 'graphite');
    const [title, setTitle] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<Theme | null>(null);
    const [busy, setBusy] = useState(false);
    const theme = styleOf(themeId, themes);

    const loadFile = (): void => {
        const el = document.createElement('input');
        el.type = 'file';
        el.accept = '.json,application/json';
        el.onchange = async () => {
            const file = el.files?.[0];
            if (!file) return;
            try {
                if (file.size > THEME_MAX_BYTES * 1.4) throw new Error('Файл теми завеликий.');
                const t = parseTheme(JSON.parse(await file.text()), uid);
                themes.push(t);
                setThemeId(t.id);
                setError(null);
                onChange();
            } catch (e) {
                setError(e instanceof SyntaxError ? 'Файл пошкоджений — це не JSON.' : (e as Error).message);
            }
        };
        el.click();
    };
    const download = (t: Theme): void => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([exportTheme(t)], { type: 'application/json' }));
        a.download = `${t.name.replace(/[^\w\-а-яіїєґ ]+/gi, '_')}.gctheme.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const remove = (t: Theme): void => {
        if (!window.confirm(`Видалити тему «${t.name}»? Уже створені сцени лишаться.`)) return;
        config.themes = themes.filter((x) => x.id !== t.id);
        if (themeId === t.id) setThemeId('graphite');
        onChange();
    };
    const saveEditing = (): void => {
        if (!editing) return;
        const i = themes.findIndex((t) => t.id === editing.id);
        if (i >= 0) themes[i] = editing;
        else themes.push(editing);
        setThemeId(editing.id);
        setEditing(null);
        onChange();
    };

    const create = async (): Promise<void> => {
        setBusy(true);
        try {
            // Основний екран і перша камера — одразу в сцену «Гра» (поміняти можна у властивостях).
            const screens = await window.gamecon.studio.sources().catch(() => []);
            const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === 'videoinput' && !d.label.startsWith('GameCon LiveCast'));
            const scenes = buildTemplate(config.output, { theme, title, captureId: screens.find((s) => s.kind === 'screen')?.id, cameraId: cams[0]?.deviceId ?? null });
            addCollection(config, `${theme.name}${title.trim() ? ` · ${title.trim()}` : ''}`, scenes, scenes[1].id, uid);
            config.setup = true;
            engine.reloadScenes();
            onChange();
            onClose();
        } finally {
            setBusy(false);
        }
    };
    const close = (): void => {
        if (firstRun) {
            config.setup = true;
            onChange();
        }
        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm" onClick={close}>
            <div className="w-[760px] max-w-[94%] rounded-2xl bg-obsidian-solid/95 p-4 ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-3 flex items-center gap-2">
                    <h2 className="flex-1 font-semibold">{firstRun ? (step === 'check' ? 'Перший запуск · 1/2 · інтернет і залізо' : 'Перший запуск · 2/2 · оформлення') : 'Шаблони сцен і теми'}</h2>
                    <IconButton label={firstRun ? 'Пропустити' : 'Закрити'} onClick={close}>
                        <X size={16} />
                    </IconButton>
                </div>
                {step === 'check' ? (
                    <CheckStep engine={engine} onChange={onChange} onNext={() => setStep('look')} />
                ) : editing ? (
                    <ThemeEditor theme={editing} onChange={setEditing} onSave={saveEditing} onCancel={() => setEditing(null)} />
                ) : (
                    <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                            {[...TEMPLATE_STYLES, ...themes].map((t) => (
                                <div key={t.id} className={`group relative overflow-hidden rounded-xl ring-2 transition ${t.id === themeId ? 'ring-[color:var(--a)]' : 'ring-white/10 hover:ring-white/25'}`} style={{ ['--a' as string]: t.accent }}>
                                    <button type="button" onClick={() => setThemeId(t.id)} className="block w-full text-left" aria-pressed={t.id === themeId}>
                                        <ThemePreview theme={t} />
                                        <span className="flex items-center gap-1.5 bg-black/40 px-2 py-1.5 text-xs font-medium">
                                            {t.id === themeId && <Check size={12} style={{ color: t.accent }} />}
                                            <span className="truncate">{t.name}</span>
                                            {t.custom && <span className="ml-auto text-[10px] text-white/40">своя</span>}
                                        </span>
                                    </button>
                                    {t.custom && (
                                        <span className="absolute top-1 right-1 hidden gap-0.5 rounded-lg bg-black/60 p-0.5 group-hover:flex">
                                            <MiniButton label="Змінити тему" onClick={() => setEditing({ ...t, images: { ...t.images } })}>
                                                <Palette size={12} />
                                            </MiniButton>
                                            <MiniButton label="Зберегти у файл" onClick={() => download(t)}>
                                                <Download size={12} />
                                            </MiniButton>
                                            <MiniButton label="Видалити тему" onClick={() => remove(t)}>
                                                <Trash2 size={12} />
                                            </MiniButton>
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            <button type="button" onClick={loadFile} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-white/15 hover:bg-white/5">
                                <Upload size={13} /> Завантажити тему
                            </button>
                            <button
                                type="button"
                                onClick={() => setEditing({ ...theme, id: uid(), name: theme.custom ? `${theme.name} 2` : 'Моя тема', custom: true, images: { ...theme.images } })}
                                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-white/15 hover:bg-white/5"
                            >
                                <Palette size={13} /> Створити свою
                            </button>
                            <span className="self-center text-[11px] text-white/40">Файл теми — .gctheme.json: кольори, шрифт і свої картинки фону, рамки камери й плашки.</span>
                        </div>
                        <label className="flex items-center gap-2 text-sm text-white/60">
                            Назва ефіру на плашці
                            <input className={`${input} flex-1`} value={title} maxLength={60} placeholder="напр. GTA V · RP-вечір" onChange={(e) => setTitle(e.target.value)} />
                        </label>
                        <p className="text-[11px] text-white/40">Буде нова колекція зі сценами «Скоро почнемо» (з відліком 5:00), «Гра» (екран, камера в рамці, плашка), «Перерва» і «Кінець». Ваші сцени лишаться в попередній колекції.</p>
                        {error && <p className="text-xs text-rose-300">{error}</p>}
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={close} className="rounded-lg px-3 py-1.5 text-sm text-white/60 hover:bg-white/5">
                                {firstRun ? 'Без шаблону' : 'Скасувати'}
                            </button>
                            <button type="button" disabled={busy} onClick={() => void create()} className="rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-50" style={{ background: theme.accent, color: theme.onAccent ?? contrastOn(theme.accent) }}>
                                Створити сцени
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function MiniButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" title={label} aria-label={label} onClick={onClick} className="grid h-6 w-6 place-items-center rounded-md text-white/70 hover:bg-white/15 hover:text-white">
            {children}
        </button>
    );
}

/** Мініатюра теми: фон, плашка й рамка камери в пропорції 16:9. */
function ThemePreview({ theme }: { theme: Theme }) {
    const bg = theme.images?.background ?? backgroundSvg(theme, 320, 180);
    return (
        <span className="relative block aspect-video overflow-hidden">
            <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute right-[6%] bottom-[8%] block aspect-video w-[34%] rounded-md bg-black/50" style={{ boxShadow: `0 0 0 2px ${theme.accent}, 0 0 12px ${theme.accent}80` }} />
            <span className="absolute top-[8%] left-[4%] flex h-[14%] w-[44%] items-center gap-1 rounded-full bg-black/60 px-1">
                <span className="aspect-square h-[70%] rounded-full" style={{ background: `linear-gradient(90deg, ${theme.accent}, ${theme.second})` }} />
                <span className="h-[18%] flex-1 rounded-full bg-white/50" />
            </span>
        </span>
    );
}

/** Своя тема: назва, кольори, шрифт і свої картинки (порожньо — малюємо фірмові з кольорами теми). */
function ThemeEditor({ theme, onChange, onSave, onCancel }: { theme: Theme; onChange: (t: Theme) => void; onSave: () => void; onCancel: () => void }) {
    const set = (patch: Partial<Theme>): void => onChange({ ...theme, ...patch });
    const color = (label: string, value: string, apply: (v: string) => void): ReactNode => (
        <label className="flex items-center gap-2 text-xs text-white/60">
            <input type="color" value={value} onChange={(e) => apply(e.target.value)} className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent" />
            {label}
        </label>
    );
    const image = (key: 'background' | 'frame' | 'plate', label: string, hint: string): ReactNode => {
        const src = theme.images?.[key];
        return (
            <div className="flex items-center gap-2 rounded-xl bg-white/[0.03] p-2 ring-1 ring-white/[0.06]">
                <span className="grid h-10 w-16 shrink-0 place-items-center overflow-hidden rounded-md bg-black/40 text-[10px] text-white/30">{src ? <img src={src} alt="" className="h-full w-full object-cover" /> : 'фірмова'}</span>
                <span className="min-w-0 flex-1">
                    <span className="block text-sm">{label}</span>
                    <span className="block truncate text-[11px] text-white/40">{hint}</span>
                </span>
                <button type="button" className="rounded-lg px-2 py-1 text-xs ring-1 ring-white/15 hover:bg-white/5" onClick={() => void readImage().then((v) => v && set({ images: { ...theme.images, [key]: v } }))}>
                    {src ? 'Замінити' : 'Своя картинка'}
                </button>
                {src && (
                    <MiniButton label="Повернути фірмову" onClick={() => set({ images: { ...theme.images, [key]: undefined } })}>
                        <X size={12} />
                    </MiniButton>
                )}
            </div>
        );
    };
    return (
        <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
            <div className="min-w-0 space-y-2">
                <span className="block overflow-hidden rounded-xl ring-1 ring-white/10">
                    <ThemePreview theme={theme} />
                </span>
                <input className={`${input} w-full`} value={theme.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} aria-label="Назва теми" />
                {color('Акцент (рамка, LIVE)', theme.accent, (v) => set({ accent: v }))}
                {color('Другий колір (відлік, підписи)', theme.second, (v) => set({ second: v }))}
                {color('Фон — зверху', theme.bg[0], (v) => set({ bg: [v, theme.bg[1]] }))}
                {color('Фон — знизу', theme.bg[1], (v) => set({ bg: [theme.bg[0], v] }))}
                <label className="flex items-center gap-2 text-xs text-white/60">
                    Шрифт
                    <select className={`${input} flex-1`} value={theme.font ?? 'Segoe UI'} onChange={(e) => set({ font: e.target.value })}>
                        {['Segoe UI', 'Bahnschrift', 'Arial Black', 'Impact', 'Consolas', 'Georgia'].map((f) => (
                            <option key={f} value={f}>
                                {f}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
                {image('background', 'Фон', '16:9, напр. 1920×1080 — «Скоро почнемо», «Перерва», «Кінець»')}
                {image('frame', 'Рамка камери', 'PNG з прозорою серединою, 16:9')}
                {image('plate', 'Плашка назви', 'PNG ~760×92, ліва частина — під лого')}
                <p className="text-[11px] text-white/40">Тему можна зберегти у файл і поділитися з іншими стримерами — вони завантажать її кнопкою «Завантажити тему».</p>
                <div className="mt-auto flex justify-end gap-2">
                    <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-sm text-white/60 hover:bg-white/5">
                        Скасувати
                    </button>
                    <button type="button" onClick={onSave} disabled={!theme.name.trim()} className="rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-50" style={{ background: theme.accent, color: contrastOn(theme.accent) }}>
                        Зберегти тему
                    </button>
                </div>
            </div>
        </div>
    );
}

/** Крок 1 майстра: тест інтернету → бітрейт, найкращий кодувальник, роздільність під залізо. */
function CheckStep({ engine, onChange, onNext }: { engine: StudioEngine; onChange: () => void; onNext: () => void }) {
    const [net, setNet] = useState<string>('Міряємо швидкість…');
    const [enc, setEnc] = useState<string>('Шукаємо відеокарту…');
    const [cpu, setCpu] = useState<string>('…');
    useEffect(() => {
        let alive = true;
        const out = engine.config.output;
        void window.gamecon.studio.encoders().then((list) => {
            if (!alive) return;
            const best = list[0];
            engine.config.encoder = { id: best?.id ?? 'x264', preset: 'balanced' };
            setEnc(best && best.id !== 'x264' ? `${best.label} — кодує відеокарта, процесор вільний для гри` : 'Відеокарту для кодування не знайдено — кодуватиме процесор');
            onChange();
        });
        void window.gamecon.studio.system().then((s) => alive && setCpu(`${navigator.hardwareConcurrency || '?'} потоків · зараз ${s.cpu}%${s.diskFreeGb != null ? ` · вільно ${Math.round(s.diskFreeGb)} ГБ` : ''}`));
        void window.gamecon.studio.speedTest().then((r) => {
            if (!alive) return;
            if (!r.ok || !r.kbps) return setNet(r.message ?? 'Не вдалося виміряти — бітрейт лишаємо 6000 кбіт/с.');
            // Повільний інтернет — знижуємо до 720p, щоб картинка не сипалась.
            if (r.kbps < 4500 && out.height > 720) {
                out.width = 1280;
                out.height = 720;
                engine.resize();
            }
            out.bitrate = recommendBitrate(r.kbps, out.height, out.fps);
            setNet(`${(r.kbps / 1000).toFixed(1)} Мбіт/с вивантаження → ${out.height}p, ${out.bitrate} кбіт/с`);
            onChange();
        });
        return () => {
            alive = false;
        };
    }, [engine, onChange]);
    const row = (label: string, value: string): ReactNode => (
        <div className="flex items-start gap-3 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.06]">
            <Gauge size={16} className="mt-0.5 shrink-0 text-[#22d3ee]" />
            <span className="w-28 shrink-0 text-sm text-white/60">{label}</span>
            <span className="text-sm">{value}</span>
        </div>
    );
    return (
        <div className="space-y-2">
            {row('Інтернет', net)}
            {row('Кодування', enc)}
            {row('Процесор', cpu)}
            <p className="text-[11px] text-white/40">Усе це можна змінити пізніше в «Запис і якість».</p>
            <div className="flex justify-end">
                <button type="button" onClick={onNext} className="rounded-lg bg-[#6b8afd] px-3 py-1.5 text-sm font-semibold text-white">
                    Далі — оформлення
                </button>
            </div>
        </div>
    );
}
