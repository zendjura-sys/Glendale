import { TalkingMuted } from '@/components/TalkingMuted';
import { loadVoiceSettings } from '@/components/VoiceLive';
import { SoundCheckModal, presetAudio, switchAudio, useSilenceHint } from '@/components/SoundCheck';
import { DrawButtons, useScreenDraw, wireDraw } from '@/components/ScreenDrawing';
import { attachDrawLayer } from '@/lib/screen-draw';
import { CameraPicker } from '@/components/CameraPicker';
import { Mic, MicOff, MonitorUp, Phone, PhoneOff, Settings2, Video, VideoOff } from 'lucide-react';
import { DisconnectReason, type Participant, Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/kit';
import { Avatar } from '@/components/ui';
import type { CallState } from '@/components/ConversationCall';
import { api, type User } from '@/lib/api';
import { leaveHere, setCallHere } from '@/lib/call-here';
import { isFinal } from '@/lib/live-link';

type Access = { url: string; token: string; call: { id: number }; link?: string; mic?: boolean | null };

const uid = (p: Participant): number => Number(p.identity.replace(/^u/, '')) || 0;

/**
 * Дзвінок 1:1 чи груповий у бесіді (LiveKit): голос, камера, демонстрація екрана, хто говорить.
 * mode «start» — почати (або приєднатися до вже живого), «join» — прийняти вхідний.
 */
export function DirectCall({
    conversationId,
    callId,
    title,
    peer,
    mode,
    video = false,
    move = false,
    plan,
    onEnd,
}: {
    conversationId: number;
    callId?: number;
    title: string;
    peer?: User | null;
    mode: 'start' | 'join';
    video?: boolean;
    /** Перехід із телефона чи браузера: чужий дзвінок не розпочинаємо, мікрофон — як був там. */
    move?: boolean;
    /** Вхід із картки запланованого дзвінка (id повідомлення): нікому не дзвонимо. */
    plan?: number;
    onEnd: () => void;
}) {
    const toast = useToast();
    const room = useRef<Room | null>(null);
    const media = useRef<HTMLDivElement>(null);
    const link = useRef<string | undefined>(undefined);
    const [status, setStatus] = useState<'connecting' | 'live'>('connecting');
    const [joinedCall, setJoinedCall] = useState<number | null>(callId ?? null);
    const [mic, setMic] = useState(true);
    const [cam, setCam] = useState(false);
    const [screen, setScreen] = useState(false);
    const [speaking, setSpeaking] = useState<number[]>([]);
    const [others, setOthers] = useState(0);
    const [videos, setVideos] = useState(0);
    const [started, setStarted] = useState<number | null>(null);
    const [, tick] = useState(0);
    const { draw, tool, setTool } = useScreenDraw(room);
    /** Чужі екрани, на яких можна малювати: ідентифікатор → полотно. */
    const layers = useRef(new Map<string, ReturnType<typeof attachDrawLayer>>());
    const [sharers, setSharers] = useState<string[]>([]);
    const [checking, setChecking] = useState(false);
    const [hint, setHint] = useState(false);
    useEffect(() => {
        void loadVoiceSettings().then((s) => setHint(s.muted_hint !== false), () => undefined);
    }, []);
    useSilenceHint(room, status === 'live', (text) => toast(text, 'error'));

    useEffect(() => {
        let alive = true;
        if (callId) setCallHere(callId);
        const r = new Room({ adaptiveStream: true, dynacast: true });
        room.current = r;
        const count = (): void => setOthers(r.remoteParticipants.size);
        r.on(RoomEvent.ParticipantConnected, () => {
            count();
            setStarted((s) => s ?? Date.now());
        });
        r.on(RoomEvent.ParticipantDisconnected, count);
        r.on(RoomEvent.ActiveSpeakersChanged, (ps: Participant[]) => setSpeaking(ps.map(uid)));
        wireDraw(draw, r);
        const screens = layers.current;
        r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, who) => {
            const el = track.attach();
            if (track.kind === Track.Kind.Video) {
                el.className = 'h-full w-full rounded-2xl bg-black object-contain';
                setVideos((v) => v + 1);
            } else el.className = 'hidden';
            if (track.source !== Track.Source.ScreenShare) return void media.current?.appendChild(el);
            const box = document.createElement('div');
            box.className = 'relative min-h-0 min-w-0';
            box.appendChild(el);
            media.current?.appendChild(box);
            const video = el as HTMLVideoElement;
            screens.get(who.identity)?.destroy();
            screens.set(who.identity, attachDrawLayer(box, draw, who.identity, () => [video.videoWidth, video.videoHeight]));
            setSharers([...screens.keys()]);
        });
        r.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, _pub, who) => {
            const screen = track.source === Track.Source.ScreenShare;
            track.detach().forEach((el) => (screen ? (el.parentElement ?? el) : el).remove());
            if (screen) {
                screens.get(who.identity)?.destroy();
                screens.delete(who.identity);
                setSharers([...screens.keys()]);
            }
            if (track.kind === Track.Kind.Video) setVideos((v) => Math.max(0, v - 1));
        });
        r.on(RoomEvent.LocalTrackUnpublished, (pub) => pub.source === Track.Source.ScreenShare && setScreen(false));
        r.on(RoomEvent.Disconnected, (reason) => {
            // Розмову перенесли на інший пристрій або завершили: слухавку тут не кладемо, лише закриваємо вікно.
            if (!alive || reason === DisconnectReason.CLIENT_INITIATED || !isFinal(reason)) return;
            if (reason === DisconnectReason.DUPLICATE_IDENTITY) toast('Розмова перейшла на інший пристрій.');
            onEnd();
        });
        void (async () => {
            try {
                const access =
                    mode === 'join' && callId
                        ? await api<Access>('POST', `/api/v1/calls/${callId}/join`, { move })
                        : await api<Access>('POST', `/api/v1/messages/${conversationId}/call`, plan ? { plan } : undefined);
                if (!alive) return;
                setJoinedCall(access.call.id);
                link.current = access.link;
                setCallHere(access.call.id);
                await presetAudio(r);
                await r.connect(access.url, access.token, { autoSubscribe: true });
                draw.start(r.localParticipant.identity);
                draw.ask();
                // На іншому пристрої мікрофон був вимкнений — тут теж не вмикаємо.
                if (access.mic === false) setMic(false);
                else await r.localParticipant.setMicrophoneEnabled(true).catch(() => setMic(false));
                if (video)
                    await r.localParticipant.setCameraEnabled(true).then(
                        () => setCam(true),
                        () => undefined,
                    );
                setStatus('live');
                count();
                if (r.remoteParticipants.size > 0) setStarted(Date.now());
            } catch (e) {
                if (alive) {
                    toast((e as Error).message, 'error');
                    onEnd();
                }
            }
        })();
        const t = window.setInterval(() => tick((x) => x + 1), 1000);
        return () => {
            alive = false;
            leaveHere();
            window.clearInterval(t);
            screens.forEach((layer) => layer.destroy());
            screens.clear();
            draw.reset();
            void r.disconnect();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => layers.current.forEach((layer) => layer.setTool(tool)), [tool, sharers]);

    const hangup = async (): Promise<void> => {
        await room.current?.disconnect();
        if (joinedCall) await api('POST', `/api/v1/calls/${joinedCall}/leave`, { link: link.current }).catch(() => undefined);
        onEnd();
    };
    const toggle = async (kind: 'mic' | 'cam' | 'screen'): Promise<void> => {
        const lp = room.current?.localParticipant;
        if (!lp) return;
        try {
            if (kind === 'mic') {
                await lp.setMicrophoneEnabled(!mic);
                setMic(!mic);
            } else if (kind === 'cam') {
                await lp.setCameraEnabled(!cam);
                setCam(!cam);
            } else {
                await lp.setScreenShareEnabled(!screen, { audio: true });
                setScreen(!screen);
            }
        } catch (e) {
            toast((e as Error).message, 'error');
        }
    };
    const secs = started ? Math.floor((Date.now() - started) / 1000) : 0;
    const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const btn = (on: boolean, danger = false): string =>
        `grid size-12 place-items-center rounded-full transition ${danger ? 'bg-rose-500 hover:bg-rose-400' : on ? 'bg-ink/15 hover:bg-ink/25' : 'bg-ink/5 text-ink/65 ring-1 ring-ink/15 hover:bg-ink/10'}`;
    return (
        <div className="absolute inset-0 z-30 flex flex-col bg-gc-pop backdrop-blur-xl">
            <div className="relative min-h-0 flex-1 p-4">
                <div ref={media} className={`grid h-full gap-3 ${videos > 1 ? 'grid-cols-2' : 'grid-cols-1'} ${videos ? '' : 'hidden'}`} />
                {!videos && (
                    <div className="grid h-full place-items-center text-center">
                        <div>
                            <div className={`mx-auto w-fit rounded-full p-1.5 transition ${peer && speaking.includes(peer.id) ? 'ring-4 ring-emerald-400/70' : 'ring-2 ring-ink/10'}`}>
                                <Avatar user={peer ?? { name: title }} size={112} />
                            </div>
                            <p className="mt-4 text-2xl font-bold">{title}</p>
                            <p className="mt-1 text-sm text-ink/70">{status === 'connecting' ? 'Підключаємося…' : others === 0 ? 'Дзвонимо…' : clock}</p>
                        </div>
                    </div>
                )}
            </div>
            {hint && <TalkingMuted room={room} live={status === 'live'} muted={!mic} pttKey={null} onUnmute={() => void toggle('mic')} onNever={() => {
                setHint(false);
                void api('PUT', '/api/v1/voice/settings', { muted_hint: false }).catch(() => undefined);
            }} />}
            <div className="flex items-center justify-center gap-3 pb-6">
                <button type="button" title={mic ? 'Вимкнути мікрофон' : 'Увімкнути мікрофон'} onClick={() => void toggle('mic')} className={btn(mic)}>
                    {mic ? <Mic size={20} /> : <MicOff size={20} />}
                </button>
                <button type="button" title={cam ? 'Вимкнути камеру' : 'Увімкнути камеру'} onClick={() => void toggle('cam')} className={btn(cam)}>
                    {cam ? <Video size={20} /> : <VideoOff size={20} />}
                </button>
                <CameraPicker room={room.current} />
                <button type="button" title="Показати екран" onClick={() => void toggle('screen')} className={btn(screen)}>
                    <MonitorUp size={20} />
                </button>
                <DrawButtons
                    draw={draw}
                    me={screen ? (room.current?.localParticipant.identity ?? null) : null}
                    sharers={sharers}
                    tool={tool}
                    onTool={setTool}
                    render={(b) => (
                        <button key={b.label} type="button" title={b.label} aria-label={b.label} aria-pressed={b.active} onClick={b.onClick} className={`${btn(b.active)} ${b.active ? 'ring-2 ring-emerald-400' : ''}`}>
                            {b.icon}
                        </button>
                    )}
                />
                <button type="button" title="Мікрофон і динамік" onClick={() => setChecking(true)} className={btn(true)}>
                    <Settings2 size={20} />
                </button>
                <button type="button" title="Завершити" onClick={() => void hangup()} className={btn(true, true)}>
                    <PhoneOff size={20} />
                </button>
            </div>
            {checking && <SoundCheckModal onClose={() => setChecking(false)} onPick={(choice) => void switchAudio(room.current, choice).catch(() => toast('Не вдалося перемкнути пристрій.', 'error'))} />}
        </div>
    );
}
