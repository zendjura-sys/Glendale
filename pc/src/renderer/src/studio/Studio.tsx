import { VirtualCamera } from './VirtualCamera';
import { ProgramChannels, ProgramPicker } from './ProgramAudio';
import { ArrowDown, ArrowUp, Camera, Circle, Eye, EyeOff, Image as ImageIcon, Lock, LockOpen, Minus, Monitor, Palette, Plus, Radio, Square, SquareStack, Trash2, Type, Volume2, X, AppWindow, Mic, Target, Vote, Timer, Film, Globe, Hash, ArrowRightLeft } from 'lucide-react';
import { useEffect, useReducer, useRef, useState } from 'react';
import { type Platform } from '../../../main/restream-pure';
import { NotchBadge, NotchedCard } from '@/components/NotchedCard';
import { IconButton } from '@/components/ui';
import { api } from '@/lib/api';
import { defaultConfig, migrateRestream, type Source, type SourceKind, type StudioConfig, StudioEngine, uid } from './engine';
import { mediaStore } from './media-store';
import { autoScene, canNest, type TimerMode, TRANSITIONS, type TransitionKind } from './pure';
import { hotkeyLabel, parseStudioAction, STUDIO_HOTKEYS } from '../../../main/studio-hotkeys';
import { askText } from '@/components/kit';
import { KIND } from './kinds';
import { Preview } from './Preview';
import { Properties, chooseMediaFiles } from './Properties';
import { Channel } from './Mixer';
import { Outputs } from './Outputs';
import { CapturePicker, RemotePanel, AutoSwitchPanel, SceneTransition, StatsButton, Collections } from './Panels';
import { LivePanel } from './LiveChat';

/**
 * Студія LiveCast — як OBS у GameCon: сцени з плавним переходом, джерела (екран, вікно, камера,
 * картинка, текст, колір) з перетягуванням і зміною розміру просто на превʼю, мікшер звуку
 * (мікрофон і звук системи з індикаторами), ефір у LiveCast, трансляція по RTMP і запис у файл.
 */
export function StudioView() {
    const [config, setConfig] = useState<StudioConfig | null>(null);
    useEffect(() => {
        void window.gamecon.studio.load<StudioConfig>('studio').then((saved) => setConfig(migrateRestream(saved?.scenes?.length ? { ...defaultConfig(), ...saved } : { ...defaultConfig(), setup: false })));
    }, []);
    return config ? <Studio initial={config} /> : null;
}

function Studio({ initial }: { initial: StudioConfig }) {
    // Рушій живе стільки ж, скільки ефект: StrictMode монтує двічі, і закритий рушій не має лишитися.
    const [engine, setEngine] = useState<StudioEngine | null>(null);
    useEffect(() => {
        const next = new StudioEngine(initial);
        setEngine(next);
        return () => {
            next.dispose();
            setEngine(null);
        };
    }, [initial]);
    return engine ? <StudioBody engine={engine} /> : null;
}

function StudioBody({ engine }: { engine: StudioEngine }) {
    const [, rerender] = useReducer((n: number) => n + 1, 0);
    const [selected, setSelected] = useState<string | null>(null);
    const [picker, setPicker] = useState<'screen' | 'window' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const config = engine.config;
    // Правимо сцену попереднього перегляду (режим студії) або ту, що в ефірі.
    const scene = engine.editScene;
    const source = scene.sources.find((s) => s.id === selected) ?? null;

    // Збереження (з невеликою затримкою) і перемалювання інтерфейсу.
    const save = useRef<number | null>(null);
    const commit = (): void => {
        engine.syncMedia();
        rerender();
        if (save.current) window.clearTimeout(save.current);
        save.current = window.setTimeout(() => void window.gamecon.studio.persist('studio', engine.config), 500);
    };
    useEffect(() => {
        if (engine.config.stinger) void mediaStore.get('stinger').then((blob) => (engine.setStinger(blob), rerender()));
    }, [engine]);
    useEffect(() => {
        engine.onChange = rerender;
        engine.syncMedia();
        const tick = window.setInterval(rerender, 250); // індикатори звуку, таймер, FPS
        return () => {
            window.clearInterval(tick);
        };
    }, [engine]);
    // Ctrl+1…9 — перемкнути сцену.
    useEffect(() => {
        const onKey = (e: KeyboardEvent): void => {
            if (e.ctrlKey && /^[1-9]$/.test(e.key)) {
                const target = config.scenes[Number(e.key) - 1];
                if (target) engine.pickScene(target.id);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [engine, config.scenes]);
    // Ctrl+Alt+… — ті самі дії з гри, коли студія у фоні.
    // Автоперемикач: гра у фокусі — своя сцена, без гри — «Перерва». Клік у саму студію не рахується.
    // Лише на зміну гри: повторні сигнали (раз на ~15 с) не скасовують сцену, яку людина обрала вручну.
    useEffect(() => {
        let last: string | null | undefined;
        return window.gamecon.onGame((game) => {
            if (game === last || (game === null && document.hasFocus())) return;
            last = game;
            const target = autoScene(engine.config.autoSwitch, game, engine.config.scenes.map((s) => s.id));
            if (target && target !== engine.config.active) engine.switchScene(target);
        });
    }, [engine]);
    // Буфер повтору пишеться весь час, поки студія відкрита й його увімкнено.
    useEffect(() => {
        if (engine.config.replay?.on) engine.startReplay();
    }, [engine]);
    const [hotkeysTaken, setHotkeysTaken] = useState<string[]>([]);
    const hotkeysOn = config.hotkeys !== false;
    useEffect(() => {
        const api = window.gamecon.studio;
        void api.hotkeys(hotkeysOn).then(setHotkeysTaken, () => setHotkeysTaken([]));
        const off = api.onHotkey((action) => {
            const a = parseStudioAction(action);
            if (!a) return;
            const sc = engine.editScene;
            if (a.kind === 'scene') {
                const target = engine.config.scenes[a.index];
                if (target) engine.pickScene(target.id);
            } else if (a.kind === 'source') {
                // Нумерація як у списку джерел: зверху вниз.
                const s = [...sc.sources].reverse()[a.index];
                if (s) s.visible = !s.visible;
            } else if (a.kind === 'transition') engine.transition();
            else if (a.kind === 'mic' || a.kind === 'desktop') {
                if (a.kind === 'desktop' && engine.programs.channels.size) return;
                const ch = engine.config[a.kind];
                ch.muted = !ch.muted;
                engine.applyAudio();
            } else if (a.kind === 'record') void (engine.recording ? engine.stopRecording() : Promise.resolve(engine.startRecording())).catch(() => undefined);
            else if (a.kind === 'replay') void run(() => engine.saveReplay());
            commit();
        });
        return () => {
            off();
            void api.hotkeys(false);
        };
    }, [engine, hotkeysOn]);

    const addSource = (kind: SourceKind, props: Source['props'] = {}, name?: string): void => {
        const { width, height } = config.output;
        const full = kind === 'screen' || kind === 'window' || kind === 'color' || kind === 'media';
        const s: Source = {
            id: uid(),
            kind,
            name: name ?? KIND[kind].label,
            visible: true,
            locked: false,
            x: full ? 0 : kind === 'camera' ? width - 520 : width / 4,
            y: full ? 0 : kind === 'camera' ? height - 320 : height / 3,
            w: full ? width : kind === 'camera' ? 480 : width / 2,
            h: full ? height : kind === 'camera' ? 270 : kind === 'text' ? 140 : height / 3,
            ...(kind === 'goals' || kind === 'poll' ? { x: 40, y: kind === 'goals' ? 40 : height - 380, w: 560, h: kind === 'goals' ? 300 : 340 } : {}),
            // Браузер: 1:1 зі сторінкою, по центру.
            ...(kind === 'browser' ? { x: (width - (props.pw ?? 800)) / 2, y: (height - (props.ph ?? 600)) / 2, w: props.pw ?? 800, h: props.ph ?? 600 } : {}),
            // Вкладена сцена: чверть кадру в пропорціях виходу, праворуч угорі.
            ...(kind === 'scene' ? { x: width - width / 2.5 - 40, y: 40, w: Math.round(width / 2.5), h: Math.round(height / 2.5) } : {}),
            ...(kind === 'timer' || kind === 'counter' ? { x: width / 4, y: kind === 'timer' ? height / 2 - 80 : 40, w: width / 2, h: 160 } : {}),
            props: { fit: kind === 'camera' ? 'cover' : 'contain', ...(kind === 'text' ? { text: 'Новий напис', color: '#ffffff', size: 72, bold: true } : {}), ...(kind === 'color' ? { color: '#0f121c' } : {}), ...(kind === 'timer' ? { mode: 'down' as TimerMode, duration: 300, text: 'Початок через {t}', color: '#ffffff', size: 96, bold: true } : {}), ...(kind === 'counter' ? { value: 0, text: 'Перемог: {n}', color: '#ffffff', size: 72, bold: true } : {}), ...props },
        };
        // Тло — знизу, решта — зверху.
        if (kind === 'color') scene.sources.unshift(s);
        else scene.sources.push(s);
        setSelected(s.id);
        commit();
    };

    // Медіа: відео чи аудіо з файлів (кілька — плейлист); файли — в IndexedDB, у конфігу лише ключі.
    const pickMedia = (): void => {
        void chooseMediaFiles().then((files) => files.length && addSource('media', { files, loop: true, volume: 1, fit: 'contain' }, files.length === 1 ? files[0].name : `Плейлист (${files.length})`));
    };

    const pickImage = (): void => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = () => {
            const file = input.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => addSource('image', { src: String(reader.result), fit: 'contain' }, file.name);
            reader.readAsDataURL(file);
        };
        input.click();
    };

    const addCamera = async (): Promise<void> => {
        const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && !d.label.startsWith('GameCon LiveCast'));
        addSource('camera', { deviceId: devices[0]?.deviceId, mirror: true }, devices[0]?.label || 'Камера');
    };

    const move = (dir: -1 | 1): void => {
        if (!source) return;
        const i = scene.sources.indexOf(source);
        const j = i + dir;
        if (j < 0 || j >= scene.sources.length) return;
        [scene.sources[i], scene.sources[j]] = [scene.sources[j], scene.sources[i]];
        commit();
    };

    const run = async (task: () => Promise<unknown>): Promise<void> => {
        setError(null);
        try {
            await task();
        } catch (e) {
            setError((e as Error).message);
        }
        rerender();
    };

    // Спільний чат рестріму: поки йде RTMP, читаємо чати платформ, де вказано канал.
    const chatKey = engine.rtmp ? JSON.stringify(engine.destinations.filter((d) => d.chat.trim()).map((d) => [d.platform, d.chat.trim()])) : '';
    useEffect(() => {
        if (!chatKey) return;
        const sources = (JSON.parse(chatKey) as [Platform, string][]).map(([platform, channel]) => ({ platform, channel }));
        void window.gamecon.studio.chatStart(sources);
        return () => void window.gamecon.studio.chatStop();
    }, [chatKey]);

    const elapsed = engine.stats.startedAt && (engine.live || engine.rtmp) ? Math.floor((Date.now() - engine.stats.startedAt) / 1000) : 0;
    const clock = `${String(Math.floor(elapsed / 3600)).padStart(2, '0')}:${String(Math.floor(elapsed / 60) % 60).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;

    return (
        <div className="relative flex h-full flex-col overflow-hidden rounded-[22px] pc-window">
            {/* Панель. */}
            <header className="drag flex h-11 shrink-0 items-center gap-3 pl-4">
                <Radio size={16} className="text-gc-accent" />
                <span className="text-sm font-semibold">Студія LiveCast</span>
                {engine.live && <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold">ЕФІР</span>}
                {engine.live && engine.link !== 'ok' && (
                    <span role="status" className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                        {engine.link === 'lost' ? 'Інтернет зник — повертаємось в ефір…' : 'Слабкий інтернет — зменште бітрейт'}
                    </span>
                )}
                {engine.rtmp && <span className="rounded-full bg-gc-action px-2 py-0.5 text-[11px] font-bold">RTMP</span>}
                {engine.recording && <span className="flex items-center gap-1 text-[11px] font-bold text-rose-300"><Circle size={9} fill="currentColor" /> REC{engine.recordPart > 1 ? ` · ч. ${engine.recordPart}` : ''}</span>}
                {(engine.live || engine.rtmp) && <span className="font-mono text-xs text-ink/70">{clock}</span>}
                <span className="font-mono text-xs text-ink/65">{engine.stats.fps} FPS · {config.output.width}×{config.output.height}</span>
                <StatsButton engine={engine} />
                <VirtualCamera canvas={engine.canvas} />
                <div className="flex-1" />
                <div className="flex h-full">
                    <button type="button" className="grid h-full w-12 place-items-center text-ink/70 hover:bg-ink/10" onClick={() => void window.gamecon.window.minimize()} aria-label="Згорнути">
                        <Minus size={14} strokeWidth={1.5} />
                    </button>
                    <button type="button" className="grid h-full w-12 place-items-center text-ink/70 hover:bg-ink/10" onClick={() => void window.gamecon.window.toggleMaximize()} aria-label="Розгорнути">
                        <Square size={12} strokeWidth={1.5} />
                    </button>
                    <button type="button" className="grid h-full w-12 place-items-center rounded-tr-[22px] text-ink/70 hover:bg-[#c42b1c] hover:text-ink" onClick={() => void window.gamecon.window.close()} aria-label="Закрити">
                        <X size={15} strokeWidth={1.5} />
                    </button>
                </div>
            </header>

            <div className="grid min-h-0 flex-1 grid-cols-[230px_1fr_290px] gap-3 px-3">
                {/* Сцени. */}
                <NotchedCard title="Сцени" subtitle={config.studioMode ? 'Клік — у перегляд' : 'Ctrl+1…9 — перемкнути'} badge={<NotchBadge>{config.scenes.length}</NotchBadge>} badgeWidth={40}>
                    <Collections engine={engine} onChange={commit} onError={setError} />
                    <ul className="space-y-1">
                        {config.scenes.map((s, i) => (
                            <li key={s.id}>
                                <button
                                    type="button"
                                    onClick={() => engine.pickScene(s.id)}
                                    onDoubleClick={async () => {
                                        const name = await askText('Назва сцени', s.name);
                                        if (name?.trim()) {
                                            s.name = name.trim();
                                            commit();
                                        }
                                    }}
                                    className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${s.id === scene.id ? 'bg-gc-accent/15 text-ink ring-1 ring-gc-accent/40' : s.id === config.active ? 'text-ink ring-1 ring-rose-400/50' : 'text-ink/70 hover:bg-ink/5'}`}
                                >
                                    <SquareStack size={14} strokeWidth={1.5} />
                                    <span className="flex-1 truncate">{s.name}</span>
                                    {config.studioMode && s.id === config.active && <span className="rounded bg-rose-500/80 px-1 text-[11px] font-bold">ЕФІР</span>}
                                    <span className="text-[11px] text-ink/65">Ctrl+{i + 1}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    <div className="mt-2 flex gap-1">
                        <IconButton
                            label="Додати сцену"
                            onClick={() => {
                                const s = { id: uid(), name: `Сцена ${config.scenes.length + 1}`, sources: [] };
                                config.scenes.push(s);
                                engine.pickScene(s.id);
                                commit();
                            }}
                        >
                            <Plus size={15} />
                        </IconButton>
                        <IconButton
                            label="Видалити сцену"
                            onClick={() => {
                                // Сцену в ефірі не видаляємо, поки вона в ефірі (у режимі студії видаляється переглядувана).
                                if (config.scenes.length < 2 || (config.studioMode && scene.id === config.active)) return;
                                config.scenes = config.scenes.filter((s) => s.id !== scene.id);
                                if (config.studioMode) engine.pickScene(config.active);
                                else engine.switchScene(config.scenes[0].id);
                                commit();
                            }}
                        >
                            <Trash2 size={15} />
                        </IconButton>
                    </div>
                    <label className="mt-4 flex items-center gap-2 text-xs text-ink/70">
                        <input type="checkbox" checked={!!config.studioMode} onChange={(e) => (engine.setStudioMode(e.target.checked), commit())} className="accent-gc-accent" />
                        Режим студії
                    </label>
                    <label className="mt-1 flex items-center gap-2 text-xs text-ink/70" title="Другий вихід для Shorts, TikTok і Reels: свої місця джерел, окремий запис">
                        <input
                            type="checkbox"
                            checked={!!config.vertical?.on}
                            disabled={engine.recordingVertical}
                            onChange={(e) => {
                                config.vertical = { on: e.target.checked };
                                commit();
                            }}
                            className="accent-gc-accent"
                        />
                        Вихід 9:16 (вертикаль)
                    </label>
                    <label
                        className="mt-1 flex items-center gap-2 text-xs text-ink/70"
                        title={STUDIO_HOTKEYS.filter((h) => !h.action.startsWith('scene:') && !h.action.startsWith('source:')).map((h) => `${hotkeyLabel(h.accelerator)} — ${h.label}`).concat('Ctrl+Alt+1…9 — сцени', 'Ctrl+Alt+Shift+1…9 — показати/сховати джерело').join('\n')}
                    >
                        <input type="checkbox" checked={hotkeysOn} onChange={(e) => ((config.hotkeys = e.target.checked), commit())} className="accent-gc-accent" />
                        Клавіші Ctrl+Alt
                        {hotkeysOn && hotkeysTaken.length < STUDIO_HOTKEYS.length && <span className="ml-auto text-amber-300" title="Ці поєднання вже зайняла інша програма">{STUDIO_HOTKEYS.length - hotkeysTaken.length} зайн.</span>}
                    </label>
                    <AutoSwitchPanel config={config} onChange={commit} />
                    <RemotePanel engine={engine} />
                    {config.studioMode && (
                        <button type="button" onClick={() => (engine.transition(), commit())} disabled={scene.id === config.active} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-gc-accent/20 py-1.5 text-sm font-semibold ring-1 ring-gc-accent/50 hover:bg-gc-accent/30 disabled:opacity-40">
                            <ArrowRightLeft size={14} /> Перехід
                        </button>
                    )}
                    <label className="mt-3 block text-xs text-ink/65">
                        Вид переходу
                        <select value={config.transitionKind ?? 'fade'} onChange={(e) => ((config.transitionKind = e.target.value as TransitionKind), commit())} className="mt-1 w-full rounded-lg bg-ink/5 px-2 py-1 text-sm text-ink outline-none">
                            {(Object.keys(TRANSITIONS) as TransitionKind[]).map((k) => (
                                <option key={k} value={k}>
                                    {TRANSITIONS[k]}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="mt-3 block text-xs text-ink/65">
                        Тривалість: {config.transition} мс
                        <input type="range" min={0} max={1500} step={50} value={config.transition} onChange={(e) => ((config.transition = Number(e.target.value)), commit())} className="mt-1 w-full accent-gc-accent" />
                    </label>
                    <SceneTransition engine={engine} scene={scene} onChange={commit} />
                </NotchedCard>

                {/* Превʼю. */}
                <Preview engine={engine} selected={selected} onSelect={setSelected} onChange={commit} />

                {/* Джерела й властивості. */}
                <div className={`grid min-h-0 min-w-0 gap-3 ${engine.broadcastId || engine.rtmp ? 'grid-rows-[minmax(200px,1fr)_minmax(0,auto)_minmax(220px,1fr)]' : 'grid-rows-[minmax(260px,1fr)_minmax(0,auto)] [&>*]:min-w-0'}`}>
                    <NotchedCard title="Джерела" subtitle={scene.name} badge={<NotchBadge tone="violet">{scene.sources.length}</NotchBadge>} badgeWidth={40}>
                        <div className="mb-2 grid grid-cols-3 gap-1">
                            <AddButton icon={Monitor} label="Екран" onClick={() => setPicker('screen')} />
                            <AddButton icon={AppWindow} label="Вікно" onClick={() => setPicker('window')} />
                            <AddButton icon={Camera} label="Камера" onClick={() => void addCamera()} />
                            <AddButton icon={ImageIcon} label="Картинка" onClick={pickImage} />
                            <AddButton icon={Film} label="Медіа" onClick={pickMedia} />
                            <AddButton icon={Globe} label="Браузер" onClick={() => addSource('browser', { url: '', pw: 800, ph: 600, fit: 'contain' })} />
                            <AddButton icon={Type} label="Текст" onClick={() => addSource('text')} />
                            <AddButton icon={Palette} label="Колір" onClick={() => addSource('color')} />
                            <AddButton icon={Target} label="Цілі" onClick={() => addSource('goals', { color: '#8fa6ff' })} />
                            <AddButton icon={Vote} label="Ставка" onClick={() => addSource('poll', { color: '#8fa6ff' })} />
                            <AddButton icon={Timer} label="Таймер" onClick={() => addSource('timer')} />
                            <AddButton icon={Hash} label="Лічильник" onClick={() => addSource('counter')} />
                            <AddButton
                                icon={SquareStack}
                                label="Сцена"
                                onClick={() => {
                                    const inner = config.scenes.find((x) => canNest(config.scenes, scene.id, x.id));
                                    if (!inner) {
                                        setError('Немає сцени, яку можна вкласти сюди: додайте ще одну сцену.');
                                        return;
                                    }
                                    addSource('scene', { scene: inner.id }, inner.name);
                                }}
                            />
                        </div>
                        <ul className="space-y-0.5">
                            {[...scene.sources].reverse().map((s) => {
                                const Icon = KIND[s.kind].icon;
                                return (
                                    <li key={s.id} className={`flex items-center gap-1 rounded-lg px-2 py-1 ${s.id === selected ? 'bg-gc-accent/15 ring-1 ring-gc-accent/40' : 'hover:bg-ink/5'}`}>
                                        <button type="button" onClick={() => setSelected(s.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]">
                                            <Icon size={13} className="shrink-0 text-ink/65" />
                                            <span className={`truncate ${s.visible ? '' : 'text-ink/65'}`}>{s.name}</span>
                                        </button>
                                        <IconButton label={s.visible ? 'Сховати' : 'Показати'} onClick={() => ((s.visible = !s.visible), commit())}>
                                            {s.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                                        </IconButton>
                                        <IconButton label={s.locked ? 'Розблокувати' : 'Заблокувати'} onClick={() => ((s.locked = !s.locked), commit())}>
                                            {s.locked ? <Lock size={13} /> : <LockOpen size={13} />}
                                        </IconButton>
                                    </li>
                                );
                            })}
                        </ul>
                    </NotchedCard>
                    {source && (
                        <div className="min-h-0 overflow-y-auto rounded-2xl bg-gc-glass p-3 ring-1 ring-ink/10">
                            <div className="mb-2 flex items-center gap-1">
                                <input value={source.name} onChange={(e) => ((source.name = e.target.value), commit())} className="min-w-0 flex-1 rounded-lg bg-ink/5 px-2 py-1 text-sm outline-none" />
                                <IconButton label="Вище" onClick={() => move(1)}>
                                    <ArrowUp size={13} />
                                </IconButton>
                                <IconButton label="Нижче" onClick={() => move(-1)}>
                                    <ArrowDown size={13} />
                                </IconButton>
                                <IconButton
                                    label="Видалити джерело"
                                    onClick={() => {
                                        scene.sources = scene.sources.filter((s) => s.id !== source.id);
                                        for (const f of source.props.files ?? []) void mediaStore.remove(f.key);
                                        setSelected(null);
                                        commit();
                                    }}
                                >
                                    <Trash2 size={13} />
                                </IconButton>
                            </div>
                            <Properties engine={engine} source={source} onChange={commit} />
                        </div>
                    )}
                    {(engine.broadcastId || engine.rtmp) && <LivePanel id={engine.broadcastId} host={!engine.cohostOf} onRaid={() => void engine.endLive()} />}
                </div>
            </div>

            {/* Мікшер і виходи. */}
            <div className="grid shrink-0 grid-cols-[1fr_1.4fr] gap-3 p-3">
                <div className="rounded-2xl bg-gc-glass p-3 ring-1 ring-ink/10">
                    <ProgramPicker engine={engine} />
                    <Channel label="Мікрофон" icon={<Mic size={14} />} level={engine.level('mic')} channel={config.mic} onChange={() => (engine.applyAudio(), commit())} onRestart={() => void engine.startAudio()} mic />
                    {engine.programs.channels.size ? <ProgramChannels engine={engine} /> : <Channel label="Звук системи" icon={<Volume2 size={14} />} level={engine.level('desktop')} channel={config.desktop} onChange={() => (engine.applyAudio(), commit())} />}
                </div>
                <Outputs engine={engine} onChange={commit} run={run} />
            </div>
            {error && <div className="absolute right-4 bottom-4 z-50 max-w-md rounded-xl bg-rose-500/90 px-4 py-2 text-sm">{error}</div>}
            {picker && (
                <CapturePicker
                    kind={picker}
                    onClose={() => setPicker(null)}
                    onPick={(c) => {
                        setPicker(null);
                        addSource(c.kind, { captureId: c.id }, c.name);
                    }}
                />
            )}
        </div>
    );
}

function AddButton({ icon: Icon, label, onClick }: { icon: typeof Monitor; label: string; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="flex flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] text-ink/65 ring-1 ring-ink/5 hover:bg-ink/5 hover:text-ink">
            <Icon size={15} strokeWidth={1.5} />
            {label}
        </button>
    );
}
