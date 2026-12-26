import { VirtualCamera } from './VirtualCamera';
import { ProgramChannels, ProgramPicker } from './ProgramAudio';
import {
    Activity,
    ArrowDown,
    ArrowUp,
    Camera,
    Circle,
    Eye,
    EyeOff,
    Image as ImageIcon,
    Lock,
    LockOpen,
    Minus,
    Monitor,
    Palette,
    Plus,
    Radio,
    Square,
    SquareStack,
    Trash2,
    Upload,
    Type,
    Volume2,
    VolumeX,
    X,
    AppWindow,
    Mic,
    Target,
    Vote,
    Timer,
    Film,
    Globe,
    Hash,
    Play,
    Pause,
    RotateCcw,
    ArrowRightLeft,
    History,
    SlidersHorizontal,
    Smartphone,
    RotateCw,
    AlignCenter,
    Maximize,
    AlignStartVertical,
    AlignEndVertical,
    AlignStartHorizontal,
    AlignEndHorizontal,
    Gauge,
    LayoutTemplate,
    Headphones,
    FolderOpen,
    FolderCog,
} from 'lucide-react';
import { Fragment, type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useReducer, useRef, useState } from 'react';
import type { CaptureSource, ChatLine, ChatStatus } from '../../../preload';
import { DEFAULT_SERVERS, type Destination, type Platform, PLATFORM_NAMES } from '../../../main/restream-pure';
import { CostreamInvites, PLATFORM_COLORS } from '@/pages/live/CoStream';
import { HostExtras, StreamSummary } from '@/pages/live/LiveExtras';
import { NotchBadge, NotchedCard } from '@/components/NotchedCard';
import { IconButton } from '@/components/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/me';
import { defaultConfig, migrateRestream, type Scene, type Source, type SourceKind, type StudioConfig, StudioEngine, uid } from './engine';
import { addCollection, captureProfile, ensureCollections, removeCollection, switchCollection } from './collections';
import { mediaStore } from './media-store';
import { TemplatesDialog } from './TemplatesDialog';
import { importObs, type ObsCollection } from './obs-import';
import { type AutoSwitch, autoScene, type FfmpegProgress, CHROMA_DEFAULT, hasFilters, type MaskShape, parseCube, healthWarnings, parseFfmpegProgress, REPLAY_CHOICES, canNest, type Rect, type Guide, snapMove, cropByDrag, normAngle, type VideoFilters, type AudioFx, fxParams, resetTimer, type TimerMode, toggleTimer, TRANSITIONS, type TransitionKind } from './pure';
import { PRESETS, recommendBitrate } from '../../../main/encoders';
import { RECORD_FORMATS, recordingOf, SPLIT_CHOICES, TRACKS } from '../../../main/record-pure';
import { hotkeyLabel, parseStudioAction, STUDIO_HOTKEYS } from '../../../main/studio-hotkeys';

const KIND: Record<SourceKind, { label: string; icon: typeof Monitor }> = {
    screen: { label: 'Екран', icon: Monitor },
    window: { label: 'Вікно', icon: AppWindow },
    camera: { label: 'Камера', icon: Camera },
    image: { label: 'Картинка', icon: ImageIcon },
    media: { label: 'Медіа', icon: Film },
    browser: { label: 'Браузер', icon: Globe },
    text: { label: 'Текст', icon: Type },
    color: { label: 'Колір', icon: Palette },
    goals: { label: 'Цілі ефіру', icon: Target },
    poll: { label: '«Ставка ефіру»', icon: Vote },
    timer: { label: 'Таймер', icon: Timer },
    counter: { label: 'Лічильник', icon: Hash },
    scene: { label: 'Сцена', icon: SquareStack },
};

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
                {(engine.live || engine.rtmp) && <span className="font-mono text-xs text-white/70">{clock}</span>}
                <span className="font-mono text-xs text-white/65">{engine.stats.fps} FPS · {config.output.width}×{config.output.height}</span>
                <StatsButton engine={engine} />
                <VirtualCamera canvas={engine.canvas} />
                <div className="flex-1" />
                <div className="flex h-full">
                    <button type="button" className="grid h-full w-12 place-items-center text-white/70 hover:bg-white/10" onClick={() => void window.gamecon.window.minimize()} aria-label="Згорнути">
                        <Minus size={14} strokeWidth={1.5} />
                    </button>
                    <button type="button" className="grid h-full w-12 place-items-center text-white/70 hover:bg-white/10" onClick={() => void window.gamecon.window.toggleMaximize()} aria-label="Розгорнути">
                        <Square size={12} strokeWidth={1.5} />
                    </button>
                    <button type="button" className="grid h-full w-12 place-items-center rounded-tr-[22px] text-white/70 hover:bg-[#c42b1c] hover:text-white" onClick={() => void window.gamecon.window.close()} aria-label="Закрити">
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
                                    onDoubleClick={() => {
                                        const name = window.prompt('Назва сцени', s.name);
                                        if (name?.trim()) {
                                            s.name = name.trim();
                                            commit();
                                        }
                                    }}
                                    className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${s.id === scene.id ? 'bg-gc-accent/15 text-white ring-1 ring-gc-accent/40' : s.id === config.active ? 'text-white ring-1 ring-rose-400/50' : 'text-white/70 hover:bg-white/5'}`}
                                >
                                    <SquareStack size={14} strokeWidth={1.5} />
                                    <span className="flex-1 truncate">{s.name}</span>
                                    {config.studioMode && s.id === config.active && <span className="rounded bg-rose-500/80 px-1 text-[11px] font-bold">ЕФІР</span>}
                                    <span className="text-[11px] text-white/65">Ctrl+{i + 1}</span>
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
                    <label className="mt-4 flex items-center gap-2 text-xs text-white/70">
                        <input type="checkbox" checked={!!config.studioMode} onChange={(e) => (engine.setStudioMode(e.target.checked), commit())} className="accent-gc-accent" />
                        Режим студії
                    </label>
                    <label className="mt-1 flex items-center gap-2 text-xs text-white/70" title="Другий вихід для Shorts, TikTok і Reels: свої місця джерел, окремий запис">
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
                        className="mt-1 flex items-center gap-2 text-xs text-white/70"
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
                    <label className="mt-3 block text-xs text-white/65">
                        Вид переходу
                        <select value={config.transitionKind ?? 'fade'} onChange={(e) => ((config.transitionKind = e.target.value as TransitionKind), commit())} className="mt-1 w-full rounded-lg bg-white/5 px-2 py-1 text-sm text-white outline-none">
                            {(Object.keys(TRANSITIONS) as TransitionKind[]).map((k) => (
                                <option key={k} value={k}>
                                    {TRANSITIONS[k]}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="mt-3 block text-xs text-white/65">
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
                                    <li key={s.id} className={`flex items-center gap-1 rounded-lg px-2 py-1 ${s.id === selected ? 'bg-gc-accent/15 ring-1 ring-gc-accent/40' : 'hover:bg-white/5'}`}>
                                        <button type="button" onClick={() => setSelected(s.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]">
                                            <Icon size={13} className="shrink-0 text-white/65" />
                                            <span className={`truncate ${s.visible ? '' : 'text-white/65'}`}>{s.name}</span>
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
                        <div className="min-h-0 overflow-y-auto rounded-2xl bg-gc-glass p-3 ring-1 ring-white/10">
                            <div className="mb-2 flex items-center gap-1">
                                <input value={source.name} onChange={(e) => ((source.name = e.target.value), commit())} className="min-w-0 flex-1 rounded-lg bg-white/5 px-2 py-1 text-sm outline-none" />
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
                <div className="rounded-2xl bg-gc-glass p-3 ring-1 ring-white/10">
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
        <button type="button" onClick={onClick} className="flex flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] text-white/65 ring-1 ring-white/5 hover:bg-white/5 hover:text-white">
            <Icon size={15} strokeWidth={1.5} />
            {label}
        </button>
    );
}

/** Превʼю: полотно виходу в масштабі + рамка обраного джерела з перетягуванням і ручкою розміру. */
function Preview({ engine, selected, onSelect, onChange }: { engine: StudioEngine; selected: string | null; onSelect: (id: string | null) => void; onChange: () => void }) {
    const box = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);
    const program = useRef<HTMLDivElement>(null);
    const studio = !!engine.config.studioMode;
    const [orient, setOrient] = useState<'h' | 'v'>('h');
    const [guides, setGuides] = useState<Guide[]>([]);
    // 9:16 редагуємо поза режимом студії: вертикаль завжди показує сцену в ефірі.
    const vert = orient === 'v' && !!engine.config.vertical?.on && !studio;
    const { width, height } = vert ? engine.verticalSize : engine.config.output;
    /** Положення джерела в тому виході, який зараз редагуємо. */
    const geom = (s: Source): Rect => (vert ? engine.vrect(s) : s);
    const setGeom = (s: Source, r: Partial<Rect>): void => {
        if (vert) s.v = { ...engine.vrect(s), ...(s.v?.hidden ? { hidden: true } : {}), ...r };
        else Object.assign(s, r);
    };
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        // Режим студії: праворуч «Ефір» (вихід), ліворуч редагований «Попередній перегляд».
        const editable = vert ? engine.verticalCanvas : studio ? engine.previewCanvas : engine.canvas;
        editable.className = 'absolute inset-0 h-full w-full';
        el.prepend(editable);
        if (studio && program.current) {
            engine.canvas.className = 'absolute inset-0 h-full w-full';
            program.current.prepend(engine.canvas);
        }
        const observer = new ResizeObserver(() => setScale(el.clientWidth / width));
        observer.observe(el);
        return () => {
            observer.disconnect();
            editable.remove();
            if (studio) engine.canvas.remove();
        };
    }, [engine, width, studio, vert]);
    const scene = vert ? engine.scene : engine.editScene;
    const source = scene.sources.find((s) => s.id === selected);

    const drag = (e: ReactPointerEvent, mode: 'move' | 'resize'): void => {
        if (!source || source.locked) return;
        e.stopPropagation();
        const g0 = geom(source);
        const start = { x: e.clientX, y: e.clientY, sx: g0.x, sy: g0.y, sw: g0.w, sh: g0.h, crop: source.filters?.crop };
        const hasPixels = ['screen', 'window', 'camera', 'image', 'media', 'browser'].includes(source.kind);
        const ratio = g0.w / g0.h;
        const onMove = (ev: PointerEvent): void => {
            const dx = (ev.clientX - start.x) / scale;
            const dy = (ev.clientY - start.y) / scale;
            if (mode === 'move') {
                // Прилипання до країв і центру полотна та до інших джерел; Ctrl — без прилипання.
                const next = { x: Math.round(start.sx + dx), y: Math.round(start.sy + dy), w: start.sw, h: start.sh };
                const others = scene.sources.filter((o) => o.id !== source.id && o.visible && !(vert && o.v?.hidden)).map(geom);
                const snapped = ev.ctrlKey ? { x: next.x, y: next.y, guides: [] } : snapMove(next, others, { width, height }, 10 / Math.max(0.1, scale) / 2);
                setGeom(source, { x: snapped.x, y: snapped.y });
                setGuides(snapped.guides);
            } else if (ev.altKey && hasPixels) {
                // Alt + ручка: обрізати праворуч і знизу замість зміни розміру.
                source.filters = { ...source.filters, crop: cropByDrag(start.crop, dx, dy, start.sw, start.sh) };
            } else {
                const w = Math.max(40, Math.round(start.sw + dx));
                setGeom(source, { w, h: ev.shiftKey ? Math.max(20, Math.round(start.sh + dy)) : Math.round(w / ratio) });
            }
            onChange();
        };
        const onUp = (): void => {
            setGuides([]);
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const pick = (e: ReactPointerEvent<HTMLDivElement>): void => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - rect.left) / scale;
        const y = (e.clientY - rect.top) / scale;
        const hit = [...scene.sources].reverse().find((s) => {
            const g = geom(s);
            return s.visible && !(vert && s.v?.hidden) && x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h;
        });
        onSelect(hit?.id ?? null);
        if (hit && !hit.locked) {
            const synthetic = e;
            requestAnimationFrame(() => undefined);
            if (hit.id === selected) drag(synthetic, 'move');
        }
    };

    const sg = source ? geom(source) : null;
    const editor = (
            <div ref={box} onPointerDown={pick} className={`relative overflow-hidden rounded-xl bg-black ring-1 ring-white/10 ${vert ? 'h-full max-h-full' : 'w-full'}`} style={{ aspectRatio: `${width} / ${height}`, width: !vert && !studio && engine.config.vertical?.on ? `min(100cqw, calc(100cqh * ${width} / ${height}))` : undefined }}>
                {source && sg && !(vert && source.v?.hidden) && (
                    <div
                        onPointerDown={(e) => drag(e, 'move')}
                        className={`absolute ring-2 ${source.locked ? 'ring-white/40' : 'cursor-move ring-gc-accent'}`}
                        style={{ left: sg.x * scale, top: sg.y * scale, width: sg.w * scale, height: sg.h * scale, transform: source.rotation ? `rotate(${source.rotation}deg)` : undefined }}
                        title="Перетягніть · Ctrl — без прилипання · Alt + ручка — обрізати"
                    >
                        {!source.locked && <span onPointerDown={(e) => drag(e, 'resize')} className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-sm bg-gc-action" />}
                    </div>
                )}
                {guides.map((g) => (
                    <span
                        key={`${g.axis}${g.at}`}
                        aria-hidden
                        className="pointer-events-none absolute bg-fuchsia-400/80"
                        style={g.axis === 'x' ? { left: g.at * scale, top: 0, bottom: 0, width: 1 } : { top: g.at * scale, left: 0, right: 0, height: 1 }}
                    />
                ))}
            </div>
    );
    if (!studio) {
        if (!engine.config.vertical?.on) return <div className="flex min-h-0 items-center justify-center">{editor}</div>;
        const tab = (o: 'h' | 'v', text: string): ReactNode => (
            <button type="button" onClick={() => setOrient(o)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${orient === o ? 'bg-white/10 text-white' : 'text-white/65 hover:text-white/80'}`}>
                {text}
            </button>
        );
        return (
            <div className="flex min-h-0 flex-col items-center gap-2">
                <div className="flex shrink-0 gap-1 rounded-lg bg-white/[0.04] p-0.5 ring-1 ring-white/10">
                    {tab('h', '16:9 · основний')}
                    {tab('v', '9:16 · вертикаль')}
                </div>
                {/* Контейнер розміру: прев'ю 16:9 вписується й не налазить на перемикач. */}
                <div className="flex min-h-0 w-full flex-1 items-center justify-center [container-type:size]">{editor}</div>
                {vert && <p className="shrink-0 text-[11px] text-white/65">Вертикаль показує сцену в ефірі. Розташування тут не змінює основний вихід.</p>}
            </div>
        );
    }
    const label = 'mb-1 text-center text-[11px] font-semibold tracking-wide uppercase';
    return (
        <div className="grid min-h-0 grid-cols-2 items-center gap-3">
            <div>
                <div className={`${label} text-gc-accent`}>Попередній перегляд · {scene.name}</div>
                {editor}
            </div>
            <div>
                <div className={`${label} text-rose-300`}>Ефір · {engine.scene.name}</div>
                <div ref={program} className="relative w-full overflow-hidden rounded-xl bg-black ring-1 ring-rose-400/40" style={{ aspectRatio: `${width} / ${height}` }} />
            </div>
        </div>
    );
}

function Properties({ engine, source, onChange }: { engine: StudioEngine; source: Source; onChange: () => void }) {
    const p = source.props;
    const set = (patch: Partial<Source['props']>): void => {
        Object.assign(p, patch);
        onChange();
    };
    const row = (label: string, control: ReactNode): ReactNode => (
        <label className="mb-1.5 flex items-center gap-2 text-xs text-white/70">
            <span className="w-20 shrink-0">{label}</span>
            {control}
        </label>
    );
    const input = 'min-w-0 flex-1 rounded-lg bg-white/5 px-2 py-1 text-sm text-white outline-none';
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
                            <button type="button" onClick={() => set(toggleTimer(p, Date.now()))} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/5 py-1 text-xs hover:bg-white/10">
                                {p.startedAt != null && p.pausedAt == null ? <Pause size={12} /> : <Play size={12} />}
                                {p.startedAt == null ? 'Пуск' : p.pausedAt == null ? 'Пауза' : 'Далі'}
                            </button>
                            <button type="button" onClick={() => set(resetTimer(p))} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/5 py-1 text-xs hover:bg-white/10">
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
                        <button type="button" onClick={() => set({ value: (p.value ?? 0) - 1 })} className="flex-1 rounded-lg bg-white/5 py-1 text-sm hover:bg-white/10" aria-label="Мінус один">
                            −1
                        </button>
                        <span className="grid min-w-12 place-items-center font-mono text-sm tabular-nums">{p.value ?? 0}</span>
                        <button type="button" onClick={() => set({ value: (p.value ?? 0) + 1 })} className="flex-1 rounded-lg bg-white/5 py-1 text-sm hover:bg-white/10" aria-label="Плюс один">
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
            {(source.kind === 'goals' || source.kind === 'poll') && <p className="mb-1.5 text-[11px] text-white/65">Живе джерело: оновлюється саме під час ефіру LiveCast.</p>}
            {(source.kind === 'text' || source.kind === 'color' || source.kind === 'goals' || source.kind === 'poll') && row(source.kind === 'goals' || source.kind === 'poll' ? 'Акцент' : 'Колір', <input type="color" value={p.color ?? '#ffffff'} onChange={(e) => set({ color: e.target.value })} />)}
            {source.kind === 'media' && (
                <>
                    <ul className="mb-1.5 space-y-0.5 text-xs text-white/70">
                        {(p.files ?? []).map((f, i) => (
                            <li key={f.key} className="flex items-center gap-1.5 rounded-md bg-white/[0.03] px-1.5 py-1">
                                <span className="w-4 text-white/65 tabular-nums">{i + 1}</span>
                                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                                <button
                                    type="button"
                                    aria-label="Прибрати з плейлиста"
                                    className="text-white/65 hover:text-white"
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
                    <p className="mb-1.5 text-[11px] text-white/65">Щоразу, як сцена виходить в ефір, медіа грає з початку. Звук іде в ефір.</p>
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
                    <p className="mb-1.5 text-[11px] text-white/65">Уся сцена в цій рамці — як група: змінили сцену, і вона оновилась тут.</p>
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
                <div className="mb-1.5 flex items-center gap-2 text-xs text-white/70">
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
                        <button type="button" onClick={() => ((source.v = undefined), onChange())} className="text-white/65 hover:text-white">
                            Типове місце
                        </button>
                    )}
                </div>
            )}
            <Transform engine={engine} source={source} onChange={onChange} />
            <p className="mt-1 text-[11px] text-white/65">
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
    const btn = 'grid h-7 min-w-7 place-items-center rounded-md bg-white/5 px-1.5 text-[11px] text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-40';
    return (
        <div className="mt-1 mb-1.5 space-y-1.5">
            <label className="flex items-center gap-2 text-xs text-white/70">
                <span className="w-20 shrink-0">Поворот</span>
                <input type="range" min={-180} max={180} step={1} value={angle} onChange={(e) => rotate(Number(e.target.value))} className="min-w-0 flex-1 accent-gc-accent" />
                <span className="w-9 text-right text-[11px] text-white/65 tabular-nums">{angle}°</span>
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

/** Фільтри відео джерела: хромакей, кольорокорекція, обрізка, розмиття, прозорість. */
function FiltersPanel({ source, onChange }: { source: Source; onChange: () => void }) {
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
        <label className="mb-1 flex items-center gap-2 text-xs text-white/70">
            <span className="w-20 shrink-0">{label}</span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => apply(Number(e.target.value))} className="min-w-0 flex-1 accent-gc-accent" />
            <span className="w-10 text-right text-[11px] text-white/65 tabular-nums">
                {Math.round(value * (unit === '%' && max <= 1 ? 100 : 1))}
                {unit}
            </span>
        </label>
    );
    return (
        <details className="mt-1 mb-1.5 rounded-lg bg-white/[0.03] px-2 py-1.5" open={hasFilters(source.filters)}>
            <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-white/75 select-none">
                <SlidersHorizontal size={12} /> Фільтри {hasFilters(source.filters) && <span className="text-[11px] font-normal text-gc-accent">увімкнено</span>}
            </summary>
            <div className="mt-2">
                <label className="mb-1 flex items-center gap-2 text-xs text-white/75">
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
                        <div className="mt-1.5 mb-1 text-[13px] font-semibold text-white/70">ШІ-фон без зеленого екрана</div>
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
                                    className={`flex-1 rounded-md px-1.5 py-1 text-[11px] ring-1 ${(f.bg?.mode ?? 'off') === id ? 'bg-gc-accent/25 text-white ring-gc-accent/50' : 'text-white/70 ring-white/10 hover:bg-white/5'}`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        {f.bg?.mode === 'blur' && slider('Сила', f.bg.blur, 2, 40, 1, (v) => update({ bg: { mode: 'blur', blur: v } }), 'px')}
                    </>
                )}
                <div className="mt-1.5 mb-1 text-[13px] font-semibold text-white/70">Колір</div>
                {f.lut ? (
                    <>
                        <div className="mb-1 flex items-center gap-2 text-xs text-white/75">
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
                                className="text-white/65 hover:text-white"
                            >
                                <X size={12} />
                            </button>
                        </div>
                        {slider('Сила LUT', f.lut.strength, 0, 1, 0.01, (v) => update({ lut: { ...f.lut!, strength: v } }), '%')}
                    </>
                ) : (
                    <label className="mb-1 flex cursor-pointer items-center gap-1.5 text-xs text-white/70 hover:text-white">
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
                <div className="mt-1.5 mb-1 text-[13px] font-semibold text-white/70">Маска</div>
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
                            className={`flex-1 rounded-md px-1.5 py-1 text-[11px] ring-1 ${mask.shape === id ? 'bg-gc-accent/25 text-white ring-gc-accent/50' : 'text-white/70 ring-white/10 hover:bg-white/5'}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                {mask.shape === 'rounded' && slider('Радіус', mask.radius, 0.02, 0.5, 0.01, (v) => update({ mask: { ...mask, radius: v } }), '%')}
                <div className="mt-1.5 mb-1 text-[13px] font-semibold text-white/70">Обрізка країв</div>
                {(['l', 't', 'r', 'b'] as const).map((side) => (
                    <Fragment key={side}>{slider({ l: 'Ліворуч', t: 'Зверху', r: 'Праворуч', b: 'Знизу' }[side], crop[side], 0, 0.45, 0.01, (v) => update({ crop: { ...crop, [side]: v } }), '%')}</Fragment>
                ))}
                {hasFilters(source.filters) && (
                    <button type="button" onClick={() => ((source.filters = undefined), onChange())} className="mt-1 flex items-center gap-1 text-xs text-white/65 hover:text-white">
                        <RotateCcw size={11} /> Скинути фільтри
                    </button>
                )}
            </div>
        </details>
    );
}

function Channel({ label, icon, level, channel, onChange, onRestart, mic = false }: { label: string; icon: ReactNode; level: number; channel: StudioConfig['mic']; onChange: () => void; onRestart?: () => void; mic?: boolean }) {
    const [fxOpen, setFxOpen] = useState(false);
    const fxOn = fxActive(channel.fx);
    return (
        <div className="mb-2 flex items-center gap-2">
            <span className="flex w-28 shrink-0 items-center gap-1.5 text-xs text-white/70">
                {icon} {label}
            </span>
            <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-400 via-yellow-300 to-rose-500 transition-[width] duration-100" style={{ width: `${channel.muted ? 0 : level * 100}%` }} />
            </div>
            <input type="range" min={0} max={2} step={0.05} value={channel.gain} onChange={(e) => ((channel.gain = Number(e.target.value)), onChange())} className="w-24 accent-gc-accent" aria-label={`Гучність: ${label}`} />
            <IconButton label={`Фільтри звуку: ${label}`} active={fxOn} onClick={() => setFxOpen(true)}>
                <SlidersHorizontal size={14} />
            </IconButton>
            <IconButton label={channel.muted ? 'Увімкнути' : 'Вимкнути звук'} active={channel.muted} onClick={() => ((channel.muted = !channel.muted), onChange())}>
                {channel.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </IconButton>
            <IconButton label={channel.monitor ? `Не чути в навушниках: ${label}` : `Слухати в навушниках: ${label}`} active={!!channel.monitor} onClick={() => ((channel.monitor = !channel.monitor), onChange())}>
                <Headphones size={14} />
            </IconButton>
            {fxOpen && <AudioFxDialog label={label} channel={channel} mic={mic} onChange={onChange} onRestart={onRestart} onClose={() => setFxOpen(false)} />}
        </div>
    );
}

/** Чи змінює щось ланцюжок фільтрів (шумозаглушення мікрофона — типово увімкнене, не рахуємо). */
function fxActive(fx: AudioFx | undefined): boolean {
    const p = fxParams(fx);
    return p.gate.on || p.comp.ratio > 1 || p.limiter.ratio > 1 || p.delay > 0 || p.eq.some((g) => g !== 0);
}

/** Фільтри звуку каналу: шумозаглушення, noise gate, компресор, лімітер, еквалайзер, затримка. */
function AudioFxDialog({ label, channel, mic, onChange, onRestart, onClose }: { label: string; channel: StudioConfig['mic']; mic: boolean; onChange: () => void; onRestart?: () => void; onClose: () => void }) {
    const fx = (channel.fx ??= {});
    const gate = fx.gate ?? { on: false, threshold: -45 };
    const comp = fx.comp ?? { on: false, threshold: -24, ratio: 4 };
    const eq = fx.eq ?? { low: 0, mid: 0, high: 0 };
    const set = (patch: Partial<AudioFx>): void => {
        Object.assign(fx, patch);
        onChange();
    };
    const slider = (name: string, value: number, min: number, max: number, step: number, apply: (v: number) => void, unit: string, disabled = false): ReactNode => (
        <label className={`flex items-center gap-2 text-xs ${disabled ? 'text-white/65' : 'text-white/70'}`}>
            <span className="w-24 shrink-0">{name}</span>
            <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => apply(Number(e.target.value))} className="min-w-0 flex-1 accent-gc-accent" />
            <span className="w-14 text-right text-[11px] text-white/65 tabular-nums">
                {value > 0 && unit === 'дБ' && name !== 'Поріг' ? '+' : ''}
                {value} {unit}
            </span>
        </label>
    );
    const block = 'space-y-1.5 rounded-xl bg-white/[0.03] p-2.5 ring-1 ring-white/[0.06]';
    const toggle = (title: string, on: boolean, flip: (v: boolean) => void, hint?: string): ReactNode => (
        <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={on} onChange={(e) => flip(e.target.checked)} className="accent-gc-accent" />
            {title}
            {hint && <span className="text-[11px] font-normal text-white/65">{hint}</span>}
        </label>
    );
    return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
            <div className="w-[520px] max-w-[94%] rounded-2xl bg-gc-pop p-4 ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-3 flex items-center">
                    <h2 className="flex-1 font-semibold">Фільтри звуку · {label}</h2>
                    <IconButton label="Закрити" onClick={onClose}>
                        <X size={16} />
                    </IconButton>
                </div>
                <div className="max-h-[70vh] space-y-2 overflow-y-auto">
                    {mic && (
                        <div className={block}>
                            {toggle('Шумозаглушення', fx.noise !== false, (v) => (set({ noise: v }), onRestart?.()), 'клавіатура, вентилятор, фон')}
                            {fx.noise !== false && (
                                <div className="flex gap-1 pl-6">
                                    {(
                                        [
                                            ['standard', 'Звичайне'],
                                            ['rnnoise', 'RNNoise — сильніше'],
                                        ] as const
                                    ).map(([id, label]) => (
                                        <button
                                            key={id}
                                            type="button"
                                            aria-pressed={(fx.noiseLevel ?? 'standard') === id}
                                            onClick={() => (set({ noiseLevel: id }), onRestart?.())}
                                            className={`rounded-md px-2 py-1 text-[11px] ring-1 ${(fx.noiseLevel ?? 'standard') === id ? 'bg-gc-accent/20 text-white ring-gc-accent/50' : 'text-white/70 ring-white/10 hover:bg-white/5'}`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    <div className={block}>
                        {toggle('Noise gate', gate.on, (v) => set({ gate: { ...gate, on: v } }), 'тиша, поки ви мовчите')}
                        {slider('Поріг', gate.threshold, -80, 0, 1, (v) => set({ gate: { ...gate, threshold: v } }), 'дБ', !gate.on)}
                    </div>
                    <div className={block}>
                        {toggle('Компресор', comp.on, (v) => set({ comp: { ...comp, on: v } }), 'рівняє тихе й гучне')}
                        {slider('Поріг', comp.threshold, -60, 0, 1, (v) => set({ comp: { ...comp, threshold: v } }), 'дБ', !comp.on)}
                        {slider('Співвідношення', comp.ratio, 1, 20, 0.5, (v) => set({ comp: { ...comp, ratio: v } }), ': 1', !comp.on)}
                    </div>
                    <div className={block}>{toggle('Лімітер', !!fx.limiter, (v) => set({ limiter: v }), 'не дає звуку перевантажитись (−1 дБ)')}</div>
                    <div className={block}>
                        <div className="text-sm font-medium">Еквалайзер</div>
                        {slider('Низькі', eq.low, -12, 12, 1, (v) => set({ eq: { ...eq, low: v } }), 'дБ')}
                        {slider('Середні', eq.mid, -12, 12, 1, (v) => set({ eq: { ...eq, mid: v } }), 'дБ')}
                        {slider('Високі', eq.high, -12, 12, 1, (v) => set({ eq: { ...eq, high: v } }), 'дБ')}
                    </div>
                    <div className={block}>
                        <div className="text-sm font-medium">Затримка синхронізації</div>
                        {slider('Затримка', fx.delay ?? 0, 0, 1000, 10, (v) => set({ delay: v }), 'мс')}
                        <p className="text-[11px] text-white/65">Якщо голос випереджає картинку з камери — додайте затримку.</p>
                    </div>
                </div>
                {fxActive(channel.fx) && (
                    <button type="button" onClick={() => ((channel.fx = { noise: fx.noise, noiseLevel: fx.noiseLevel }), onChange())} className="mt-3 flex items-center gap-1 text-xs text-white/65 hover:text-white">
                        <RotateCcw size={11} /> Скинути фільтри
                    </button>
                )}
            </div>
        </div>
    );
}

/** Виходи: ефір у LiveCast, RTMP (Twitch / YouTube / свій сервер), запис; якість виходу. */
function Outputs({ engine, onChange, run }: { engine: StudioEngine; onChange: () => void; run: (task: () => Promise<unknown>) => Promise<void> }) {
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState('');
    const [recordVod, setRecordVod] = useState(false);
    const [saved, setSaved] = useState<string | null>(null);
    const [viewers, setViewers] = useState<number | null>(null);
    const [ended, setEnded] = useState<number | null>(null);
    const out = engine.config.output;
    const [restream, setRestream] = useState(false);
    const dests = engine.config.restream;
    useEffect(() => {
        if (!engine.broadcastId) return;
        const id = engine.broadcastId;
        const timer = window.setInterval(() => {
            void api<{ broadcast?: { viewers?: number } }>('GET', `/api/v1/site/livecast/${id}/state`).then((s) => setViewers(s.broadcast?.viewers ?? null), () => undefined);
        }, 10_000);
        return () => window.clearInterval(timer);
    }, [engine.broadcastId]);
    const input = 'min-w-0 rounded-lg bg-white/5 px-2 py-1.5 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-gc-accent/50';
    return (
        <div className="grid grid-cols-3 gap-3 rounded-2xl bg-gc-glass p-3 ring-1 ring-white/10">
            <div className="flex flex-col gap-1.5">
                <div className="text-[13px] font-semibold text-white/65">Ефір LiveCast</div>
                {engine.cohostOf ? (
                    <>
                        <p className="text-sm">Ви у спільному ефірі{viewers === null ? '' : ` · дивляться: ${viewers}`}</p>
                        <button type="button" onClick={() => void run(() => engine.endLive())} className="rounded-lg bg-rose-500/80 py-1.5 text-sm font-semibold hover:bg-rose-500">
                            Вийти зі спільного ефіру
                        </button>
                    </>
                ) : engine.live ? (
                    <>
                        <p className="text-sm">{viewers === null ? 'У прямому ефірі' : `Дивляться: ${viewers}`}</p>
                        <button type="button" onClick={() =>
                                void run(async () => {
                                    const id = engine.broadcastId;
                                    await engine.endLive();
                                    setEnded(id);
                                })
                            } className="rounded-lg bg-rose-500/80 py-1.5 text-sm font-semibold hover:bg-rose-500">
                            Завершити ефір
                        </button>
                    </>
                ) : ended ? (
                    <StreamSummary id={ended} onClose={() => setEnded(null)} />
                ) : (
                    <>
                        <input className={input} placeholder="Назва ефіру" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
                        <input className={input} placeholder="Гра чи тема (необовʼязково)" value={category} onChange={(e) => setCategory(e.target.value)} maxLength={60} />
                        <label className="flex items-center gap-2 text-xs text-white/70" title="Ефір збережеться на сервері — у вкладці «Записи» LiveCast">
                            <input type="checkbox" checked={recordVod} onChange={(e) => setRecordVod(e.target.checked)} />
                            Записувати
                        </label>
                        <button type="button" disabled={title.trim().length < 3} onClick={() => void run(() => engine.goLive(title.trim(), category.trim() || null, recordVod))} className="rounded-lg bg-gc-action py-1.5 text-sm font-semibold text-white disabled:opacity-40">
                            Вийти в ефір
                        </button>
                        <CostreamInvites onJoin={(id) => void run(() => engine.joinCostream(id))} />
                    </>
                )}
            </div>
            <div className="flex flex-col gap-1.5">
                <div className="text-[13px] font-semibold text-white/65">Рестрім · Twitch, YouTube, Kick…</div>
                <div className="flex min-h-[30px] flex-wrap items-center gap-1">
                    {dests.length === 0 && <span className="text-xs text-white/65">Адрес ще немає.</span>}
                    {dests.map((d) => (
                        <button
                            key={d.id}
                            type="button"
                            disabled={engine.rtmp}
                            title={d.enabled ? 'Вимкнути' : 'Увімкнути'}
                            onClick={() => ((d.enabled = !d.enabled), onChange())}
                            className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-white/10 ${d.enabled ? 'text-white' : 'text-white/65 line-through'}`}
                            style={{ background: d.enabled ? `${PLATFORM_COLORS[d.platform]}40` : undefined }}
                        >
                            {PLATFORM_NAMES[d.platform]}
                        </button>
                    ))}
                    <button type="button" onClick={() => setRestream(true)} disabled={engine.rtmp} className="ml-auto text-xs text-gc-accent disabled:opacity-40">
                        Налаштувати
                    </button>
                </div>
                <button
                    type="button"
                    disabled={!engine.rtmp && engine.destinations.length === 0}
                    onClick={() => void run(() => (engine.rtmp ? engine.stopRtmp() : engine.startRtmp()))}
                    className={`rounded-lg py-1.5 text-sm font-semibold ring-1 disabled:opacity-40 ${engine.rtmp ? 'bg-rose-500/80 ring-rose-400' : 'bg-gc-accent/20 ring-gc-accent/50 hover:bg-gc-accent/30'}`}
                >
                    {engine.rtmp ? 'Зупинити рестрім' : engine.destinations.length > 1 ? `Почати рестрім (${engine.destinations.length})` : 'Почати рестрім'}
                </button>
                {restream && <RestreamDialog dests={dests} onChange={onChange} onClose={() => setRestream(false)} />}
            </div>
            <div className="flex flex-col gap-1.5">
                <div className="text-[13px] font-semibold text-white/65">Запис і якість</div>
                <div className="flex gap-1.5">
                    <select
                        className={`${input} flex-1`}
                        value={`${out.width}x${out.height}`}
                        disabled={engine.live || engine.rtmp || engine.recording}
                        onChange={(e) => {
                            const [w, h] = e.target.value.split('x').map(Number);
                            out.width = w;
                            out.height = h;
                            engine.resize();
                            onChange();
                        }}
                    >
                        <option value="1280x720">720p</option>
                        <option value="1920x1080">1080p</option>
                        <option value="2560x1440">1440p</option>
                    </select>
                    <select className={input} value={out.fps} disabled={engine.live || engine.rtmp || engine.recording} onChange={(e) => ((out.fps = Number(e.target.value)), onChange())}>
                        <option value={30}>30 FPS</option>
                        <option value={60}>60 FPS</option>
                    </select>
                </div>
                <label className="flex items-center gap-2 text-xs whitespace-nowrap text-white/65">
                    {out.bitrate} кбіт/с
                    <input type="range" min={1500} max={12000} step={500} value={out.bitrate} onChange={(e) => ((out.bitrate = Number(e.target.value)), onChange())} className="min-w-0 flex-1 accent-gc-accent" disabled={engine.live || engine.rtmp} aria-label="Бітрейт" />
                </label>
                <EncoderRow engine={engine} onChange={onChange} />
                <ProfileRow engine={engine} onChange={onChange} />
                <div className="flex gap-1.5">
                    <button
                        type="button"
                        onClick={() => void run(async () => (engine.recording ? setSaved(await engine.stopRecording()) : engine.startRecording()))}
                        className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm font-semibold ring-1 ${engine.recording ? 'bg-rose-500/80 ring-rose-400' : 'ring-white/15 hover:bg-white/5'}`}
                    >
                        <Circle size={10} fill="currentColor" className="text-rose-400" /> {engine.recording ? 'Зупинити запис' : 'Почати запис'}
                    </button>
                    {engine.config.vertical?.on && (
                        <button
                            type="button"
                            title={engine.recordingVertical ? 'Зупинити запис 9:16' : 'Записати вертикаль 9:16'}
                            onClick={() => void run(async () => (engine.recordingVertical ? setSaved(await engine.stopVerticalRecording()) : engine.startVerticalRecording()))}
                            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold ring-1 ${engine.recordingVertical ? 'bg-rose-500/80 ring-rose-400' : 'ring-white/15 hover:bg-white/5'}`}
                        >
                            <Smartphone size={13} /> 9:16
                        </button>
                    )}
                </div>
                <RecordingRow engine={engine} onChange={onChange} />
                {engine.recordNote ? <p className="truncate text-[11px] text-white/65" title={engine.recordNote}>{engine.recordNote}</p> : saved && <p className="truncate text-[11px] text-white/65" title={saved}>Збережено: {saved}</p>}
                <ReplayRow engine={engine} onChange={onChange} run={run} />
            </div>
        </div>
    );
}

/** Запис у файл: формат, нарізка на частини, окремі доріжки звуку й папка (як в OBS). */
function RecordingRow({ engine, onChange }: { engine: StudioEngine; onChange: () => void }): React.JSX.Element {
    const rec = recordingOf(engine.config.recording);
    const set = (patch: Partial<typeof rec>): void => {
        engine.config.recording = { ...rec, ...patch };
        onChange();
    };
    const busy = engine.recording;
    const input = 'min-w-0 rounded-lg bg-white/5 px-2 py-1.5 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-gc-accent/50';
    const format = RECORD_FORMATS.find((f) => f.id === rec.format);
    return (
        <>
            <div className="flex gap-1.5">
                <select className={input} value={rec.format} disabled={busy} onChange={(e) => set({ format: e.target.value as typeof rec.format })} aria-label="Формат запису" title={format?.hint}>
                    {RECORD_FORMATS.map((f) => (
                        <option key={f.id} value={f.id}>
                            {f.label}
                        </option>
                    ))}
                </select>
                <select className={`${input} flex-1`} value={rec.splitMin} disabled={busy} onChange={(e) => set({ splitMin: Number(e.target.value) })} aria-label="Нарізка запису на частини">
                    {SPLIT_CHOICES.map((m) => (
                        <option key={m} value={m}>
                            {m === 0 ? 'Один файл' : m < 60 ? `По ${m} хв` : `По ${m / 60} год`}
                        </option>
                    ))}
                </select>
                <IconButton label={rec.folder ? `Папка записів: ${rec.folder}` : 'Папка записів: Відео/GameCon'} onClick={() => void window.gamecon.studio.recShow(rec.folder)}>
                    <FolderOpen size={14} />
                </IconButton>
                <IconButton
                    label="Змінити папку записів"
                    onClick={() =>
                        void window.gamecon.studio.recFolder(rec.folder).then((dir) => {
                            if (dir) set({ folder: dir });
                        })
                    }
                >
                    <FolderCog size={14} />
                </IconButton>
            </div>
            <label className="flex items-center gap-2 text-xs whitespace-nowrap text-white/70" title={`Для монтажу: мікс + ${TRACKS.map((t) => t.label.toLowerCase()).concat('обрані програми').join(', ')} — кожне окремою доріжкою`}>
                <input type="checkbox" checked={rec.tracks} disabled={busy} onChange={(e) => set({ tracks: e.target.checked })} className="accent-gc-accent" />
                Окремі доріжки звуку
            </label>
        </>
    );
}

/** Буфер повтору: студія весь час тримає останні 30–120 с виходу; Ctrl+Alt+B — у файл і в «Моменти». */
/** Кодувальник RTMP: процесор чи відеокарта (лише ті, що справді працюють), пресет і тест швидкості інтернету. */
function EncoderRow({ engine, onChange }: { engine: StudioEngine; onChange: () => void }): React.JSX.Element {
    const [list, setList] = useState<{ id: string; label: string }[]>([{ id: 'x264', label: 'Процесор' }]);
    const [test, setTest] = useState<string | null>(null);
    useEffect(() => {
        void window.gamecon.studio.encoders().then((l) => {
            setList(l);
            // Уперше — найкраща відеокарта, якщо є (вона знімає навантаження з процесора в грі).
            if (!engine.config.encoder && l.length > 0) {
                engine.config.encoder = { id: l[0].id, preset: 'balanced' };
                onChange();
            }
        });
    }, [engine, onChange]);
    const enc = engine.config.encoder ?? { id: 'x264', preset: 'balanced' };
    const set = (patch: Partial<typeof enc>): void => {
        engine.config.encoder = { ...enc, ...patch };
        onChange();
    };
    const busy = engine.rtmp;
    const input = 'min-w-0 rounded-lg bg-white/5 px-2 py-1.5 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-gc-accent/50';
    const speedTest = async (): Promise<void> => {
        setTest('Міряємо…');
        const r = await window.gamecon.studio.speedTest();
        if (!r.ok || !r.kbps) return setTest(r.message ?? 'Не вдалося. Спробуйте ще раз.');
        const out = engine.config.output;
        const kbps = recommendBitrate(r.kbps, out.height, out.fps);
        if (!busy && !engine.live) {
            out.bitrate = kbps;
            onChange();
        }
        setTest(`${(r.kbps / 1000).toFixed(1)} Мбіт/с → ${kbps} кбіт/с`);
    };
    return (
        <>
            <div className="flex gap-1.5">
                <select className={`${input} min-w-0 flex-1`} value={enc.id} disabled={busy} onChange={(e) => set({ id: e.target.value })} aria-label="Кодувальник" title="Чим кодувати трансляцію: відеокарта (NVENC — NVIDIA, AMF — AMD, QSV — Intel) не навантажує процесор у грі">
                    {list.map((e) => (
                        <option key={e.id} value={e.id}>
                            {e.label}
                        </option>
                    ))}
                </select>
                <select className={input} value={enc.preset} disabled={busy} onChange={(e) => set({ preset: e.target.value })} aria-label="Пресет кодування">
                    {PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                            {p.label}
                        </option>
                    ))}
                </select>
                <IconButton label="Тест швидкості: підібрати бітрейт під інтернет" onClick={() => void speedTest()}>
                    <Gauge size={14} />
                </IconButton>
            </div>
            {test && <p className="-mt-1 truncate text-[11px] text-white/65">Інтернет: {test}</p>}
        </>
    );
}

function ReplayRow({ engine, onChange, run }: { engine: StudioEngine; onChange: () => void; run: (task: () => Promise<unknown>) => Promise<void> }) {
    const replay = (engine.config.replay ??= { on: false, seconds: 30 });
    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
                <label className="flex flex-1 items-center gap-1.5 text-xs text-white/70" title="Студія весь час тримає останні секунди виходу в пам’яті">
                    <input
                        type="checkbox"
                        checked={replay.on}
                        onChange={(e) => {
                            replay.on = e.target.checked;
                            if (replay.on) engine.startReplay();
                            else engine.stopReplay();
                            onChange();
                        }}
                    />
                    Буфер повтору
                </label>
                <select className="rounded-md bg-white/5 px-1.5 py-0.5 text-xs ring-1 ring-white/10" value={replay.seconds} onChange={(e) => ((replay.seconds = Number(e.target.value)), onChange())} aria-label="Тривалість повтору">
                    {REPLAY_CHOICES.map((s) => (
                        <option key={s} value={s}>
                            {s} с
                        </option>
                    ))}
                </select>
                <button
                    type="button"
                    disabled={!engine.replaying}
                    onClick={() => void run(() => engine.saveReplay())}
                    title={`Зберегти останні ${replay.seconds} с (${hotkeyLabel('CommandOrControl+Alt+B')})`}
                    className="flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-white/15 hover:bg-white/5 disabled:opacity-40"
                >
                    <History size={12} /> Зберегти
                </button>
            </div>
            {engine.replayNote && <p className="truncate text-[11px] text-white/65">{engine.replayNote}</p>}
        </div>
    );
}

/** Вибір екрана чи вікна для захоплення — мініатюри від Windows. */
function CapturePicker({ kind, onPick, onClose }: { kind: 'screen' | 'window'; onPick: (c: CaptureSource) => void; onClose: () => void }) {
    const [sources, setSources] = useState<CaptureSource[] | null>(null);
    useEffect(() => {
        void window.gamecon.studio.sources().then((all) => setSources(all.filter((s) => s.kind === kind)));
    }, [kind]);
    return (
        <div className="absolute inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
            <div className="w-[760px] max-w-[92%] rounded-2xl bg-gc-pop p-4 ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-3 flex items-center">
                    <h2 className="flex-1 font-semibold">{kind === 'screen' ? 'Оберіть екран' : 'Оберіть вікно'}</h2>
                    <IconButton label="Закрити" onClick={onClose}>
                        <X size={16} />
                    </IconButton>
                </div>
                <div className="grid max-h-[60vh] grid-cols-3 gap-3 overflow-y-auto">
                    {sources === null && <p className="text-sm text-white/65">Шукаємо…</p>}
                    {sources?.map((s) => (
                        <button key={s.id} type="button" onClick={() => onPick(s)} className="rounded-xl p-2 text-left ring-1 ring-white/10 hover:bg-white/5 hover:ring-gc-accent/50">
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

type ChatMsg = { id: number; body: string | null; gift: { emoji: string; label: string } | null; user: { id: number; name: string } | null };

/** Права колонка під час ефіру: спільний чат або керування (цілі, «Ставка», гості, спільний ефір, рейд). */
function LivePanel({ id, host, onRaid }: { id: number | null; host: boolean; onRaid: () => void }) {
    const [tab, setTab] = useState<'chat' | 'control'>('chat');
    const tabs = [
        ['chat', 'Чат'],
        ['control', 'Керування ефіром'],
    ] as const;
    const control = id !== null && host;
    return (
        <div className="flex min-h-0 flex-col gap-1.5">
            {control && (
                <div className="flex gap-1 text-xs">
                    {tabs.map(([k, label]) => (
                        <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg px-2.5 py-1 ${tab === k ? 'bg-gc-accent/20 text-white ring-1 ring-gc-accent/40' : 'text-white/70 hover:bg-white/5'}`}>
                            {label}
                        </button>
                    ))}
                </div>
            )}
            {control && tab === 'control' ? <HostExtras id={id} onRaid={onRaid} /> : <LiveChat id={id} />}
        </div>
    );
}

type Line = { key: string; platform: 'gamecon' | Platform; author: string; color: string | null; text: string; gift: boolean };
const SHORT: Record<Line['platform'], string> = { gamecon: 'GC', twitch: 'TW', youtube: 'YT', kick: 'K', facebook: 'FB', custom: 'RT' };

/**
 * Спільний чат просто в Студії: глядачі GameCon (з подарунками) і чати Twitch, YouTube, Kick
 * з рестріму — однією стрічкою з позначкою платформи. Відповідь іде в чат GameCon.
 */
function LiveChat({ id }: { id: number | null }) {
    const [lines, setLines] = useState<Line[]>([]);
    const [statuses, setStatuses] = useState<Record<string, ChatStatus>>({});
    const [stats, setStats] = useState({ viewers: 0, likes: 0 });
    const [body, setBody] = useState('');
    const box = useRef<HTMLDivElement>(null);
    const seen = useRef(new Set<number>());
    const push = (add: Line[]): void => {
        if (add.length) setLines((l) => [...l, ...add].slice(-300));
    };
    const absorb = (msgs: ChatMsg[]): void =>
        push(
            msgs
                .filter((m) => !seen.current.has(m.id) && seen.current.add(m.id))
                .map((m) => ({ key: `gc${m.id}`, platform: 'gamecon', author: m.user?.name ?? '', color: null, text: m.gift ? `${m.gift.emoji} «${m.gift.label}»` : (m.body ?? ''), gift: m.gift !== null })),
        );
    useEffect(() => {
        const offMsg = window.gamecon.studio.onChatMessage((m: ChatLine) => push([{ key: `${m.platform}${m.id}`, platform: m.platform, author: m.author, color: m.color, text: m.text, gift: m.text.startsWith('💰') }]));
        const offStatus = window.gamecon.studio.onChatStatus((st: ChatStatus) => setStatuses((x) => ({ ...x, [st.platform]: st })));
        return () => {
            offMsg();
            offStatus();
        };
    }, []);
    useEffect(() => {
        if (id === null) return;
        let stop = false;
        const tick = async (): Promise<void> => {
            const s = await api<{ messages: ChatMsg[]; broadcast: { viewers: number; likes: number } }>('GET', `/api/v1/site/livecast/${id}/state`).catch(() => null);
            if (!s || stop) return;
            absorb(s.messages);
            setStats({ viewers: s.broadcast.viewers, likes: s.broadcast.likes });
        };
        void tick();
        const t = window.setInterval(tick, 3000);
        return () => {
            stop = true;
            window.clearInterval(t);
        };
    }, [id]);
    useEffect(() => box.current?.scrollTo({ top: box.current.scrollHeight }), [lines.length]);
    const send = async (): Promise<void> => {
        if (!body.trim() || id === null) return;
        const s = await api<{ messages: ChatMsg[] }>('POST', `/api/v1/site/livecast/${id}/messages`, { body: body.trim() }).catch(() => null);
        if (s) absorb(s.messages);
        setBody('');
    };
    return (
        <div className="flex min-h-0 flex-col rounded-2xl bg-gc-glass ring-1 ring-white/10">
            <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5 pb-2 text-xs">
                <span className="font-semibold tracking-wide text-white/65 uppercase">Спільний чат</span>
                {Object.values(statuses).map((st) => (
                    <span key={st.platform} title={st.message ?? (st.state === 'live' ? 'Чат підключено' : 'Підключаємо…')} className={`rounded px-1 text-[11px] font-bold ${st.state === 'error' ? 'text-rose-300 line-through' : st.state === 'live' ? 'text-white' : 'text-white/65'}`} style={{ background: `${PLATFORM_COLORS[st.platform]}33` }}>
                        {PLATFORM_NAMES[st.platform]}
                    </span>
                ))}
                {id !== null && <span className="ml-auto text-white/65">👁 {stats.viewers} · ♥ {stats.likes}</span>}
            </div>
            <div ref={box} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 text-[13px]">
                {lines.length === 0 && <p className="py-4 text-center text-xs text-white/65">Глядачі всіх платформ напишуть тут.</p>}
                {lines.map((m) => (
                    <p key={m.key} className={`break-words ${m.gift ? 'rounded-md bg-gc-accent/15 px-1.5 py-0.5' : ''}`}>
                        <span className="mr-1 rounded px-1 align-[1px] text-[11px] font-bold text-white" style={{ background: PLATFORM_COLORS[m.platform] }} title={m.platform === 'gamecon' ? 'GameCon' : PLATFORM_NAMES[m.platform]}>
                            {SHORT[m.platform]}
                        </span>
                        <b style={{ color: m.color ?? '#7ea2ff' }}>{m.author}</b> <span className="text-white/80">{m.text}</span>
                    </p>
                ))}
            </div>
            {id !== null && (
                <form
                    className="flex gap-1.5 p-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void send();
                    }}
                >
                    <input value={body} maxLength={280} onChange={(e) => setBody(e.target.value)} placeholder="Відповісти глядачам GameCon…" className="min-w-0 flex-1 rounded-lg bg-white/5 px-2 py-1.5 text-sm outline-none ring-1 ring-white/10 focus:ring-gc-accent/50" />
                    <button type="submit" className="rounded-lg bg-gc-accent/20 px-2.5 text-sm ring-1 ring-gc-accent/40 hover:bg-gc-accent/30">→</button>
                </form>
            )}
        </div>
    );
}

const CHAT_HINT: Partial<Record<Platform, string>> = { twitch: 'Канал Twitch для чату', youtube: '@канал чи посилання на ефір', kick: 'Канал Kick для чату' };

/** Адреси рестріму: платформа, сервер (підставляється сам), ключ і звідки читати чат. */
function RestreamDialog({ dests, onChange, onClose }: { dests: Destination[]; onChange: () => void; onClose: () => void }) {
    const input = 'min-w-0 rounded-lg bg-white/5 px-2 py-1.5 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-gc-accent/50';
    const add = (platform: Platform): void => {
        dests.push({ id: uid(), platform, server: DEFAULT_SERVERS[platform], key: '', enabled: true, chat: '' });
        onChange();
    };
    return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
            <div className="w-[720px] max-w-[94%] rounded-2xl bg-gc-pop p-4 ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-1 flex items-center">
                    <h2 className="flex-1 font-semibold">Рестрім</h2>
                    <IconButton label="Закрити" onClick={onClose}>
                        <X size={16} />
                    </IconButton>
                </div>
                <p className="mb-3 text-xs text-white/65">Один ефір іде одразу на всі увімкнені адреси. Ключі зберігаються лише на цьому ПК; глядачі GameCon бачать тільки назви платформ.</p>
                <div className="max-h-[55vh] space-y-2 overflow-y-auto">
                    {dests.map((d) => (
                        <div key={d.id} className="grid grid-cols-[110px_1fr_1fr_auto] items-center gap-1.5 rounded-xl bg-white/[0.03] p-2 ring-1 ring-white/[0.06]">
                            <select
                                className={input}
                                value={d.platform}
                                onChange={(e) => {
                                    const p = e.target.value as Platform;
                                    if (!d.server || d.server === DEFAULT_SERVERS[d.platform]) d.server = DEFAULT_SERVERS[p];
                                    d.platform = p;
                                    onChange();
                                }}
                            >
                                {(Object.keys(PLATFORM_NAMES) as Platform[]).map((p) => (
                                    <option key={p} value={p}>
                                        {PLATFORM_NAMES[p]}
                                    </option>
                                ))}
                            </select>
                            <input className={input} placeholder="rtmp://сервер/app" value={d.server} onChange={(e) => ((d.server = e.target.value), onChange())} />
                            <input className={input} type="password" placeholder="Ключ трансляції" value={d.key} onChange={(e) => ((d.key = e.target.value), onChange())} />
                            <div className="flex items-center gap-1">
                                <label className="flex items-center gap-1 text-xs text-white/70">
                                    <input type="checkbox" checked={d.enabled} onChange={(e) => ((d.enabled = e.target.checked), onChange())} /> Увімк.
                                </label>
                                <label className="flex items-center gap-1 text-xs text-white/70" title="Слати сюди вертикальний вихід 9:16 (Shorts, TikTok) замість основного">
                                    <input type="checkbox" checked={!!d.vertical} onChange={(e) => ((d.vertical = e.target.checked || undefined), onChange())} /> 9:16
                                </label>
                                <IconButton
                                    label="Видалити адресу"
                                    onClick={() => {
                                        dests.splice(dests.indexOf(d), 1);
                                        onChange();
                                    }}
                                >
                                    <Trash2 size={13} />
                                </IconButton>
                            </div>
                            {CHAT_HINT[d.platform] && <input className={`${input} col-span-3 col-start-2`} placeholder={CHAT_HINT[d.platform]} value={d.chat} onChange={(e) => ((d.chat = e.target.value), onChange())} />}
                        </div>
                    ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {(['twitch', 'youtube', 'kick', 'facebook', 'custom'] as Platform[]).map((p) => (
                        <button key={p} type="button" onClick={() => add(p)} className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm ring-1 ring-white/15 hover:bg-white/5">
                            <Plus size={13} /> {PLATFORM_NAMES[p]}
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
function RemotePanel({ engine }: { engine: StudioEngine }) {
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
            <label className="flex items-center gap-2 text-xs text-white/70" title="Керуйте сценами, мікрофоном і записом з телефона в тій самій мережі">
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
                <div className="mt-1.5 flex items-start gap-2 rounded-lg bg-white/[0.04] p-2 ring-1 ring-white/10">
                    <img src={remote.qr} alt="QR-код пульта" className="h-24 w-24 shrink-0 rounded-md" />
                    <p className="min-w-0 text-[11px] leading-snug text-white/65">
                        Скануйте телефоном у тій самій мережі Wi-Fi. Ключ у посиланні діє, поки пульт увімкнено.
                    </p>
                </div>
            )}
        </div>
    );
}

function AutoSwitchPanel({ config, onChange }: { config: StudioConfig; onChange: () => void }) {
    const auto: AutoSwitch = config.autoSwitch ?? { enabled: false, game: config.scenes[0]?.id ?? '', idle: config.scenes.find((s) => /перерв/i.test(s.name))?.id ?? '', rules: [] };
    const set = (patch: Partial<AutoSwitch>): void => {
        config.autoSwitch = { ...auto, ...patch };
        onChange();
    };
    const select = 'min-w-0 flex-1 rounded-md bg-white/5 px-1.5 py-1 text-xs text-white outline-none';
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
            <label className="flex items-center gap-2 text-xs text-white/70" title="Сцена змінюється сама, коли гра виходить у фокус або згортається">
                <input type="checkbox" checked={auto.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="accent-gc-accent" />
                Автоперемикання сцен
            </label>
            {auto.enabled && (
                <div className="mt-1.5 space-y-1 text-[11px] text-white/65">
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
                                className="min-w-0 flex-1 rounded-md bg-white/5 px-1.5 py-1 text-xs text-white outline-none"
                            />
                            <span className="text-white/65">→</span>
                            {scenes(r.scene, (scene) => set({ rules: auto.rules.map((x, j) => (j === i ? { ...x, scene } : x)) }))}
                            <button type="button" aria-label="Прибрати правило" onClick={() => set({ rules: auto.rules.filter((_, j) => j !== i) })} className="rounded p-1 text-white/65 hover:text-white">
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
function SceneTransition({ engine, scene, onChange }: { engine: StudioEngine; scene: Scene; onChange: () => void }) {
    const config = engine.config;
    const usesStinger = config.transitionKind === 'stinger' || config.scenes.some((s) => s.transitionKind === 'stinger');
    const select = 'mt-1 w-full rounded-lg bg-white/5 px-2 py-1 text-sm text-white outline-none';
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
        <div className="mt-3 space-y-2 text-xs text-white/65">
            {usesStinger && (
                <div className="rounded-lg bg-white/[0.03] p-2">
                    <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-white/70">{config.stinger?.name ?? 'Відео не обрано'}</span>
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

/** Вибір відео чи аудіо: файли одразу кладуться в IndexedDB, повертаються ключі й назви. */
function chooseMediaFiles(): Promise<{ key: string; name: string }[]> {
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
    const field = 'min-w-0 rounded-lg bg-white/5 px-2 py-1 text-sm text-white outline-none';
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
        <div className="mb-1.5 space-y-1.5 text-xs text-white/70">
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
                        <button key={x.url} type="button" onClick={() => (setUrl(x.url), set({ url: x.url }))} className="rounded-full bg-white/5 px-2 py-0.5 hover:bg-white/10">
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

/** Кнопка й панель статистики: кадри, бітрейт, процесор, диск і попередження до того, як ефір посиплеться. */
function StatsButton({ engine }: { engine: StudioEngine }) {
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
                className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs ${warnings.length ? 'text-amber-300' : 'text-white/65'} hover:bg-white/10`}
            >
                <Activity size={13} /> Статистика{warnings.length > 0 && ` · ${warnings.length}`}
            </button>
            {open && (
                <div className="absolute top-full left-0 z-30 mt-1 w-80 rounded-xl bg-gc-pop p-3 text-xs ring-1 ring-white/10 backdrop-blur-xl">
                    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                        {rows.map(([k, v]) => (
                            <div key={k} className="contents">
                                <dt className="text-white/65">{k}</dt>
                                <dd className="text-right font-mono tabular-nums">{v}</dd>
                            </div>
                        ))}
                    </dl>
                    {warnings.length > 0 ? (
                        <ul className="mt-2 space-y-1 border-t border-white/10 pt-2 text-amber-200">
                            {warnings.map((w) => (
                                <li key={w}>· {w}</li>
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-2 border-t border-white/10 pt-2 text-emerald-300">Усе стабільно.</p>
                    )}
                </div>
            )}
        </div>
    );
}

/** Свої налаштування якості для поточної колекції (гри): вмикаються при перемиканні колекції. */
function ProfileRow({ engine, onChange }: { engine: StudioEngine; onChange: () => void }) {
    const config = engine.config;
    const list = ensureCollections(config, uid);
    const current = list.find((c) => c.id === config.collection);
    if (!current || list.length < 2) return null;
    return (
        <label className="flex items-center gap-2 text-xs text-white/70" title="Роздільність, FPS, бітрейт і кодувальник запам'ятаються для цієї колекції й увімкнуться, коли ви її оберете">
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
function Collections({ engine, onChange, onError }: { engine: StudioEngine; onChange: () => void; onError: (message: string | null) => void }) {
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
    const control = 'grid h-7 w-7 shrink-0 place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white';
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
                className="min-w-0 flex-1 rounded-md bg-white/5 px-1.5 py-1 text-xs text-white outline-none"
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
                onClick={() => {
                    const name = window.prompt('Назва колекції (напр. CS2 чи GTA RP)', '');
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
