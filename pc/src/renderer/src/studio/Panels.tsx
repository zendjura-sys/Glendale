import { Activity, Plus, Trash2, Upload, X, LayoutTemplate } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CaptureSource } from '../../../preload';
import { IconButton } from '@/components/ui';
import { api } from '@/lib/api';
import { type Scene, type StudioConfig, StudioEngine, uid } from './engine';
import { addCollection, captureProfile, ensureCollections, removeCollection, switchCollection } from './collections';
import { mediaStore } from './media-store';
import { TemplatesDialog } from './TemplatesDialog';
import { importObs, type ObsCollection } from './obs-import';
import { type AutoSwitch, type FfmpegProgress, healthWarnings, parseFfmpegProgress, TRANSITIONS, type TransitionKind } from './pure';
import { useEscape } from '@/lib/escape';
import { askText } from '@/components/kit';

/** Вибір екрана чи вікна для захоплення — мініатюри від Windows. */
export function CapturePicker({ kind, onPick, onClose }: { kind: 'screen' | 'window'; onPick: (c: CaptureSource) => void; onClose: () => void }) {
    useEscape(onClose);
    const [sources, setSources] = useState<CaptureSource[] | null>(null);
    useEffect(() => {
        void window.gamecon.studio.sources().then((all) => setSources(all.filter((s) => s.kind === kind)));
    }, [kind]);
    return (
        <div className="absolute inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
            <div className="w-[760px] max-w-[92%] rounded-2xl bg-gc-pop p-4 ring-1 ring-ink/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-3 flex items-center">
                    <h2 className="flex-1 font-semibold">{kind === 'screen' ? 'Оберіть екран' : 'Оберіть вікно'}</h2>
                    <IconButton label="Закрити" onClick={onClose}>
                        <X size={16} />
                    </IconButton>
                </div>
                <div className="grid max-h-[60vh] grid-cols-3 gap-3 overflow-y-auto">
                    {sources === null && <p className="text-sm text-ink/65">Шукаємо…</p>}
                    {sources?.map((s) => (
                        <button key={s.id} type="button" onClick={() => onPick(s)} className="rounded-xl p-2 text-left ring-1 ring-ink/10 hover:bg-ink/5 hover:ring-gc-accent/50">
                            <img src={s.thumbnail} alt="" draggable={false} className="aspect-video w-full rounded-lg bg-black object-contain" />
                            <span className="mt-1.5 flex items-center gap-1.5 truncate text-xs">
                                {s.icon && <img src={s.icon} alt="" className="h-4 w-4" />}
                                {s.name}
                            </span>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}

/** Автоперемикач сцен: що показувати, коли гра у фокусі, коли її немає, і правила для окремих ігор. */
/**
 * Пульт з телефона: сервер у локальній мережі, QR з посиланням; студія надсилає йому стан
 * (сцени, звук, запис), дії телефона приходять як гарячі клавіші.
 */
export function RemotePanel({ engine }: { engine: StudioEngine }) {
    const [remote, setRemote] = useState<{ url: string; qr: string } | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [show, setShow] = useState(false);
    const config = engine.config;
    const toggle = async (on: boolean): Promise<void> => {
        setNote(null);
        const r = await window.gamecon.studio.remote(on);
        if (!on || !r) return setRemote(null);
        if (!r.ok || !r.url || !r.qr) return setNote(r.message ?? 'Не вдалося увімкнути пульт.');
        // Кожен новий сервер починає без стану, навіть якщо сцени не змінилися.
        last.current = '';
        setRemote({ url: r.url, qr: r.qr });
        setShow(true);
    };
    useEffect(() => () => void window.gamecon.studio.remote(false), []);
    // Стан для телефона — лише коли щось змінилось.
    const last = useRef('');
    useEffect(() => {
        if (!remote) return;
        const state = {
            scenes: config.scenes.map((s) => ({ name: s.name, active: s.id === config.active })),
            mic: { muted: config.mic.muted, enabled: config.mic.enabled },
            desktop: { muted: config.desktop.muted, enabled: config.desktop.enabled && !engine.programs.channels.size },
            recording: engine.recording,
            live: engine.live,
            rtmp: engine.rtmp,
            studioMode: !!config.studioMode,
            replay: engine.replaying,
        };
        const json = JSON.stringify(state);
        if (json === last.current) return;
        last.current = json;
        window.gamecon.studio.remoteState(state);
    });
    return (
        <div className="mt-1">
            <label className="flex items-center gap-2 text-xs text-ink/70" title="Керуйте сценами, мікрофоном і записом з телефона в тій самій мережі">
                <input type="checkbox" checked={!!remote} onChange={(e) => void toggle(e.target.checked)} className="accent-gc-accent" />
                Пульт стріму
                {remote && (
                    <button type="button" onClick={() => setShow((v) => !v)} className="ml-auto text-[11px] text-gc-accent hover:underline">
                        {show ? 'сховати QR' : 'QR'}
                    </button>
                )}
            </label>
            {note && <p className="mt-1 text-[11px] text-rose-300">{note}</p>}
            {remote && show && (
                <div className="mt-1.5 flex items-start gap-2 rounded-lg bg-ink/[0.04] p-2 ring-1 ring-ink/10">
                    <img src={remote.qr} alt="QR-код пульта" className="h-24 w-24 shrink-0 rounded-md" />
                    <p className="min-w-0 text-[11px] leading-snug text-ink/65">
                        Скануйте телефоном у тій самій мережі Wi-Fi. Ключ у посиланні діє, поки пульт увімкнено.
                    </p>
                </div>
            )}
        </div>
    );
}

export function AutoSwitchPanel({ config, onChange }: { config: StudioConfig; onChange: () => void }) {
    const auto: AutoSwitch = config.autoSwitch ?? { enabled: false, game: config.scenes[0]?.id ?? '', idle: config.scenes.find((s) => /перерв/i.test(s.name))?.id ?? '', rules: [] };
    const set = (patch: Partial<AutoSwitch>): void => {
        config.autoSwitch = { ...auto, ...patch };
        onChange();
    };
    const select = 'min-w-0 flex-1 rounded-md bg-ink/5 px-1.5 py-1 text-xs text-ink outline-none';
    const scenes = (value: string, change: (id: string) => void, none?: string) => (
        <select className={select} value={value} onChange={(e) => change(e.target.value)}>
            {none && <option value="">{none}</option>}
            {config.scenes.map((s) => (
                <option key={s.id} value={s.id}>
                    {s.name}
                </option>
            ))}
        </select>
    );
    return (
        <div className="mt-1">
            <label className="flex items-center gap-2 text-xs text-ink/70" title="Сцена змінюється сама, коли гра виходить у фокус або згортається">
                <input type="checkbox" checked={auto.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="accent-gc-accent" />
                Автоперемикання сцен
            </label>
            {auto.enabled && (
                <div className="mt-1.5 space-y-1 text-[11px] text-ink/65">
                    <div className="flex items-center gap-1.5">
                        <span className="w-16 shrink-0">Гра</span>
                        {scenes(auto.game, (game) => set({ game }), 'не змінювати')}
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="w-16 shrink-0">Без гри</span>
                        {scenes(auto.idle, (idle) => set({ idle }), 'не змінювати')}
                    </div>
                    {auto.rules.map((r, i) => (
                        <div key={i} className="flex items-center gap-1">
                            <input
                                value={r.match}
                                placeholder="Назва гри"
                                aria-label="Назва гри містить"
                                onChange={(e) => set({ rules: auto.rules.map((x, j) => (j === i ? { ...x, match: e.target.value } : x)) })}
                                className="min-w-0 flex-1 rounded-md bg-ink/5 px-1.5 py-1 text-xs text-ink outline-none"
                            />
                            <span className="text-ink/65">→</span>
                            {scenes(r.scene, (scene) => set({ rules: auto.rules.map((x, j) => (j === i ? { ...x, scene } : x)) }))}
                            <button type="button" aria-label="Прибрати правило" onClick={() => set({ rules: auto.rules.filter((_, j) => j !== i) })} className="rounded p-1 text-ink/65 hover:text-ink">
                                <X size={12} />
                            </button>
                        </div>
                    ))}
                    <button type="button" onClick={() => set({ rules: [...auto.rules, { match: '', scene: config.scenes[0]?.id ?? '' }] })} className="text-gc-accent hover:underline">
                        + Правило для гри
                    </button>
                </div>
            )}
        </div>
    );
}

/** Стінгер (відео з файлу) і свій перехід для сцени, яку зараз правлять. */
export function SceneTransition({ engine, scene, onChange }: { engine: StudioEngine; scene: Scene; onChange: () => void }) {
    const config = engine.config;
    const usesStinger = config.transitionKind === 'stinger' || config.scenes.some((s) => s.transitionKind === 'stinger');
    const select = 'mt-1 w-full rounded-lg bg-ink/5 px-2 py-1 text-sm text-ink outline-none';
    const pick = (file: File | undefined): void => {
        if (!file) return;
        void mediaStore.put('stinger', file).then(() => {
            engine.setStinger(file);
            config.stinger = { name: file.name, cutAt: config.stinger?.cutAt ?? 500 };
            onChange();
        });
    };
    const length = engine.stingerLength;
    return (
        <div className="mt-3 space-y-2 text-xs text-ink/65">
            {usesStinger && (
                <div className="rounded-lg bg-ink/[0.03] p-2">
                    <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-ink/70">{config.stinger?.name ?? 'Відео не обрано'}</span>
                        <label className="cursor-pointer text-gc-accent hover:underline">
                            {config.stinger ? 'Змінити' : 'Обрати відео'}
                            <input type="file" accept="video/webm,video/mp4,video/quicktime" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
                        </label>
                    </div>
                    {config.stinger && length > 0 && (
                        <label className="mt-1.5 block">
                            Зміна сцени на {config.stinger.cutAt} мс із {length}
                            <input
                                type="range"
                                min={0}
                                max={length}
                                step={20}
                                value={Math.min(config.stinger.cutAt, length)}
                                onChange={(e) => ((config.stinger = { ...config.stinger!, cutAt: Number(e.target.value) }), onChange())}
                                className="mt-1 w-full accent-gc-accent"
                            />
                        </label>
                    )}
                </div>
            )}
            <label className="block">
                Перехід до «{scene.name}»
                <select
                    value={scene.transitionKind ?? ''}
                    onChange={(e) => {
                        scene.transitionKind = (e.target.value || undefined) as TransitionKind | undefined;
                        if (!scene.transitionKind) delete scene.transitionMs;
                        onChange();
                    }}
                    className={select}
                >
                    <option value="">Як для всіх</option>
                    {(Object.keys(TRANSITIONS) as TransitionKind[]).map((k) => (
                        <option key={k} value={k}>
                            {TRANSITIONS[k]}
                        </option>
                    ))}
                </select>
            </label>
            {scene.transitionKind && scene.transitionKind !== 'cut' && scene.transitionKind !== 'stinger' && (
                <label className="block">
                    Тривалість: {scene.transitionMs ?? config.transition} мс
                    <input type="range" min={0} max={1500} step={50} value={scene.transitionMs ?? config.transition} onChange={(e) => ((scene.transitionMs = Number(e.target.value)), onChange())} className="mt-1 w-full accent-gc-accent" />
                </label>
            )}
        </div>
    );
}

/** Кнопка й панель статистики: кадри, бітрейт, процесор, диск і попередження до того, як ефір посиплеться. */
export function StatsButton({ engine }: { engine: StudioEngine }) {
    const [open, setOpen] = useState(false);
    const [system, setSystem] = useState<{ cpu: number; diskFreeGb: number | null } | null>(null);
    const [ffmpeg, setFfmpeg] = useState<FfmpegProgress | null>(null);
    useEffect(() => {
        const api = window.gamecon.studio;
        const poll = (): void => void api.system().then(setSystem, () => undefined);
        poll();
        const timer = window.setInterval(poll, 2000);
        const off = api.onRtmpLog((line) => {
            const p = parseFfmpegProgress(line);
            if (p) setFfmpeg(p);
        });
        return () => {
            window.clearInterval(timer);
            off();
        };
    }, []);
    const streaming = engine.rtmp;
    const out = engine.config.output;
    const warnings = healthWarnings({
        fps: engine.stats.fps,
        targetFps: out.fps,
        lagFrames: engine.stats.lagFrames,
        cpu: system?.cpu ?? null,
        diskFreeGb: system?.diskFreeGb ?? null,
        recording: engine.recording,
        streaming,
        sendKbps: engine.stats.sendKbps,
        targetKbps: out.bitrate,
        ffmpeg: streaming ? ffmpeg : null,
    });
    const rows: [string, string][] = [
        ['Кадри студії', `${engine.stats.fps} / ${out.fps} к/с`],
        ['Ривки картинки', String(engine.stats.lagFrames)],
        ['Відправлення', streaming ? (engine.stats.sendKbps != null ? `${engine.stats.sendKbps} кбіт/с з ${out.bitrate}` : 'рахуємо…') : '—'],
        ['Пропущено (ffmpeg)', streaming && ffmpeg?.drop != null ? String(ffmpeg.drop) : '—'],
        ['Швидкість кодування', streaming && ffmpeg?.speed != null ? `${ffmpeg.speed.toFixed(2)}×` : '—'],
        ['Процесор', system ? `${system.cpu}%` : '—'],
        ['Вільно на диску', system?.diskFreeGb != null ? `${system.diskFreeGb.toFixed(1)} ГБ` : '—'],
    ];
    return (
        <div className="no-drag relative">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs ${warnings.length ? 'text-amber-300' : 'text-ink/65'} hover:bg-ink/10`}
            >
                <Activity size={13} /> Статистика{warnings.length > 0 && ` · ${warnings.length}`}
            </button>
            {open && (
                <div className="absolute top-full left-0 z-30 mt-1 w-80 rounded-xl bg-gc-pop p-3 text-xs ring-1 ring-ink/10 backdrop-blur-xl">
                    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                        {rows.map(([k, v]) => (
                            <div key={k} className="contents">
                                <dt className="text-ink/65">{k}</dt>
                                <dd className="text-right font-mono tabular-nums">{v}</dd>
                            </div>
                        ))}
                    </dl>
                    {warnings.length > 0 ? (
                        <ul className="mt-2 space-y-1 border-t border-ink/10 pt-2 text-amber-200">
                            {warnings.map((w) => (
                                <li key={w}>· {w}</li>
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-2 border-t border-ink/10 pt-2 text-emerald-300">Усе стабільно.</p>
                    )}
                </div>
            )}
        </div>
    );
}

/** Свої налаштування якості для поточної колекції (гри): вмикаються при перемиканні колекції. */
export function ProfileRow({ engine, onChange }: { engine: StudioEngine; onChange: () => void }) {
    const config = engine.config;
    const list = ensureCollections(config, uid);
    const current = list.find((c) => c.id === config.collection);
    if (!current || list.length < 2) return null;
    return (
        <label className="flex items-center gap-2 text-xs text-ink/70" title="Роздільність, FPS, бітрейт і кодувальник запам'ятаються для цієї колекції й увімкнуться, коли ви її оберете">
            <input
                type="checkbox"
                className="accent-gc-accent"
                checked={Boolean(current.profile)}
                disabled={engine.live || engine.rtmp || engine.recording}
                onChange={(e) => {
                    current.profile = e.target.checked ? captureProfile(config) : undefined;
                    onChange();
                }}
            />
            <span className="truncate">Своя якість для «{current.name}»</span>
        </label>
    );
}

/** Колекції сцен (свій набір для кожної гри) й імпорт колекції з OBS. */
export function Collections({ engine, onChange, onError }: { engine: StudioEngine; onChange: () => void; onError: (message: string | null) => void }) {
    const config = engine.config;
    const list = ensureCollections(config, uid);
    const done = (): void => {
        engine.reloadScenes();
        engine.resize();
        onChange();
    };
    const busy = engine.live || engine.rtmp || engine.recording;
    const importFile = (): void => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json,.json';
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const json = JSON.parse(await file.text()) as ObsCollection;
                const res = importObs(json, config.output, uid);
                if (!res.scenes.length) throw new Error('У файлі немає сцен OBS.');
                addCollection(config, json.name ?? file.name.replace(/\.json$/i, ''), res.scenes, res.active, uid);
                done();
                onError(res.skipped.length ? `Імпортовано ${res.scenes.length} сцен. Пропущено (немає в GameCon): ${res.skipped.join(', ')}. Екран, вікно, камеру й медіа оберіть заново у властивостях.` : null);
            } catch (e) {
                onError(e instanceof SyntaxError ? 'Це не JSON колекції OBS (OBS → Колекція сцен → Експорт).' : (e as Error).message);
            }
        };
        input.click();
    };
    const control = 'grid h-7 w-7 shrink-0 place-items-center rounded-md text-ink/70 hover:bg-ink/10 hover:text-ink';
    // Майстер першого запуску відкривається сам; потім — кнопкою «Шаблони й теми».
    const [templates, setTemplates] = useState(config.setup === false);
    return (
        <div className="mb-2 flex items-center gap-1">
            {templates && <TemplatesDialog engine={engine} firstRun={config.setup === false} onChange={onChange} onClose={() => setTemplates(false)} />}
            <select
                value={config.collection}
                onChange={(e) => switchCollection(config, e.target.value) && done()}
                disabled={busy}
                title={busy ? 'Колекцію можна змінити після ефіру й запису' : undefined}
                aria-label="Колекція сцен"
                className="min-w-0 flex-1 rounded-md bg-ink/5 px-1.5 py-1 text-xs text-ink outline-none"
            >
                {list.map((c) => (
                    <option key={c.id} value={c.id}>
                        {c.name}
                    </option>
                ))}
            </select>
            <button
                type="button"
                className={control}
                title="Нова колекція"
                aria-label="Нова колекція"
                onClick={async () => {
                    const name = await askText('Назва колекції', '', 'Наприклад: CS2 чи GTA RP');
                    if (name === null) return;
                    const scene = { id: uid(), name: 'Гра', sources: [] };
                    addCollection(config, name, [scene], scene.id, uid);
                    done();
                }}
            >
                <Plus size={13} />
            </button>
            <button type="button" className={control} title="Шаблони сцен і теми оформлення" aria-label="Шаблони сцен і теми" onClick={() => setTemplates(true)}>
                <LayoutTemplate size={13} />
            </button>
            <button type="button" className={control} title="Імпорт сцен з OBS (JSON)" aria-label="Імпорт сцен з OBS" onClick={importFile}>
                <Upload size={13} />
            </button>
            {list.length > 1 && (
                <button
                    type="button"
                    className={control}
                    title="Видалити цю колекцію"
                    aria-label="Видалити колекцію"
                    onClick={() => window.confirm('Видалити колекцію разом з її сценами?') && removeCollection(config) && done()}
                >
                    <Trash2 size={13} />
                </button>
            )}
        </div>
    );
}
