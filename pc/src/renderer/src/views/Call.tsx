import { joinSoundOf, playSound } from '@/components/JoinSound';
import { useHotkeyLabel } from '@/components/Hotkeys';
import { TalkingMuted } from '@/components/TalkingMuted';
import { SoundCheck, presetAudio, switchAudio, useSilenceHint } from '@/components/SoundCheck';
import { DrawButtons, DrawLayer, useScreenDraw, wireDraw } from '@/components/ScreenDrawing';
import type { DrawTool, ScreenDraw } from '@/lib/screen-draw';
import { CameraPicker } from '@/components/CameraPicker';
import { Hand, Sparkles, Headphones, HeadphoneOff, Maximize2, Mic, MicOff, Minus, MonitorUp, PhoneOff, Settings2, Video, VideoOff } from 'lucide-react';
import { type LocalAudioTrack, type LocalTrackPublication, type Participant, type RemoteParticipant, type RemoteTrack, Room, RoomEvent, Track } from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallRoom } from '../../../preload';
import { Avatar, Empty, IconButton } from '@/components/ui';
import { api, type User } from '@/lib/api';
import { useMe } from '@/lib/me';
import { applyNoise } from '@/lib/noise';
import { CaptionsBar, DEFAULT_SETTINGS, loadVoiceSettings, useCaptionUpload, useVoiceLive, type VoiceSettings, VoiceLivePanel } from '@/components/VoiceLive';

type Person = User & { muted?: boolean; hand?: boolean; speaker?: boolean; manager?: boolean };
/** Відео в кімнаті: демонстрація екрана чи камера когось із учасників (або своя). */
type Tile = { key: string; identity: string; user: number; screen: boolean; track: Track };

type RoomState = { id: number; name: string; stage: boolean; participants: Person[] };

const userId = (p: Participant): number => Number(p.identity.replace(/^u/, '')) || 0;

/**
 * Вікно голосової кімнати (LiveKit): хто в кімнаті й хто говорить, мікрофон (Ctrl+Shift+M — і з гри),
 * вимкнути звук, підняти руку на сцені, вибір мікрофона, вийти. Вікно завжди поверх і живе окремо
 * від режимів — дзвінок не рветься, коли людина перемикає єдине вікно й віджети.
 */
export function CallView() {
    const { me } = useMe();
    const muteKey = useHotkeyLabel('mute');
    const [target, setTarget] = useState<CallRoom | null>(null);
    const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
    const [error, setError] = useState<string | null>(null);
    const [muted, setMuted] = useState(false);
    const [deafened, setDeafened] = useState(false);
    const [speaking, setSpeaking] = useState<number[]>([]);
    const [state, setState] = useState<RoomState | null>(null);
    const [checking, setChecking] = useState(false);
    const [tiles, setTiles] = useState<Tile[]>([]);
    const [focus, setFocus] = useState<string | null>(null);
    const [sharing, setSharing] = useState(false);
    const [camera, setCamera] = useState(false);
    const room = useRef<Room | null>(null);
    const { draw, allowed, tool, setTool } = useScreenDraw(room);
    useSilenceHint(room, status === 'live', setError);
    const audio = useRef<HTMLDivElement>(null);
    const deafRef = useRef(false);
    const [settings, setSettings] = useState<VoiceSettings>(DEFAULT_SETTINGS);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const [quiet, setQuiet] = useState(false);
    const [panel, setPanel] = useState(false);
    const [remotes, setRemotes] = useState<{ identity: string; name: string }[]>([]);
    // Звуки входу чути, поки їх не вимкнено; у «Тихій кімнаті» — ніколи. Ref — бо обробник LiveKit живе всю розмову.
    const soundsOff = useRef(false);
    soundsOff.current = settings.sounds_off || quiet;
    const ptt = settings.ptt || quiet;
    const liveKey = status === 'live' && target ? `room-${target.id}` : null;
    const { live, captions, poll } = useVoiceLive(liveKey, settings.sounds_off, setQuiet);
    useCaptionUpload(liveKey, !!live?.captions_on, status === 'live' ? room.current : null);

    // Кімната: при відкритті вікна й коли модуль просить перейти в іншу.
    useEffect(() => {
        void window.gamecon.call.room().then((r) => r && setTarget(r));
        return window.gamecon.call.onRoom(setTarget);
    }, []);

    const loadState = useCallback(async (r: CallRoom) => {
        try {
            const s = await api<{ rooms: RoomState[] }>('GET', `/api/v1/voice/${r.owner.type}/${r.owner.id}`);
            setState(s.rooms.find((x) => x.id === r.id) ?? null);
        } catch {
            // Тимчасово без мережі — список оновиться наступного разу.
        }
    }, []);

    const leave = useCallback(async (close: boolean) => {
        await room.current?.disconnect();
        room.current = null;
        setStatus('idle');
        window.gamecon.call.publish(null);
        await window.gamecon.call.left();
        if (close) void window.gamecon.window.close();
    }, []);

    // Підключення до LiveKit.
    useEffect(() => {
        if (!target) return;
        let cancelled = false;
        const connect = async (): Promise<void> => {
            await room.current?.disconnect();
            setStatus('connecting');
            setError(null);
            try {
                const join = await api<{ url: string; token: string }>('POST', `/api/v1/voice/rooms/${target.id}/join`);
                const prefs = await loadVoiceSettings();
                setSettings(prefs);
                const lk = new Room({ adaptiveStream: true, dynacast: true, audioCaptureDefaults: { echoCancellation: true, noiseSuppression: prefs.noise && prefs.noise_level === 'standard', autoGainControl: true } });
                const syncPeople = (): void => setRemotes([...lk.remoteParticipants.values()].map((p) => ({ identity: p.identity, name: p.name || p.identity })));
                const addTile = (track: Track, who: Participant): void => {
                    const tile = { key: track.sid ?? `${who.identity}-${track.source}`, identity: who.identity, user: userId(who), screen: track.source === Track.Source.ScreenShare, track };
                    setTiles((list) => [...list.filter((t) => t.key !== tile.key), tile]);
                };
                const dropTile = (track: Track): void => setTiles((list) => list.filter((t) => t.track !== track));
                lk.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, who: Participant) => {
                    if (track.kind === Track.Kind.Video) return addTile(track, who);
                    if (track.kind !== Track.Kind.Audio) return;
                    const el = track.attach();
                    el.muted = deafRef.current;
                    const vol = settingsRef.current.volumes[String(userId(who))];
                    if (vol !== undefined) (who as RemoteParticipant).setVolume(vol / 100);
                    audio.current?.appendChild(el);
                });
                lk.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
                    dropTile(track);
                    track.detach().forEach((el) => el.remove());
                });
                // Свій екран і камера — теж плиткою (як у Discord: бачиш, що показуєш).
                lk.on(RoomEvent.LocalTrackPublished, (pub: LocalTrackPublication) => pub.track && pub.kind === Track.Kind.Video && addTile(pub.track, lk.localParticipant));
                lk.on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
                    if (pub.track) dropTile(pub.track);
                    if (pub.source === Track.Source.ScreenShare) setSharing(false);
                    if (pub.source === Track.Source.Camera) setCamera(false);
                });
                lk.on(RoomEvent.ActiveSpeakersChanged, (who: Participant[]) => setSpeaking(who.map(userId)));
                lk.on(RoomEvent.ParticipantConnected, (who: RemoteParticipant) => {
                    void loadState(target);
                    syncPeople();
                    const sound = joinSoundOf(who.metadata);
                    if (sound && !soundsOff.current) playSound(sound, prefs.volumes[who.identity.replace(/^u/, '')] ?? 100);
                });
                lk.on(RoomEvent.ParticipantDisconnected, () => (void loadState(target), syncPeople()));
                lk.on(RoomEvent.Disconnected, () => {
                    if (cancelled) return;
                    draw.reset();
                    setStatus('idle');
                });
                wireDraw(draw, lk);
                await presetAudio(lk);
                await lk.connect(join.url, join.token);
                if (cancelled) return void lk.disconnect();
                room.current = lk;
                draw.start(lk.localParticipant.identity);
                draw.ask();
                syncPeople();
                // На сцені слухач не говорить, доки його не зроблять спікером. Рація — мікрофон лише за кнопкою.
                try {
                    await lk.localParticipant.setMicrophoneEnabled(true);
                    void applyNoise(lk.localParticipant.getTrackPublication(Track.Source.Microphone)?.track as LocalAudioTrack | undefined, prefs.noise, prefs.noise_level, prefs.deep_url);
                    if (prefs.ptt) await lk.localParticipant.setMicrophoneEnabled(false);
                    setMuted(prefs.ptt);
                } catch {
                    setMuted(true);
                }
                setStatus('live');
                void loadState(target);
            } catch (e) {
                if (!cancelled) {
                    setStatus('error');
                    setError((e as Error).message || 'Не вдалося підключитися до кімнати.');
                }
            }
        };
        void connect();
        const timer = window.setInterval(() => void loadState(target), 8000);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [target, loadState, draw]);

    useEffect(() => () => void room.current?.disconnect(), []);

    const toggleMute = useCallback(async () => {
        const lk = room.current;
        if (!lk) return;
        const next = !muted;
        try {
            await lk.localParticipant.setMicrophoneEnabled(!next);
            setMuted(next);
        } catch (e) {
            setError((e as Error).message);
        }
    }, [muted]);

    /** «Демонстрація екрана» (весь екран зі звуком системи — обробник у Main) і камера. */
    const toggleShare = async (): Promise<void> => {
        try {
            await room.current?.localParticipant.setScreenShareEnabled(!sharing, { audio: true, resolution: { width: 1920, height: 1080, frameRate: 30 } });
            setSharing(!sharing);
        } catch (e) {
            setError((e as Error).message || 'Не вдалося показати екран.');
        }
    };
    const toggleCamera = async (): Promise<void> => {
        try {
            await room.current?.localParticipant.setCameraEnabled(!camera);
            setCamera(!camera);
        } catch (e) {
            setError((e as Error).message || 'Камера недоступна.');
        }
    };

    const toggleDeafen = (): void => {
        const next = !deafened;
        deafRef.current = next;
        audio.current?.querySelectorAll('audio').forEach((el) => (el.muted = next));
        setDeafened(next);
        if (next && !muted) void toggleMute();
    };

    useEffect(() => window.gamecon.call.onToggleMute(() => void toggleMute()), [toggleMute]);

    /** Рація: мікрофон працює, поки затиснуто клавішу у вікні або Ctrl+Shift+T у грі. */
    const talk = useCallback((on: boolean) => {
        const lk = room.current;
        if (!lk) return;
        void lk.localParticipant.setMicrophoneEnabled(on).then(() => setMuted(!on), () => undefined);
    }, []);
    useEffect(() => {
        if (!ptt || status !== 'live') return;
        talk(false);
        const match = (e: KeyboardEvent): boolean => e.code === settings.ptt_key && !(e.target instanceof HTMLInputElement);
        const down = (e: KeyboardEvent): void => {
            if (match(e) && !e.repeat) (e.preventDefault(), talk(true));
        };
        const up = (e: KeyboardEvent): void => {
            if (match(e)) talk(false);
        };
        let release = 0;
        const off = window.gamecon.call.onPushToTalk(() => {
            if (!release) talk(true);
            window.clearTimeout(release);
            release = window.setTimeout(() => ((release = 0), talk(false)), 650);
        });
        window.addEventListener('keydown', down);
        window.addEventListener('keyup', up);
        return () => {
            off();
            window.clearTimeout(release);
            window.removeEventListener('keydown', down);
            window.removeEventListener('keyup', up);
        };
    }, [ptt, status, settings.ptt_key, talk]);

    const saveSettings = useCallback((patch: Partial<VoiceSettings>) => {
        setSettings((s) => {
            const next = { ...s, ...patch };
            if ('noise' in patch || 'noise_level' in patch) void applyNoise(room.current?.localParticipant.getTrackPublication(Track.Source.Microphone)?.track as LocalAudioTrack | undefined, next.noise, next.noise_level, next.deep_url);
            return next;
        });
        void api('PUT', '/api/v1/voice/settings', patch).catch(() => undefined);
    }, []);
    const volumeTimer = useRef(0);
    const setVolume = useCallback((identity: string, value: number) => {
        const p = room.current?.remoteParticipants.get(identity);
        p?.setVolume(value / 100);
        setSettings((s) => {
            const next = { ...s, volumes: { ...s.volumes, [identity.replace(/^u/, '')]: value } };
            window.clearTimeout(volumeTimer.current);
            volumeTimer.current = window.setTimeout(() => void api('PUT', '/api/v1/voice/settings', { volumes: next.volumes }).catch(() => undefined), 600);
            return next;
        });
    }, []);

    // Стан дзвінка — модулю й іншим вікнам.
    useEffect(() => {
        if (target && status === 'live') window.gamecon.call.publish({ room: target, muted, deafened, speaking, count: state?.participants.length ?? 1 });
    }, [target, status, muted, deafened, speaking, state]);

    // Модератор вимкнув мікрофон — вимикаємо й тут.
    const mine = state?.participants.find((p) => p.id === me?.id);
    useEffect(() => {
        if (mine?.muted && !muted) void toggleMute();
    }, [mine?.muted, muted, toggleMute]);

    const hand = async (): Promise<void> => {
        if (!target) return;
        await api('POST', `/api/v1/voice/rooms/${target.id}/hand`, { raised: !mine?.hand }).catch((e: Error) => setError(e.message));
        void loadState(target);
    };

    const people = state?.participants ?? [];
    return (
        <div className="flex h-full flex-col overflow-hidden rounded-[22px] pc-window">
            <header className="drag flex h-12 shrink-0 items-center gap-2 pr-1 pl-4">
                <span className={`h-2 w-2 rounded-full ${status === 'live' ? 'bg-emerald-400' : status === 'connecting' ? 'bg-amber-300 motion-safe:animate-pulse' : 'bg-ink/30'}`} />
                <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{target?.name ?? 'Голосова кімната'}</div>
                    <div className="truncate text-[11px] text-ink/65">{target ? `${target.owner.title}${state?.stage ? ' · сцена' : ''}` : 'Оберіть кімнату в модулі «Голосові кімнати»'}</div>
                </div>
                <IconButton label="Згорнути" onClick={() => void window.gamecon.window.minimize()}>
                    <Minus size={14} />
                </IconButton>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-3">
                {tiles.length > 0 && (
                    <div className={`grid gap-2 pt-1 ${focus || tiles.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                        {(focus ? tiles.filter((t) => t.key === focus) : tiles).map((t) => {
                            const who = people.find((p) => p.id === t.user);
                            return (
                                <VideoTile
                                    key={t.key}
                                    tile={t}
                                    draw={draw}
                                    tool={t.user === me?.id || !allowed.includes(t.identity) ? null : tool}
                                    name={t.user === me?.id ? 'Ви' : (who?.first_name ?? who?.name ?? '')}
                                    focused={focus === t.key}
                                    onFocus={() => setFocus(focus === t.key ? null : t.key)}
                                />
                            );
                        })}
                    </div>
                )}
                {status === 'connecting' && <Empty>Підключаємося…</Empty>}
                {status === 'error' && <Empty>{error}</Empty>}
                {status === 'live' && people.length === 0 && <Empty>У кімнаті поки тільки ви.</Empty>}
                <ul className="grid grid-cols-3 gap-2 py-2">
                    {people.map((p) => {
                        const talking = speaking.includes(p.id);
                        return (
                            <li key={p.id} className="flex flex-col items-center gap-1.5 rounded-xl bg-ink/[0.03] px-1 py-2.5">
                                <span className={`rounded-full p-0.5 transition ${talking ? 'shadow-[0_0_0_2px_#7ea2ff,0_0_16px_rgba(34,211,238,0.6)]' : ''}`}>
                                    <Avatar user={p} size={44} />
                                </span>
                                <span className="flex max-w-full items-center gap-1 truncate text-xs">
                                    {p.muted && <MicOff size={11} className="shrink-0 text-rose-300" />}
                                    {p.hand && <Hand size={11} className="shrink-0 text-amber-300" />}
                                    <span className="truncate">{p.first_name ?? p.name}</span>
                                </span>
                            </li>
                        );
                    })}
                </ul>
            </div>

            {checking && (
                <div className="mx-3 mb-2 rounded-xl bg-ink/[0.04] p-3 ring-1 ring-ink/10">
                    <SoundCheck onPick={(choice) => void switchAudio(room.current, choice).catch(() => setError('Не вдалося перемкнути пристрій.'))} />
                </div>
            )}
            {settings.muted_hint !== false && <TalkingMuted room={room} live={status === 'live'} muted={muted} pttKey={ptt ? settings.ptt_key : null} onUnmute={() => void toggleMute()} onNever={() => saveSettings({ muted_hint: false })} />}
            {error && status === 'live' && <p className="mx-3 mb-1 text-[11px] text-rose-300">{error}</p>}
            {live?.captions_on && <CaptionsBar captions={captions} />}
            {panel && target && status === 'live' && <VoiceLivePanel roomId={target.id} live={live} settings={settings} people={remotes} onSettings={saveSettings} onVolume={setVolume} refresh={poll} />}

            <footer className="flex shrink-0 items-center justify-center gap-2 border-t border-ink/5 px-3 py-3">
                <CallButton label={`${muted ? 'Увімкнути мікрофон' : 'Вимкнути мікрофон'}${muteKey ? ` (${muteKey})` : ''}`} danger={muted} onClick={() => void toggleMute()}>
                    {muted ? <MicOff size={18} /> : <Mic size={18} />}
                </CallButton>
                <CallButton label={deafened ? 'Увімкнути звук' : 'Вимкнути звук'} danger={deafened} onClick={toggleDeafen}>
                    {deafened ? <HeadphoneOff size={18} /> : <Headphones size={18} />}
                </CallButton>
                {!state?.stage && (
                    <>
                        <CallButton label={camera ? 'Вимкнути камеру' : 'Увімкнути камеру'} active={camera} onClick={() => void toggleCamera()}>
                            {camera ? <Video size={18} /> : <VideoOff size={18} />}
                        </CallButton>
                        <CameraPicker room={room.current} />
                        <CallButton label={sharing ? 'Зупинити демонстрацію' : 'Показати екран'} active={sharing} onClick={() => void toggleShare()}>
                            <MonitorUp size={18} />
                        </CallButton>
                        <DrawButtons
                            draw={draw}
                            me={sharing ? `u${me?.id}` : null}
                            sharers={tiles.filter((t) => t.screen && t.user !== me?.id).map((t) => t.identity)}
                            tool={tool}
                            onTool={setTool}
                            render={(b) => (
                                <CallButton key={b.label} label={b.label} active={b.active} onClick={b.onClick}>
                                    {b.icon}
                                </CallButton>
                            )}
                        />
                    </>
                )}
                {state?.stage && (
                    <CallButton label={mine?.hand ? 'Опустити руку' : 'Підняти руку'} active={!!mine?.hand} onClick={() => void hand()}>
                        <Hand size={18} />
                    </CallButton>
                )}
                <CallButton label="Кімната наживо: субтитри, звуки, гучність, рація" active={panel} onClick={() => setPanel((v) => !v)}>
                    <Sparkles size={18} />
                </CallButton>
                <CallButton label="Перевірити звук" active={checking} onClick={() => setChecking((v) => !v)}>
                    <Settings2 size={18} />
                </CallButton>
                <button type="button" onClick={() => void leave(true)} aria-label="Вийти" title="Вийти" className="grid h-11 w-14 place-items-center rounded-full bg-rose-500/85 hover:bg-rose-500">
                    <PhoneOff size={18} />
                </button>
            </footer>
            <div ref={audio} className="hidden" />
        </div>
    );
}

function CallButton({ label, onClick, children, danger, active }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean; active?: boolean }) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            onClick={onClick}
            className={`grid h-11 w-11 place-items-center rounded-full ring-1 transition ${danger ? 'bg-rose-500/20 text-rose-200 ring-rose-400/50' : active ? 'bg-amber-400/20 text-amber-200 ring-amber-300/50' : 'bg-ink/[0.06] text-ink/80 ring-ink/10 hover:bg-ink/10'}`}
        >
            {children}
        </button>
    );
}

/** Плитка відео: екран — без обрізання (contain), камера — заповнює; клік — на весь розмір вікна. */
function VideoTile({ tile, draw, tool, name, focused, onFocus }: { tile: Tile; draw: ScreenDraw; tool: DrawTool | null; name: string; focused: boolean; onFocus: () => void }) {
    const ref = useRef<HTMLVideoElement>(null);
    const box = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        tile.track.attach(el);
        return () => void tile.track.detach(el);
    }, [tile.track]);
    return (
        <button
            ref={box}
            type="button"
            onClick={onFocus}
            aria-label={focused ? 'Показати всіх' : `Розгорнути: ${name}`}
            className="group relative aspect-video overflow-hidden rounded-xl bg-black ring-1 ring-ink/10"
        >
            <video ref={ref} autoPlay playsInline muted className={`h-full w-full ${tile.screen ? 'object-contain' : 'object-cover'}`} />
            <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] text-ink/90">
                {tile.screen && <MonitorUp size={11} />}
                {name}
                {tile.screen && <span className="ml-1 rounded bg-rose-500 px-1 text-[11px] font-bold">LIVE</span>}
            </span>
            {tile.screen && <DrawLayer host={box} video={ref} draw={draw} sharer={tile.identity} tool={tool} />}
            <Maximize2 size={14} className="absolute top-1.5 right-1.5 text-ink/70 opacity-0 transition group-hover:opacity-100" />
        </button>
    );
}
