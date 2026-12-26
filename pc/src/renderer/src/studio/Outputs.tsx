import { Circle, History, Smartphone, Gauge, FolderOpen, FolderCog } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PLATFORM_NAMES } from '../../../main/restream-pure';
import { CostreamInvites, PLATFORM_COLORS } from '@/pages/live/CoStream';
import { StreamSummary } from '@/pages/live/LiveExtras';
import { IconButton } from '@/components/ui';
import { api } from '@/lib/api';
import { StudioEngine } from './engine';
import { REPLAY_CHOICES } from './pure';
import { PRESETS, recommendBitrate } from '../../../main/encoders';
import { RECORD_FORMATS, recordingOf, SPLIT_CHOICES, TRACKS } from '../../../main/record-pure';
import { hotkeyLabel } from '../../../main/studio-hotkeys';
import { RestreamDialog } from './Restream';
import { ProfileRow } from './Panels';

/** Виходи: ефір у LiveCast, RTMP (Twitch / YouTube / свій сервер), запис; якість виходу. */
export function Outputs({ engine, onChange, run }: { engine: StudioEngine; onChange: () => void; run: (task: () => Promise<unknown>) => Promise<void> }) {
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
    const input = 'min-w-0 rounded-lg bg-ink/5 px-2 py-1.5 text-sm text-ink outline-none ring-1 ring-ink/10 focus:ring-gc-accent/50';
    return (
        <div className="grid grid-cols-3 gap-3 rounded-2xl bg-gc-glass p-3 ring-1 ring-ink/10">
            <div className="flex flex-col gap-1.5">
                <div className="text-[13px] font-semibold text-ink/65">Ефір LiveCast</div>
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
                        <label className="flex items-center gap-2 text-xs text-ink/70" title="Ефір збережеться на сервері — у вкладці «Записи» LiveCast">
                            <input type="checkbox" checked={recordVod} onChange={(e) => setRecordVod(e.target.checked)} />
                            Записувати
                        </label>
                        <button type="button" disabled={title.trim().length < 3} onClick={() => void run(() => engine.goLive(title.trim(), category.trim() || null, recordVod))} className="rounded-lg bg-gc-action py-1.5 text-sm font-semibold text-ink disabled:opacity-40">
                            Вийти в ефір
                        </button>
                        <CostreamInvites onJoin={(id) => void run(() => engine.joinCostream(id))} />
                    </>
                )}
            </div>
            <div className="flex flex-col gap-1.5">
                <div className="text-[13px] font-semibold text-ink/65">Рестрім · Twitch, YouTube, Kick…</div>
                <div className="flex min-h-[30px] flex-wrap items-center gap-1">
                    {dests.length === 0 && <span className="text-xs text-ink/65">Адрес ще немає.</span>}
                    {dests.map((d) => (
                        <button
                            key={d.id}
                            type="button"
                            disabled={engine.rtmp}
                            title={d.enabled ? 'Вимкнути' : 'Увімкнути'}
                            onClick={() => ((d.enabled = !d.enabled), onChange())}
                            className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-ink/10 ${d.enabled ? 'text-ink' : 'text-ink/65 line-through'}`}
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
                <div className="text-[13px] font-semibold text-ink/65">Запис і якість</div>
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
                <label className="flex items-center gap-2 text-xs whitespace-nowrap text-ink/65">
                    {out.bitrate} кбіт/с
                    <input type="range" min={1500} max={12000} step={500} value={out.bitrate} onChange={(e) => ((out.bitrate = Number(e.target.value)), onChange())} className="min-w-0 flex-1 accent-gc-accent" disabled={engine.live || engine.rtmp} aria-label="Бітрейт" />
                </label>
                <EncoderRow engine={engine} onChange={onChange} />
                <ProfileRow engine={engine} onChange={onChange} />
                <div className="flex gap-1.5">
                    <button
                        type="button"
                        onClick={() => void run(async () => (engine.recording ? setSaved(await engine.stopRecording()) : engine.startRecording()))}
                        className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm font-semibold ring-1 ${engine.recording ? 'bg-rose-500/80 ring-rose-400' : 'ring-ink/15 hover:bg-ink/5'}`}
                    >
                        <Circle size={10} fill="currentColor" className="text-rose-400" /> {engine.recording ? 'Зупинити запис' : 'Почати запис'}
                    </button>
                    {engine.config.vertical?.on && (
                        <button
                            type="button"
                            title={engine.recordingVertical ? 'Зупинити запис 9:16' : 'Записати вертикаль 9:16'}
                            onClick={() => void run(async () => (engine.recordingVertical ? setSaved(await engine.stopVerticalRecording()) : engine.startVerticalRecording()))}
                            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold ring-1 ${engine.recordingVertical ? 'bg-rose-500/80 ring-rose-400' : 'ring-ink/15 hover:bg-ink/5'}`}
                        >
                            <Smartphone size={13} /> 9:16
                        </button>
                    )}
                </div>
                <RecordingRow engine={engine} onChange={onChange} />
                {engine.recordNote ? <p className="truncate text-[11px] text-ink/65" title={engine.recordNote}>{engine.recordNote}</p> : saved && <p className="truncate text-[11px] text-ink/65" title={saved}>Збережено: {saved}</p>}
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
    const input = 'min-w-0 rounded-lg bg-ink/5 px-2 py-1.5 text-sm text-ink outline-none ring-1 ring-ink/10 focus:ring-gc-accent/50';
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
            <label className="flex items-center gap-2 text-xs whitespace-nowrap text-ink/70" title={`Для монтажу: мікс + ${TRACKS.map((t) => t.label.toLowerCase()).concat('обрані програми').join(', ')} — кожне окремою доріжкою`}>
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
    const input = 'min-w-0 rounded-lg bg-ink/5 px-2 py-1.5 text-sm text-ink outline-none ring-1 ring-ink/10 focus:ring-gc-accent/50';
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
            {test && <p className="-mt-1 truncate text-[11px] text-ink/65">Інтернет: {test}</p>}
        </>
    );
}

function ReplayRow({ engine, onChange, run }: { engine: StudioEngine; onChange: () => void; run: (task: () => Promise<unknown>) => Promise<void> }) {
    const replay = (engine.config.replay ??= { on: false, seconds: 30 });
    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
                <label className="flex flex-1 items-center gap-1.5 text-xs text-ink/70" title="Студія весь час тримає останні секунди виходу в пам’яті">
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
                <select className="rounded-md bg-ink/5 px-1.5 py-0.5 text-xs ring-1 ring-ink/10" value={replay.seconds} onChange={(e) => ((replay.seconds = Number(e.target.value)), onChange())} aria-label="Тривалість повтору">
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
                    className="flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-ink/15 hover:bg-ink/5 disabled:opacity-40"
                >
                    <History size={12} /> Зберегти
                </button>
            </div>
            {engine.replayNote && <p className="truncate text-[11px] text-ink/65">{engine.replayNote}</p>}
        </div>
    );
}
