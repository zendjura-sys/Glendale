import type { LocalAudioTrack, Room, RoomOptions, Track } from 'livekit-client';
import type { NoiseLevel } from '@/lib/noise';
import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { createVoiceMeter, newAudioContext } from '@/lib/character';
import type { VoiceReading } from '@/lib/character';
import { tr } from '@/lib/i18n';
import { liveAudioChoice, watchSilence } from '@/lib/sound-check';
import { watchMutedMic } from '@/lib/talking-muted';
import type { AudioChoice } from '@/lib/sound-check';
import { openSoundCheck } from '@/lib/sound-check-open';
import { DRAW_TOPIC, ScreenDraw } from '@/lib/screen-draw';

/**
 * Голос GameCon: кімнати сімей і спільнот та дзвінки в бесідах. Одне з’єднання LiveKit на весь сайт,
 * поза React-деревом — розмова не обривається під час переходів між сторінками (як музичний плеєр).
 */

export type VoiceOwner = {
    type: 'family' | 'community' | 'clan' | 'server' | 'party';
    id: number;
};

export type CallState = {
    id: number;
    conversation_id: number;
    status: 'ringing' | 'active' | 'ended';
    started_by: number | null;
    caller: { id: number; name: string; avatar_url: string | null } | null;
    started_at: string;
    answered_at: string | null;
    joined: { id: number; name: string; avatar_url: string | null }[];
    invited: number[];
};

export type VoiceVideoTile = {
    id: string;
    identity: string;
    name: string;
    screen: boolean;
    local: boolean;
    /** HTMLVideoElement, уже прив’язаний до трека LiveKit. */
    el: HTMLVideoElement;
};

type VoiceState = {
    status: 'idle' | 'connecting' | 'connected';
    kind: 'room' | 'call' | 'show' | 'broadcast' | null;
    /** Голосова кімната / шоу / LiveCast. */
    roomId: number | null;
    /** Дзвінок і його бесіда (kind = call). */
    callId: number | null;
    conversationId: number | null;
    roomName: string;
    /** Назва сім’ї, спільноти чи бесіди й посилання на неї — для панелі розмови. */
    label: string;
    href: string;
    owner: VoiceOwner | null;
    identity: string | null;
    micOn: boolean;
    /** Модератор забрав мікрофон. */
    micBlocked: boolean;
    cameraOn: boolean;
    screenShareOn: boolean;
    deafened: boolean;
    speaking: string[];
    videos: VoiceVideoTile[];
    connectedAt: number | null;
    /** Ефір в економній якості: так обрала людина. */
    saver: boolean;
    /** weak — слабкий інтернет, чужі камери на паузі заради голосу (в ефірі — нижча якість); lost — повертаємось у розмову. */
    net: 'ok' | 'weak' | 'lost';
};

const initial: VoiceState = {
    status: 'idle',
    kind: null,
    roomId: null,
    callId: null,
    conversationId: null,
    roomName: '',
    label: '',
    href: '',
    owner: null,
    identity: null,
    micOn: false,
    micBlocked: false,
    cameraOn: false,
    screenShareOn: false,
    deafened: false,
    speaking: [],
    videos: [],
    connectedAt: null,
    saver: false,
    net: 'ok',
};

/** Налаштування голосу людини (сервер: /voice/settings). */
type VoiceSettings = {
    ptt: boolean;
    ptt_key: string;
    noise: boolean;
    noise_level: NoiseLevel;
    deep_url: string | null;
    sounds_off: boolean;
    smart_replies: boolean;
    /** «Вас не чути», коли говорять із вимкненим мікрофоном. */
    muted_hint: boolean;
    volumes: Record<string, number>;
};

let settings: VoiceSettings = {
    ptt: false,
    ptt_key: 'Space',
    noise: true,
    noise_level: 'standard',
    deep_url: null,
    sounds_off: false,
    smart_replies: true,
    muted_hint: true,
    volumes: {},
};
let settingsLoaded = false;
const settingsListeners = new Set<() => void>();

async function loadVoiceSettings(): Promise<VoiceSettings> {
    if (settingsLoaded) return settings;
    try {
        settings = await api<VoiceSettings>('GET', '/voice/settings');
        settingsLoaded = true;
        settingsListeners.forEach((l) => l());
    } catch {
        // Гість чи мережа — лишаються типові.
    }

    return settings;
}

export function useVoiceSettings(): VoiceSettings {
    useEffect(() => void loadVoiceSettings(), []);

    return useSyncExternalStore(
        (l) => {
            settingsListeners.add(l);

            return () => settingsListeners.delete(l);
        },
        () => settings,
        () => settings,
    );
}

/** Гучність людини в розмові 0–200 % (запам’ятовується для неї в усіх кімнатах). */
export function participantVolume(userId: number): number {
    return settings.volumes[String(userId)] ?? 100;
}

let volumeTimer: number | null = null;
const volumePatch: Record<string, number> = {};

export function setParticipantVolume(userId: number, volume: number) {
    settings = {
        ...settings,
        volumes: { ...settings.volumes, [String(userId)]: volume },
    };
    settingsListeners.forEach((l) => l());
    applyVolumes();
    volumePatch[String(userId)] = volume;
    if (volumeTimer) window.clearTimeout(volumeTimer);
    volumeTimer = window.setTimeout(() => {
        const volumes = { ...volumePatch };
        Object.keys(volumePatch).forEach((k) => delete volumePatch[k]);
        void api('PUT', '/voice/settings', { volumes }).catch(() => undefined);
    }, 800);
}

/** Не чути звуків інших людей: панелі й входу. */
export function setSoundsOff(off: boolean) {
    settings = { ...settings, sounds_off: off };
    settingsListeners.forEach((l) => l());
    void api('PUT', '/voice/settings', { sounds_off: off }).catch(
        () => undefined,
    );
}

/** Підказка «Вас не чути». */
export function setMutedHint(on: boolean) {
    settings = { ...settings, muted_hint: on };
    settingsListeners.forEach((l) => l());
    watchMuted();
    void api('PUT', '/voice/settings', { muted_hint: on }).catch(
        () => undefined,
    );
}

export function playJoinSound(url: string, volume = 100) {
    const sound = new Audio(url);
    sound.volume = Math.min(1, volume / 100) * 0.7;
    void sound.play().catch(() => undefined);
}

/** Хтось зайшов у кімнату: його звук лежить у підписаних сервером даних учасника. */
function announceJoin(identity: string, metadata: string | undefined) {
    if (settings.sounds_off || state.deafened || quietRoom || !metadata) return;
    try {
        const url = (JSON.parse(metadata) as { join_sound?: string })
            .join_sound;
        if (url)
            playJoinSound(url, participantVolume(Number(identity.slice(1))));
    } catch {
        // Чужі дані не розібрались — просто без звуку.
    }
}

function applyVolumes() {
    audio.forEach((el) => {
        const id = (el.dataset.identity ?? '').replace(/^u/, '');
        const vol = settings.volumes[id] ?? 100;
        el.volume = Math.max(0, Math.min(1, vol / 100));
    });
}

/** «Тиха кімната» — говорять лише рацією. */
let quietRoom = false;

function pttActive(): boolean {
    return settings.ptt || quietRoom;
}

let pttHeld = false;

function pttMatches(e: KeyboardEvent): boolean {
    const target = e.target as HTMLElement | null;
    if (
        target &&
        (target.isContentEditable ||
            ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    )
        return false;

    return e.code === (settings.ptt_key || 'Space');
}

function onPttDown(e: KeyboardEvent) {
    if (!pttMatches(e) || e.repeat) return;
    e.preventDefault();
    pushToTalk(true);
}

function onPttUp(e: KeyboardEvent) {
    if (!pttMatches(e)) return;
    e.preventDefault();
    pushToTalk(false);
}

let pttBound = false;

function syncPtt() {
    const want = room !== null && pttActive();
    if (want && !pttBound) {
        window.addEventListener('keydown', onPttDown);
        window.addEventListener('keyup', onPttUp);
        pttBound = true;
        if (state.micOn && !pttHeld) void setMic(false);
    } else if (!want && pttBound) {
        window.removeEventListener('keydown', onPttDown);
        window.removeEventListener('keyup', onPttUp);
        pttBound = false;
    }
}

/** Рація: мікрофон увімкнено, поки клавішу (чи кнопку) затиснуто. */
export function pushToTalk(down: boolean) {
    if (!room || state.micBlocked || pttHeld === down) return;
    pttHeld = down;
    void setMic(down);
}

let state = initial;
const listeners = new Set<() => void>();
let room: Room | null = null;
const audio = new Set<HTMLMediaElement>();
const videoEls = new Map<string, HTMLVideoElement>();
/** Гучність і тембр кожного, хто говорить (identity → вимірювач), — для персонажів у шоу. */
const meters = new Map<string, ReturnType<typeof createVoiceMeter>>();
let meterCtx: AudioContext | null = null;

function meterFor(identity: string, track: MediaStreamTrack) {
    try {
        meterCtx ??= newAudioContext();
        meters.get(identity)?.stop();
        meters.set(
            identity,
            createVoiceMeter(new MediaStream([track]), meterCtx),
        );
    } catch {
        // Без Web Audio персонажі просто не рухають ротом.
    }
}

function dropMeter(identity: string) {
    meters.get(identity)?.stop();
    meters.delete(identity);
}

/** Гучність і тембр людини в розмові (null — мовчить або не в розмові). */
export function voiceLevel(identity: string): VoiceReading | null {
    return meters.get(identity)?.read() ?? null;
}

function set(patch: Partial<VoiceState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
}

export function useVoice(): VoiceState {
    return useSyncExternalStore(
        (l) => {
            listeners.add(l);

            return () => listeners.delete(l);
        },
        () => state,
        () => initial,
    );
}

export function voiceState(): VoiceState {
    return state;
}

function publishVideos() {
    set({
        videos: [...videoEls.entries()].map(([id, el]) => {
            const meta = (
                el.dataset.meta ? JSON.parse(el.dataset.meta) : {}
            ) as {
                identity?: string;
                name?: string;
                screen?: boolean;
                local?: boolean;
            };

            return {
                id,
                identity: meta.identity ?? id,
                name: meta.name ?? id,
                screen: Boolean(meta.screen),
                local: Boolean(meta.local),
                el,
            };
        }),
    });
}

function attachVideo(
    id: string,
    track: { attach: (el?: HTMLMediaElement) => HTMLMediaElement },
    meta: { identity: string; name: string; screen: boolean; local: boolean },
) {
    const prev = videoEls.get(id);
    if (prev) {
        track.attach(prev);
        prev.dataset.meta = JSON.stringify(meta);
        publishVideos();

        return;
    }
    const el = track.attach() as HTMLVideoElement;
    el.playsInline = true;
    el.muted = meta.local;
    el.autoplay = true;
    el.className = 'h-full w-full object-cover';
    el.dataset.meta = JSON.stringify(meta);
    videoEls.set(id, el);
    publishVideos();
}

function detachVideo(
    id: string,
    track?: { detach: (el?: HTMLMediaElement) => HTMLMediaElement[] },
) {
    const el = videoEls.get(id);
    if (!el) return;
    if (track) track.detach(el);
    else el.remove();
    videoEls.delete(id);
    publishVideos();
}

function cleanup() {
    stopWatch?.();
    stopWatch = null;
    stopMutedWatch?.();
    stopMutedWatch = null;
    stopWeak();
    quietRoom = false;
    pttHeld = false;
    room = null;
    syncPtt();
    audio.forEach((el) => el.remove());
    audio.clear();
    videoEls.forEach((el) => el.remove());
    videoEls.clear();
    meters.forEach((m) => m.stop());
    meters.clear();
    room = null;
    screenDraw.reset();
    set({ ...initial, deafened: state.deafened });
}

type Access = {
    url: string;
    token: string;
    identity: string;
    call?: CallState;
    /** Мітка саме цього підключення до дзвінка. */
    link?: string;
    /** Перехід з іншого пристрою: чи був там увімкнений мікрофон (null — невідомо). */
    mic?: boolean | null;
};

let callLink: string | null = null;

/**
 * Якість звуку: Opus 96 кбіт/с, RED (надлишкові пакети — без «булькання» при втратах),
 * DTX (тиша не передається), шумо- й ехоподавлення, ізоляція голосу там, де браузер уміє.
 */
async function roomOptions(): Promise<RoomOptions> {
    const [{ AudioPresets }, devices] = await Promise.all([
        import('livekit-client'),
        liveAudioChoice(),
    ]);

    return {
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: {
            deviceId: devices.mic ?? undefined,
            echoCancellation: true,
            // Шумодав можна вимкнути в налаштуваннях голосу (напр., для музики).
            noiseSuppression:
                settings.noise && settings.noise_level === 'standard',
            autoGainControl: true,
            voiceIsolation:
                settings.noise && settings.noise_level === 'standard',
        },
        ...(devices.out && { audioOutput: { deviceId: devices.out } }),
        publishDefaults: {
            audioPreset: AudioPresets.musicHighQuality,
            dtx: true,
            red: true,
        },
    };
}

/** Зв’язок поганий довше за це — рятуємо голос; добрий довше за RECOVER — повертаємо відео. */
const WEAK_MS = 4_000;
const RECOVER_MS = 15_000;
let weakTimer: number | null = null;
/** Відео саме й забивало канал: після кожного повернення чекаємо вдвічі довше, щоб воно не блимало. */
let weakTimes = 0;

function stopWeak() {
    if (weakTimer) window.clearTimeout(weakTimer);
    weakTimer = null;
    weakTimes = 0;
}

/** Камери співрозмовників на паузу чи назад. Демонстрацію екрана не чіпаємо — заради неї й дивляться. */
function pauseCameras(paused: boolean) {
    // В ефірі відео — це і є те, на що прийшли: не вимикаємо, а просимо менший шар.
    if (state.kind === 'broadcast') return capQuality(paused || state.saver);
    room?.remoteParticipants.forEach((p) =>
        p.videoTrackPublications.forEach((pub) => {
            if (pub.source !== ('screen_share' as Track.Source))
                pub.setEnabled(!paused);
        }),
    );
}

/** Найвища якість, яку просимо: 0 — найменша, 2 — найкраща (VideoQuality LiveKit). Далі сервер зменшує сам. */
function capQuality(low: boolean) {
    room?.remoteParticipants.forEach((p) =>
        p.videoTrackPublications.forEach((pub) => {
            if (pub.isSubscribed) pub.setVideoQuality(low ? 0 : 2);
        }),
    );
}

const SAVER_KEY = 'gc.live.saver';

/** Глядач ефіру обирає: найкраща якість чи менше трафіку. */
export function setSaver(saver: boolean) {
    try {
        localStorage.setItem(SAVER_KEY, saver ? '1' : '0');
    } catch {
        // Приватний режим — пам’ятаємо лише до закриття.
    }
    set({ saver });
    capQuality(saver || state.net === 'weak');
}

function onQuality(poor: boolean) {
    if (weakTimer) window.clearTimeout(weakTimer);
    weakTimer = null;
    if (poor === (state.net === 'weak')) return;
    weakTimer = window.setTimeout(
        () => {
            weakTimer = null;
            if (!room) return;
            if (poor) weakTimes += 1;
            pauseCameras(poor);
            set({ net: poor ? 'weak' : 'ok' });
        },
        poor ? WEAK_MS : RECOVER_MS * 2 ** Math.min(weakTimes - 1, 3),
    );
}

/** Паузи між спробами повернутись у розмову, що обірвалась. */
const REJOIN_DELAYS = [1_000, 3_000, 7_000, 15_000];
/** Ефір триває довго: на глядача чекаємо кілька хвилин, а не пів хвилини. */
const BROADCAST_DELAYS = [...REJOIN_DELAYS, 30_000, 30_000, 60_000, 60_000];
let rejoinTicket = 0;

/** Мережа зникла надовше, ніж LiveKit чекає сам: заходимо знову. Мікрофон лишається таким, як був. */
async function rejoin(fetchAccess: () => Promise<Access>, before: VoiceState) {
    const ticket = ++rejoinTicket;
    const meta: Partial<VoiceState> = {
        kind: before.kind,
        roomId: before.roomId,
        callId: before.callId,
        conversationId: before.conversationId,
        roomName: before.roomName,
        label: before.label,
        href: before.href,
        owner: before.owner,
        saver: before.saver,
        net: 'lost',
    };
    const link = callLink;
    const access = before.callId
        ? () => api<Access>('POST', `/calls/${before.callId}/join`, { link })
        : fetchAccess;

    const delays =
        before.kind === 'broadcast' ? BROADCAST_DELAYS : REJOIN_DELAYS;
    for (const [index, delay] of delays.entries()) {
        set({ ...meta, status: 'connecting' });
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (ticket !== rejoinTicket) return;
        const done = await connect(
            access,
            meta,
            tr('Розмова обірвалась: немає зв’язку'),
            {
                mic: before.micOn,
                quiet: index < delays.length - 1,
            },
        );
        if (done || ticket !== rejoinTicket) return;
    }
}

/** Сервер LiveKit не відповів і з другої спроби (доступ сайт видав — справа в сервері голосу). */
class VoiceServerDown extends Error {}

async function connect(
    fetchAccess: () => Promise<Access>,
    meta: Partial<VoiceState>,
    failure: string,
    resume?: { mic: boolean; quiet: boolean },
): Promise<boolean> {
    if (!resume) {
        rejoinTicket += 1;
        if (room) await leaveVoice();
    }
    set({ ...meta, status: 'connecting' });

    try {
        await loadVoiceSettings();
        const [lk, access, options] = await Promise.all([
            import('livekit-client'),
            fetchAccess(),
            roomOptions(),
        ]);
        const { ConnectionQuality, DisconnectReason, Room, RoomEvent, Track } =
            lk;
        const next = new Room(options);
        room = next;
        if (access.call) set({ callId: access.call.id });
        const left = new Map<string, number>();
        next.on(RoomEvent.ParticipantDisconnected, (p) =>
            left.set(p.identity, Date.now()),
        );

        next.on(RoomEvent.ParticipantConnected, (p) => {
            // Щойно був тут: змінив пристрій або повернувся після обриву — звук входу не потрібен.
            if (Date.now() - (left.get(p.identity) ?? 0) > 10_000)
                announceJoin(p.identity, p.metadata);
        });
        next.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
            if (track.kind === Track.Kind.Audio) {
                meterFor(participant.identity, track.mediaStreamTrack);
                const el = track.attach();
                el.muted = state.deafened;
                el.dataset.identity = participant.identity;
                el.volume = Math.max(
                    0,
                    Math.min(
                        1,
                        (settings.volumes[
                            participant.identity.replace(/^u/, '')
                        ] ?? 100) / 100,
                    ),
                );
                el.style.display = 'none';
                document.body.appendChild(el);
                audio.add(el);

                return;
            }
            if (track.kind !== Track.Kind.Video) return;
            if (
                state.kind === 'broadcast' &&
                (state.saver || state.net === 'weak')
            )
                pub.setVideoQuality(0);
            if (pub.source === Track.Source.ScreenShare && canDraw())
                screenDraw.ask();
            attachVideo(pub.trackSid, track, {
                identity: participant.identity,
                name: participant.name || participant.identity,
                screen: pub.source === Track.Source.ScreenShare,
                local: false,
            });
        });
        next.on(RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
            if (track.kind === Track.Kind.Audio) {
                dropMeter(participant.identity);
                track.detach().forEach((el) => {
                    audio.delete(el);
                    el.remove();
                });

                return;
            }
            if (track.kind === Track.Kind.Video)
                detachVideo(pub.trackSid, track);
            if (pub.source === Track.Source.ScreenShare)
                screenDraw.closed(participant.identity);
        });
        next.on(RoomEvent.DataReceived, (bytes, participant, _kind, topic) => {
            if (topic === DRAW_TOPIC && participant && canDraw())
                screenDraw.receive(participant.identity, bytes);
        });
        next.on(RoomEvent.LocalTrackPublished, (pub, participant) => {
            const track = pub.track;
            if (!track || track.kind !== Track.Kind.Video) return;
            attachVideo(pub.trackSid, track, {
                identity: participant.identity,
                name: participant.name || tr('Ви'),
                screen: pub.source === Track.Source.ScreenShare,
                local: true,
            });
        });
        next.on(RoomEvent.LocalTrackUnpublished, (pub) => {
            if (pub.track?.kind === Track.Kind.Video)
                detachVideo(pub.trackSid, pub.track);
            // Показ зупинили кнопкою самого браузера — кнопка тут теж гасне.
            if (pub.source === Track.Source.ScreenShare) {
                set({ screenShareOn: false });
                screenDraw.allow(false);
            }
        });
        next.on(RoomEvent.ActiveSpeakersChanged, (speakers) =>
            set({ speaking: speakers.map((p) => p.identity) }),
        );
        next.on(RoomEvent.ParticipantPermissionsChanged, (_prev, p) => {
            if (p !== next.localParticipant) return;
            const blocked = p.permissions?.canPublish === false;
            const wasBlocked = state.micBlocked;
            set({ micBlocked: blocked, micOn: blocked ? false : state.micOn });
            if (state.kind === 'show') {
                // Шоу: ведучий дав слово — мікрофон вмикається сам; час вийшов — вимикається.
                if (blocked && !wasBlocked) {
                    dropMeter(p.identity);
                    toast(tr('Мікрофон вимкнено — ви знову слухаєте'));
                }
                if (!blocked && wasBlocked) {
                    toast.success(tr('Вам дали слово — говоріть'));
                    void setMic(true);
                }

                return;
            }
            if (blocked) toast(tr('Модератор вимкнув вам мікрофон'));
        });
        next.on(RoomEvent.ConnectionQualityChanged, (quality, p) => {
            if (p === next.localParticipant && state.net !== 'lost')
                onQuality(
                    quality === ConnectionQuality.Poor ||
                        quality === ConnectionQuality.Lost,
                );
        });
        next.on(RoomEvent.TrackPublished, (pub) => {
            if (
                state.net === 'weak' &&
                state.kind !== 'broadcast' &&
                pub.source === Track.Source.Camera &&
                room === next
            )
                pub.setEnabled(false);
        });
        next.on(RoomEvent.Reconnecting, () => {
            if (room === next) set({ net: 'lost' });
        });
        next.on(RoomEvent.Reconnected, () => {
            if (room !== next) return;
            stopWeak();
            pauseCameras(false);
            set({ net: 'ok' });
        });
        next.on(RoomEvent.Disconnected, (reason) => {
            if (room !== next) return;
            const before = state;
            // Перша спроба під'єднатися не вдалася: прибирає й пробує ще раз сам connect нижче.
            if (before.status === 'connecting') return;
            cleanup();
            if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
                toast(tr('Вас виключили з голосової кімнати'));

                return;
            }
            if (reason === DisconnectReason.DUPLICATE_IDENTITY)
                toast(tr('Розмова перейшла на інший пристрій'));
            // Розмову завершено чи відкрито на іншому пристрої — не повертаємось.
            if (
                before.status !== 'connected' ||
                reason === DisconnectReason.CLIENT_INITIATED ||
                reason === DisconnectReason.DUPLICATE_IDENTITY ||
                reason === DisconnectReason.ROOM_DELETED
            )
                return;
            void rejoin(fetchAccess, before);
        });

        // Мобільна мережа чи перезапуск сервера голосу: одна повторна спроба, перш ніж здатися.
        try {
            await next.connect(access.url, access.token);
        } catch (first) {
            if (room !== next) throw first;
            await new Promise((resolve) => setTimeout(resolve, 1500));
            if (room !== next) throw first;
            try {
                await next.connect(access.url, access.token);
            } catch (second) {
                console.error('voice: connect failed', access.url, second);
                throw new VoiceServerDown();
            }
        }
        if (room !== next) {
            await next.disconnect();

            return false;
        }

        callLink = access.link ?? null;
        screenDraw.start(next.localParticipant.identity);
        // Чужий екран міг з’явитися ще до цього рядка — питаємо про дозвіл малювати.
        if (state.videos.some((v) => v.screen && !v.local) && canDraw())
            screenDraw.ask();
        const blocked = next.localParticipant.permissions?.canPublish === false;
        set({
            status: 'connected',
            identity: access.identity,
            micBlocked: blocked,
            connectedAt: Date.now(),
            net: 'ok',
        });
        syncPtt();
        // Повернулись після обриву з вимкненим мікрофоном — він і лишається вимкненим.
        if (!blocked && !pttActive() && (resume?.mic ?? access.mic ?? true))
            await setMic(true);

        return true;
    } catch (e) {
        await room?.disconnect().catch(() => undefined);
        cleanup();
        if (resume && e instanceof ApiError && e.status > 0 && e.status < 500) {
            // Поки нас не було, розмова скінчилась — далі пробувати нема куди.
            rejoinTicket += 1;
            toast(e.status === 409 ? e.message : tr('Розмову вже завершено'));

            return false;
        }
        if (resume?.quiet) return false;
        toast.error(
            e instanceof ApiError
                ? e.message
                : e instanceof VoiceServerDown
                  ? `${failure}: ${tr('сервер голосу не відповідає. Спробуйте за хвилину')}`
                  : failure,
        );

        return false;
    }
}

export async function joinVoice(
    target: { id: number; name: string },
    owner: VoiceOwner,
    label: string,
    href: string,
) {
    if (
        state.kind === 'room' &&
        state.roomId === target.id &&
        state.status !== 'idle'
    )
        return;

    await connect(
        () => api<Access>('POST', `/voice/rooms/${target.id}/join`),
        {
            kind: 'room',
            roomId: target.id,
            roomName: target.name,
            label,
            href,
            owner,
        },
        tr('Не вдалося підключитися до голосової кімнати'),
    );
}

/** Гість без акаунта (T118): доступ видає сторінка-запрошення після перевірки «людина». */
export function joinGuestVoice(
    token: string,
    name: string,
    roomName: string,
    quiet: boolean,
    human: () => Promise<string>,
): Promise<boolean> {
    return connect(
        async () => {
            const access = await api<Access>('POST', `/voice-guest/${token}`, {
                name,
                // Немає зв’язку з перевіркою — сервер сам пояснить, що робити.
                human: await human().catch(() => ''),
            });
            quietRoom = quiet;

            return access;
        },
        { kind: 'room', roomId: null, roomName, label: '', href: '' },
        tr('Не вдалося підключитися до голосової кімнати'),
    );
}

/** Хто зараз у розмові: лише імена (для гостя, якому список кімнат недоступний). */
export function voicePeople(): { id: string; name: string }[] {
    if (!room) return [];

    return [room.localParticipant, ...room.remoteParticipants.values()].map(
        (p) => ({ id: p.identity, name: p.name || p.identity }),
    );
}

/** Голос під час спільного перегляду фільму. */
export async function joinWatchVoice(code: string, title: string) {
    await connect(
        () => api<Access>('POST', `/watch/${code}/voice`),
        {
            kind: 'room',
            roomId: null,
            roomName: title,
            label: tr('Спільний перегляд'),
            href: `/watch/${code}`,
        },
        tr('Не вдалося підключити голос'),
    );
}

/** Подзвонити в бесіду або приєднатися до дзвінка, що вже триває. */
/** [plan] — вхід із картки запланованого дзвінка (id повідомлення): нікому не дзвонимо. */
export async function startCall(
    conversation: { id: number; title: string },
    plan?: number,
) {
    if (
        state.kind === 'call' &&
        state.conversationId === conversation.id &&
        state.status !== 'idle'
    )
        return;

    await connect(
        () =>
            api<Access>(
                'POST',
                `/messages/${conversation.id}/call`,
                plan ? { plan } : undefined,
            ),
        {
            kind: 'call',
            conversationId: conversation.id,
            roomName: conversation.title,
            label: tr('Дзвінок'),
            href: `/messages/${conversation.id}`,
        },
        tr('Не вдалося зателефонувати'),
    );
}

/** Відповісти на вхідний дзвінок. */
export async function answerCall(call: CallState, title: string) {
    await connect(
        () => api<Access>('POST', `/calls/${call.id}/join`),
        {
            kind: 'call',
            callId: call.id,
            conversationId: call.conversation_id,
            roomName: title,
            label: tr('Дзвінок'),
            href: `/messages/${call.conversation_id}`,
        },
        tr('Не вдалося відповісти на дзвінок'),
    );
}

/** Забрати свою розмову з іншого пристрою: там вона закриється сама, щойно тут з’явиться зв’язок. */
export async function moveCallHere(call: {
    id: number;
    conversation_id: number;
    title: string;
}) {
    await connect(
        () => api<Access>('POST', `/calls/${call.id}/join`, { move: true }),
        {
            kind: 'call',
            callId: call.id,
            conversationId: call.conversation_id,
            roomName: call.title,
            label: tr('Дзвінок'),
            href: `/messages/${call.conversation_id}`,
        },
        tr('Не вдалося перенести дзвінок — він триває на іншому пристрої'),
    );
}

export function declineCall(call: CallState) {
    void api('POST', `/calls/${call.id}/decline`).catch(() => undefined);
}

/** Шоу наживо: ведучі й гість говорять, решта слухає. */
export async function joinShow(show: { id: number; title: string }) {
    if (
        state.kind === 'show' &&
        state.roomId === show.id &&
        state.status !== 'idle'
    )
        return;

    await connect(
        () => api<Access>('POST', `/shows/${show.id}/join`),
        {
            kind: 'show',
            roomId: show.id,
            roomName: show.title,
            label: tr('Шоу'),
            href: `/shows/${show.id}`,
            owner: null,
        },
        tr('Не вдалося підключитися до шоу'),
    );
}

/** LiveCast: нативний відеострім (ведучий публікує, глядачі дивляться). */
function readSaver() {
    try {
        return localStorage.getItem(SAVER_KEY) === '1';
    } catch {
        return false;
    }
}

export async function joinBroadcast(stream: { id: number; title: string }) {
    if (
        state.kind === 'broadcast' &&
        state.roomId === stream.id &&
        state.status !== 'idle'
    )
        return;

    await connect(
        () => api<Access>('POST', `/livecast/${stream.id}/join`),
        {
            kind: 'broadcast',
            roomId: stream.id,
            roomName: stream.title,
            label: 'LiveCast',
            href: `/livecast/${stream.id}`,
            owner: null,
            saver: readSaver(),
        },
        tr('Не вдалося підключитися до LiveCast'),
    );
}

export async function leaveVoice() {
    rejoinTicket += 1;
    const current = room;
    const callId = state.kind === 'call' ? state.callId : null;
    const showId = state.kind === 'show' ? state.roomId : null;
    const broadcastId = state.kind === 'broadcast' ? state.roomId : null;
    room = null;
    await current?.disconnect().catch(() => undefined);
    cleanup();
    // Сервер дізнається й з вебхука, але так співрозмовник побачить кінець дзвінка одразу.
    if (callId)
        void api('POST', `/calls/${callId}/leave`, {
            link: callLink,
        }).catch(() => undefined);
    if (showId)
        void api('POST', `/shows/${showId}/leave`).catch(() => undefined);
    if (broadcastId)
        void api('POST', `/livecast/${broadcastId}/leave`).catch(
            () => undefined,
        );
}

/** Камера й демонстрація екрана: дзвінки, LiveCast і голосові кімнати (№235). */
function canPublishVideo(): boolean {
    return (
        state.kind === 'call' ||
        state.kind === 'broadcast' ||
        state.kind === 'room'
    );
}

/** Малюємо в дзвінку й кімнаті; в ефірі глядачів забагато. */
function canDraw(): boolean {
    return state.kind === 'call' || state.kind === 'room';
}

/** Олівець і стрілка поверх показу екрана: дозволяє той, хто показує. */
export const screenDraw = new ScreenDraw((bytes) => {
    void room?.localParticipant
        .publishData(bytes, { reliable: true, topic: DRAW_TOPIC })
        .catch(() => undefined);
});

function canShareScreen(): boolean {
    return canPublishVideo();
}

/** Сильний шумодав (RNNoise / DeepFilterNet) на свій мікрофон; змінюється одразу, без перепідключення. */
async function applyNoiseNow(): Promise<NoiseLevel> {
    const track = room?.localParticipant.getTrackPublication(
        'microphone' as Track.Source,
    )?.track as LocalAudioTrack | undefined;
    const { applyNoise } = await import('@/lib/noise');

    return applyNoise(
        track,
        settings.noise,
        settings.noise_level,
        settings.deep_url,
    );
}

let stopMutedWatch: (() => void) | null = null;

/** Говорить із вимкненим мікрофоном: підказка з кнопкою. Слухачам і тим, кому мікрофон вимкнув модератор, — ні. */
function watchMuted() {
    stopMutedWatch?.();
    stopMutedWatch = null;
    if (!room || state.micOn || state.micBlocked || !settings.muted_hint)
        return;
    stopMutedWatch = watchMutedMic(
        () =>
            state.micBlocked
                ? null
                : room?.localParticipant.getTrackPublication(
                      'microphone' as Track.Source,
                  )?.track,
        () => {
            const radio = pttActive();
            toast(
                radio
                    ? tr('Вас не чути. Затисніть клавішу рації й говоріть')
                    : tr('Вас не чути: мікрофон вимкнено'),
                {
                    id: 'muted-hint',
                    duration: 10_000,
                    action: radio
                        ? undefined
                        : {
                              label: tr('Увімкнути'),
                              onClick: () => void setMic(true),
                          },
                    cancel: {
                        label: tr('Більше не показувати'),
                        onClick: () => setMutedHint(false),
                    },
                },
            );
        },
    );
}

let stopWatch: (() => void) | null = null;

/** Мікрофон увімкнено, а звуку нема: людина не знає, що її не чутно. Раз на розмову й на кожен новий мікрофон. */
function watchMic() {
    stopWatch?.();
    stopWatch = watchSilence(
        () =>
            room?.localParticipant.getTrackPublication(
                'microphone' as Track.Source,
            )?.track,
        () =>
            toast(tr('Вас не чутно: мікрофон увімкнено, а звуку немає'), {
                duration: 12_000,
                action: { label: tr('Перевірити'), onClick: openSoundCheck },
            }),
    );
}

/** Вибрали інший мікрофон чи динамік під час розмови — міняємо одразу, без перепідключення. */
export async function applyAudioChoice({ mic, out }: AudioChoice) {
    if (!room) return;
    try {
        await room.switchActiveDevice('audioinput', mic ?? 'default', false);
        if (out || room.getActiveDevice('audiooutput'))
            await room.switchActiveDevice('audiooutput', out ?? 'default');
        if (stopWatch) watchMic();
    } catch {
        toast.error(tr('Не вдалося перемкнути пристрій'));
    }
}

async function setMic(on: boolean) {
    if (!room) return;
    try {
        const pub = await room.localParticipant.setMicrophoneEnabled(on);
        set({ micOn: on });
        if (on && !stopWatch) watchMic();
        watchMuted();
        if (on) toast.dismiss('muted-hint');
        if (on && pub?.track && !pub.track.getProcessor()) void applyNoiseNow();
        const identity = room.localParticipant.identity;
        const track = pub?.track?.mediaStreamTrack;
        if (on && track) meterFor(identity, track);
        else dropMeter(identity);
    } catch {
        set({ micOn: false });
        toast.error(
            tr('Немає доступу до мікрофона — дозвольте його в браузері'),
        );
    }
}

export function toggleMic() {
    if (state.micBlocked) {
        toast(tr('Модератор вимкнув вам мікрофон'));

        return;
    }
    if (pttActive() && !state.micOn) {
        toast(
            quietRoom
                ? tr('Тиха кімната: говоріть рацією — затисніть клавішу')
                : tr('Увімкнено рацію: затисніть клавішу, щоб говорити'),
        );

        return;
    }
    void setMic(!state.micOn);
}

export function toggleDeafen() {
    const deafened = !state.deafened;
    audio.forEach((el) => (el.muted = deafened));
    set({ deafened });
}

async function setCamera(on: boolean) {
    if (!room || !canPublishVideo()) return;
    try {
        await room.localParticipant.setCameraEnabled(on);
        set({ cameraOn: on });
    } catch {
        set({ cameraOn: false });
        toast.error(tr('Немає доступу до камери — дозвольте її в браузері'));
    }
}

export function toggleCamera() {
    if (state.micBlocked) {
        toast(tr('Модератор вимкнув вам мікрофон'));

        return;
    }
    if (!canPublishVideo()) {
        toast(tr('Відео доступне в дзвінках, кімнатах і LiveCast'));

        return;
    }
    void setCamera(!state.cameraOn);
}

async function setScreenShare(on: boolean) {
    if (!room || !canShareScreen()) return;
    try {
        await room.localParticipant.setScreenShareEnabled(on, {
            audio: true,
        });
        set({ screenShareOn: on });
    } catch {
        set({ screenShareOn: false });
        if (on) toast.error(tr('Не вдалося поділитися екраном'));
    }
}

export function toggleScreenShare() {
    if (state.micBlocked) {
        toast(tr('Немає права публікувати відео'));

        return;
    }
    if (!canShareScreen()) {
        toast(
            tr('Демонстрація екрана доступна в дзвінках, кімнатах і LiveCast'),
        );

        return;
    }
    void setScreenShare(!state.screenShareOn);
}
