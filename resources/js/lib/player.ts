import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { SpotifyTrack, TrackCard } from '@/types';
import {
    joinAudioGraph,
    restoreEq,
    resumeAudioGraph,
    setNormalize,
} from '@/lib/audio-graph';
import { pickNext } from '@/lib/play-order';
import { tr } from '@/lib/i18n';
import { toastUndo } from '@/lib/undo';

/**
 * Глобальний плеєр GameCon. Живе поза React-деревом, тому музика не зупиняється
 * під час переходів між сторінками Inertia.
 *
 * Рушії: власні треки — HTMLAudioElement; Spotify — Web Playback SDK (Premium)
 * або офіційний iFrame-плеєр Spotify для всіх інших.
 */

export type Engine = 'audio' | 'live' | 'sdk' | 'embed';
export type RepeatMode = 'off' | 'all' | 'one';

export type ResumePoint = {
    queue: TrackCard[];
    index: number;
    position: number;
    station: string | null;
    from: PlayFrom | null;
};

export type PlayerState = {
    queue: TrackCard[];
    index: number;
    current: TrackCard | null;
    playing: boolean;
    loading: boolean;
    position: number;
    duration: number;
    volume: number;
    muted: boolean;
    shuffle: boolean;
    repeat: RepeatMode;
    engine: Engine | null;
    /** ∞ — коли черга скінчилась, грати схожі треки (як автовідтворення в Apple Music). */
    autoplay: boolean;
    /** Нескінченна станція, з якої підвантажуються наступні треки (me, genre:…, artist:…, track:…). */
    station: string | null;
    /** Щойно зіграні треки (історія в «Далі в черзі»). */
    played: TrackCard[];
    /** «Грає з…» — звідки черга: альбом, плейлист, станція (підпис і посилання над чергою). */
    from: PlayFrom | null;
    /** Плавні переходи між треками, секунди (0 — вимкнено). */
    crossfade: number;
    /** «Вирівнювання гучності» (як Sound Check). */
    normalize: boolean;
    /** Таймер сну: час зупинки (мс) або «наприкінці треку». */
    sleep: number | 'track' | null;
    /** Показувати переклад під рядками тексту пісні (можна вимкнути). */
    lyricsTranslate: boolean;
    /** Де людина зупинилася минулого разу: пропонує «Музика», плеєр унизу сам не з’являється. */
    resume: ResumePoint | null;
};

export type PlayFrom = { label: string; href?: string | null };

type SpotifyAuth = { connected: boolean; premium: boolean };

const STORAGE_KEY = 'gc.player';
const saved = (() => {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
            volume?: number;
            shuffle?: boolean;
            repeat?: RepeatMode;
            autoplay?: boolean;
            crossfade?: number;
            normalize?: boolean;
            lyricsTranslate?: boolean;
        };
    } catch {
        return {};
    }
})();

let state: PlayerState = {
    queue: [],
    index: -1,
    current: null,
    playing: false,
    loading: false,
    position: 0,
    duration: 0,
    volume: saved.volume ?? 0.8,
    muted: false,
    shuffle: saved.shuffle ?? false,
    repeat: saved.repeat ?? 'off',
    engine: null,
    autoplay: saved.autoplay ?? true,
    station: null,
    played: [],
    from: null,
    crossfade: saved.crossfade ?? 0,
    normalize: saved.normalize ?? false,
    sleep: null,
    lyricsTranslate: saved.lyricsTranslate ?? false,
    resume: null,
};

const listeners = new Set<() => void>();
let spotifyAuth: SpotifyAuth = { connected: false, premium: false };
let reportTimer: ReturnType<typeof setTimeout> | undefined;
let ticker: ReturnType<typeof setInterval> | undefined;
/** Звідки прийшли до поточного треку (ключі, а не місця: чергу можуть переставити). */
let trail: string[] = [];
/** Що вже звучало в цьому колі перемішування: кожен трек грає один раз, поки не зіграють усі. */
const heard = new Set<string>();
/** Наступний трек перемішування обрано заздалегідь, щоб його можна було підвантажити. */
let planned: string | null = null;
let endedFor: string | null = null;

function set(patch: Partial<PlayerState>) {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());

    if (
        'volume' in patch ||
        'shuffle' in patch ||
        'repeat' in patch ||
        'autoplay' in patch ||
        'crossfade' in patch ||
        'normalize' in patch ||
        'lyricsTranslate' in patch
    ) {
        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                    volume: state.volume,
                    shuffle: state.shuffle,
                    repeat: state.repeat,
                    autoplay: state.autoplay,
                    crossfade: state.crossfade,
                    normalize: state.normalize,
                    lyricsTranslate: state.lyricsTranslate,
                }),
            );
        } catch {
            // Без сховища налаштування живуть до перезавантаження.
        }
    }
}

function subscribe(listener: () => void) {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

function resetOrder() {
    trail = [];
    planned = null;
    heard.clear();
}

function leaveTrail() {
    if (state.current) trail = [...trail, state.current.key].slice(-200);
}

/** Місце наступного треку; auto — попередній сам дограв (тоді кінець черги справді кінець). */
function upcoming(auto: boolean): number | null {
    const pick = pickNext({
        keys: state.queue.map((t) => t.key),
        index: state.index,
        shuffle: state.shuffle,
        repeatAll: state.repeat === 'all',
        auto,
        heard,
        planned,
    });
    planned = pick !== null && state.shuffle ? state.queue[pick].key : null;

    return pick;
}

export function usePlayer(): PlayerState {
    return useSyncExternalStore(subscribe, () => state);
}

export function getPlayerState(): PlayerState {
    return state;
}

/** Підписка поза React: GameCon Connect звітує іншим пристроям, що змінилось. */
export function subscribePlayer(listener: () => void): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

/** Множник гучності для плавного переходу (1 — без затухання). */
let fadeLevel = 1;
let fadeTimer: ReturnType<typeof setInterval> | undefined;
let fadeInNext = false;
let fadingIn = false;

const effectiveVolume = () => (state.muted ? 0 : state.volume);

/* ------------------------------------------------------------------ */
/* Рушій HTMLAudioElement                                              */
/* ------------------------------------------------------------------ */

let audio: HTMLAudioElement | null = null;

let live: HTMLAudioElement | undefined;

/** Живе радіо — окремий елемент: чужий потік без CORS не можна вести через Web Audio («Караоке»). */
function liveEl(): HTMLAudioElement {
    if (live) return live;

    live = new Audio();
    live.preload = 'none';
    live.addEventListener('playing', () => {
        if (state.engine === 'live') set({ playing: true, loading: false });
    });
    live.addEventListener('pause', () => {
        if (state.engine === 'live') set({ playing: false });
    });
    live.addEventListener('waiting', () => {
        if (state.engine === 'live') set({ loading: true });
    });
    live.addEventListener('error', () => {
        if (state.engine !== 'live' || !live!.src) return;
        set({ playing: false, loading: false });
        toast.error(tr('Станція зараз не відповідає. Спробуйте пізніше.'));
    });

    return live;
}

/** Спільний HTMLAudioElement для власних треків (і графа «Караоке»). */
export function audioElement(): HTMLAudioElement {
    return audioEl();
}

/** Елемент, що зараз звучить (ефірне радіо грає в окремому), і всі елементи — для вибору виходу звуку. */
export function playingElement(): HTMLAudioElement {
    return state.engine === 'live' ? liveEl() : audioEl();
}

export function mediaElements(): HTMLAudioElement[] {
    return [audioEl(), ...(spare ? [spare] : []), liveEl()];
}

/** За скільки секунд до кінця готуємо наступний трек. */
const PRELOAD_AT = 25;

/** Другий елемент: тут наступний трек уже завантажений і починається без паузи. */
let spare: HTMLAudioElement | null = null;
let spareKey: string | null = null;
/** Попередній трек, що затихає поверх нового (плавний перехід). */
let tailTimer: ReturnType<typeof setInterval> | undefined;

function audioEl(): HTMLAudioElement {
    return (audio ??= deck());
}

function deck(): HTMLAudioElement {
    const el = new Audio();
    el.preload = 'auto';
    const active = () => state.engine === 'audio' && el === audio;
    el.addEventListener('timeupdate', () => {
        if (!active()) return;
        set({ position: el.currentTime });
        const left = el.duration - el.currentTime;
        if (!Number.isFinite(left)) return;
        if (left <= PRELOAD_AT) prepareNext();
        const fades =
            state.crossfade > 0 &&
            state.repeat !== 'one' &&
            state.sleep !== 'track' &&
            el.duration > state.crossfade * 3 &&
            left <= state.crossfade;
        if (fades && spareReady()) {
            // Наступний уже завантажений: він наростає, поки цей затихає, — без тиші між ними.
            onEnded();
        } else if (fades) {
            // Ще вантажиться — хоча б затихаємо, а новий з’явиться з тиші.
            clearInterval(fadeTimer);
            fadingIn = false;
            fadeLevel = Math.max(left / state.crossfade, 0);
            el.volume = effectiveVolume() * fadeLevel;
        } else if (fadeLevel < 1 && !fadingIn) {
            // Перемотали назад під час затухання — гучність повертається.
            fadeLevel = 1;
            el.volume = effectiveVolume();
        }
    });
    el.addEventListener('loadedmetadata', () => {
        if (active() && Number.isFinite(el.duration))
            set({ duration: el.duration });
    });
    el.addEventListener('playing', () => {
        if (!active()) return;
        failures = 0;
        set({ playing: true, loading: false });
    });
    el.addEventListener('pause', () => {
        if (active()) set({ playing: false });
    });
    el.addEventListener('waiting', () => {
        if (active()) set({ loading: true });
    });
    el.addEventListener('ended', () => {
        if (active()) onEnded();
    });
    el.addEventListener('error', () => {
        if (el === spare) spareKey = null;
        if (active() && el.src) trackFailed();
    });

    return el;
}

const spareReady = () =>
    spare !== null &&
    spareKey !== null &&
    spare.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;

let extendedFor: string | null = null;

/** Заздалегідь вантажимо наступний трек; коли черга закінчується — дописуємо її (станція чи ∞). */
function prepareNext() {
    if (state.repeat === 'one' || state.sleep === 'track') return;
    const at = upcoming(true);
    if (at === null) {
        const key = state.current?.key ?? null;
        if (key === extendedFor || !(state.station || state.autoplay)) return;
        extendedFor = key;
        void extend();

        return;
    }
    const track = state.queue[at];
    if (track.source !== 'local' || track.key === spareKey) return;
    clearTail();
    if (!spare) {
        spare = deck();
        const sink = (audio as { sinkId?: string } | null)?.sinkId;
        if (sink)
            void (
                spare as { setSinkId?: (id: string) => Promise<void> }
            ).setSinkId?.(sink);
    }
    spareKey = track.key;
    spare.src = track.url;
    spare.load();
}

/** Попередній трек більше не звучить. */
function clearTail() {
    clearInterval(tailTimer);
    if (spare && !spare.paused) spare.pause();
}

/** Поміняти елементи місцями: готовий наступний стає поточним, попередній — затихає чи мовчить. */
function takeSpare(smooth: boolean): HTMLAudioElement {
    const old = audioEl();
    audio = spare!;
    spare = old;
    spareKey = null;
    clearInterval(tailTimer);
    if (!smooth || old.paused) {
        old.pause();
    } else {
        const from = old.volume;
        const until = Date.now() + state.crossfade * 1000;
        tailTimer = setInterval(() => {
            const left = (until - Date.now()) / (state.crossfade * 1000);
            if (left > 0) old.volume = from * Math.min(left, 1);
            else clearTail();
        }, 50);
    }
    audio.currentTime = 0;
    joinAudioGraph(audio);

    return audio;
}

let failures = 0;
let failedAt = 0;

/**
 * Трек не відкрився чи обірвався: один раз пробуємо з того самого місця, далі йдемо до наступного, щоб
 * одна зламана пісня не зупиняла всю чергу. Після трьох поспіль зупиняємось: тоді справа в мережі.
 */
function trackFailed() {
    const track = state.current;
    if (!track || Date.now() - failedAt < 300) return;
    failedAt = Date.now();
    const at = state.position;
    set({ playing: false, loading: true });
    failures++;
    if (failures === 1) {
        setTimeout(() => {
            if (state.current?.key !== track.key || state.engine !== 'audio')
                return;
            const el = audioEl();
            el.src = track.url;
            el.currentTime = at;
            void el.play().catch(() => {});
        }, 1200);

        return;
    }
    const following = upcoming(true);
    if (failures > 3 || following === null) {
        failures = 0;
        set({ loading: false });
        toast.error(tr('Не вдалося відтворити трек.'));

        return;
    }
    toast.message(
        tr('«{title}» не відкривається, вмикаємо наступний.', {
            title: track.title,
        }),
    );
    // Наступний теж має право на одну повторну спробу, але лічильник не скидаємо.
    void start(following);
}

/* ------------------------------------------------------------------ */
/* Spotify Web Playback SDK (Premium)                                  */
/* ------------------------------------------------------------------ */

type SdkState = {
    paused: boolean;
    position: number;
    duration: number;
    loading?: boolean;
    track_window: {
        current_track: { id: string | null } | null;
        previous_tracks: { id: string | null }[];
    };
};

type SdkPlayer = {
    connect(): Promise<boolean>;
    disconnect(): void;
    addListener(event: string, cb: (payload: never) => void): void;
    togglePlay(): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    seek(ms: number): Promise<void>;
    setVolume(volume: number): Promise<void>;
    activateElement?(): Promise<void>;
};

declare global {
    interface Window {
        onSpotifyWebPlaybackSDKReady?: () => void;
        onSpotifyIframeApiReady?: (api: EmbedApi) => void;
        Spotify?: {
            Player: new (options: {
                name: string;
                getOAuthToken: (cb: (token: string) => void) => void;
                volume?: number;
            }) => SdkPlayer;
        };
    }
}

let sdkPlayer: SdkPlayer | null = null;
let sdkDevice: Promise<string> | null = null;
let sdkFailed = false;

function injectScript(src: string) {
    if (document.querySelector(`script[src="${src}"]`)) return;
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    document.body.appendChild(script);
}

function loadSdk(): Promise<string> {
    if (sdkDevice) return sdkDevice;

    sdkDevice = new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(
            () => reject(new Error(tr('Spotify SDK не відповідає.'))),
            15000,
        );

        window.onSpotifyWebPlaybackSDKReady = () => {
            const player = new window.Spotify!.Player({
                name: 'GameCon Web Player',
                volume: effectiveVolume(),
                getOAuthToken: (cb) => {
                    api<{ access_token: string }>('GET', '/music/spotify/token')
                        .then((r) => cb(r.access_token))
                        .catch(() => reject(new Error(tr('Немає токена.'))));
                },
            });

            player.addListener('ready', (({
                device_id,
            }: {
                device_id: string;
            }) => {
                clearTimeout(timeout);
                resolve(device_id);
            }) as never);
            for (const event of [
                'initialization_error',
                'authentication_error',
                'account_error',
            ]) {
                player.addListener(event, (({
                    message,
                }: {
                    message: string;
                }) => {
                    clearTimeout(timeout);
                    reject(new Error(message));
                }) as never);
            }
            player.addListener('player_state_changed', ((
                sdk: SdkState | null,
            ) => {
                if (!sdk || state.engine !== 'sdk') return;
                const current = state.current;
                const finished =
                    sdk.paused &&
                    sdk.position === 0 &&
                    current?.source === 'spotify' &&
                    sdk.track_window.previous_tracks.some(
                        (t) => t.id === current.id,
                    );

                set({
                    playing: !sdk.paused,
                    loading: !!sdk.loading,
                    position: sdk.position / 1000,
                    duration: sdk.duration / 1000 || state.duration,
                });
                if (finished) onEnded();
            }) as never);

            void player.connect();
            sdkPlayer = player;
        };

        injectScript('https://sdk.scdn.co/spotify-player.js');
    });

    sdkDevice.catch(() => {
        sdkFailed = true;
        sdkDevice = null;
    });

    return sdkDevice;
}

async function playViaSdk(track: SpotifyTrack): Promise<void> {
    const deviceId = await loadSdk();
    await sdkPlayer?.activateElement?.();
    await api('PUT', '/music/spotify/play', {
        device_id: deviceId,
        uris: [track.uri],
    });
    set({ engine: 'sdk', duration: track.duration });
}

/* ------------------------------------------------------------------ */
/* Spotify iFrame API (без Premium / без акаунта)                      */
/* ------------------------------------------------------------------ */

type EmbedController = {
    loadUri(uri: string): void;
    play(): void;
    pause(): void;
    resume(): void;
    togglePlay(): void;
    seek(seconds: number): void;
    destroy(): void;
    addListener(
        event: 'playback_update' | 'ready',
        cb: (e: {
            data: {
                isPaused: boolean;
                isBuffering: boolean;
                duration: number;
                position: number;
            };
        }) => void,
    ): void;
};

type EmbedApi = {
    createController(
        element: HTMLElement,
        options: { uri: string; width?: string | number; height?: number },
        callback: (controller: EmbedController) => void,
    ): void;
};

let embedApi: Promise<EmbedApi> | null = null;
let embed: EmbedController | null = null;
let embedHost: HTMLDivElement | null = null;

const EMBED_HOST_ID = 'gc-spotify-embed';

function loadEmbedApi(): Promise<EmbedApi> {
    embedApi ??= new Promise<EmbedApi>((resolve) => {
        window.onSpotifyIframeApiReady = resolve;
        injectScript('https://open.spotify.com/embed/iframe-api/v1');
    });

    return embedApi;
}

function ensureEmbedHost(): HTMLDivElement {
    if (embedHost?.isConnected) return embedHost;

    embedHost = document.createElement('div');
    embedHost.id = EMBED_HOST_ID;
    embedHost.className =
        'fixed right-3 bottom-[148px] z-40 hidden w-[min(360px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl shadow-[0_20px_60px_-15px_rgb(30_215_96/0.45)] ring-1 ring-white/10 md:bottom-[92px]';
    const target = document.createElement('div');
    embedHost.appendChild(target);
    document.body.appendChild(embedHost);

    return embedHost;
}

function showEmbed(visible: boolean) {
    embedHost?.classList.toggle('hidden', !visible);
}

async function playViaEmbed(track: SpotifyTrack): Promise<void> {
    const host = ensureEmbedHost();
    set({ engine: 'embed', duration: track.duration });
    showEmbed(true);

    if (embed) {
        embed.loadUri(track.uri);
        embed.play();

        return;
    }

    const IFrameAPI = await loadEmbedApi();
    await new Promise<void>((resolve) => {
        IFrameAPI.createController(
            host.firstElementChild as HTMLElement,
            { uri: track.uri, width: '100%', height: 80 },
            (controller) => {
                embed = controller;
                controller.addListener('playback_update', (e) => {
                    if (state.engine !== 'embed') return;
                    const { isPaused, isBuffering, duration, position } =
                        e.data;
                    set({
                        playing: !isPaused,
                        loading: isBuffering,
                        position: position / 1000,
                        duration: duration / 1000 || state.duration,
                    });
                    if (
                        isPaused &&
                        duration > 0 &&
                        position > 0 &&
                        duration - position < 600
                    )
                        onEnded();
                });
                controller.addListener('ready', () => {
                    controller.play();
                    resolve();
                });
            },
        );
    });
}

/* ------------------------------------------------------------------ */
/* Керування                                                           */
/* ------------------------------------------------------------------ */

function stopEngines(except?: Engine) {
    clearTail();
    if (except !== 'audio' && audio && !audio.paused) audio.pause();
    if (except !== 'live' && live) {
        live.pause();
        live.removeAttribute('src');
    }
    if (except !== 'sdk' && sdkPlayer && state.engine === 'sdk')
        void sdkPlayer.pause();
    if (except !== 'embed' && embed && state.engine === 'embed') embed.pause();
    if (except !== 'embed') showEmbed(false);
}

function report(track: TrackCard) {
    clearTimeout(reportTimer);
    if (track.source === 'radio') return;
    reportTimer = setTimeout(() => {
        const body =
            track.source === 'local'
                ? { source: 'local', track_id: track.id }
                : {
                      source: 'spotify',
                      track: {
                          id: track.id,
                          title: track.title,
                          artist: track.artist,
                          album: track.album,
                          duration: track.duration,
                          cover_url: track.cover_url,
                      },
                  };
        void api('POST', '/music/now-playing', body).catch(() => {});
    }, 1500);
}

function mediaSession(track: TrackCard) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album ?? 'GameCon',
        artwork: track.cover_url
            ? [{ src: track.cover_url, sizes: '600x600' }]
            : [],
    });
    navigator.mediaSession.setActionHandler('play', () => toggle());
    navigator.mediaSession.setActionHandler('pause', () => toggle());
    navigator.mediaSession.setActionHandler('nexttrack', () => next());
    navigator.mediaSession.setActionHandler('previoustrack', () => prev());
}

function startTicker() {
    clearInterval(ticker);
    ticker = setInterval(() => {
        if (state.engine === 'sdk' && state.playing)
            set({ position: Math.min(state.position + 0.5, state.duration) });
    }, 500);
}

/** З якої секунди почати трек, який ще не запускали (продовження з минулого разу). */
let startAt = 0;

async function start(index: number) {
    const track = state.queue[index];
    if (!track) return;
    if (state.current?.key !== track.key) startAt = 0;
    endedFor = null;
    planned = null;
    heard.add(track.key);
    if (state.current && state.current.key !== track.key) {
        set({
            played: [
                state.current,
                ...state.played.filter((t) => t.key !== state.current!.key),
            ].slice(0, 30),
        });
    }

    set({
        index,
        current: track,
        position: 0,
        duration: track.duration,
        loading: true,
        playing: false,
    });
    mediaSession(track);
    report(track);

    try {
        if (track.source === 'radio') {
            stopEngines('live');
            const el = liveEl();
            set({ engine: 'live', duration: 0 });
            el.src = track.url;
            el.volume = effectiveVolume();
            await el.play();

            return;
        }

        if (track.source === 'local') {
            const smooth = fadeInNext && state.crossfade > 0;
            const ready = spareReady() && spareKey === track.key;
            const old = audioEl();
            stopEngines('audio');
            let el = ready ? takeSpare(smooth) : old;
            set({ engine: 'audio' });
            if (!ready) el.src = track.url;
            if (state.normalize) setNormalize(el, true);
            restoreEq(el);
            resumeAudioGraph();
            fadeIn(el, smooth);
            fadeInNext = false;
            if (startAt > 0) el.currentTime = startAt;
            startAt = 0;
            try {
                await el.play();
            } catch (error) {
                // Safari на телефоні не дає звуку елементу, якого людина не торкалась, — грає перший.
                if (
                    !ready ||
                    !(error instanceof DOMException) ||
                    error.name !== 'NotAllowedError'
                )
                    throw error;
                clearTail();
                [audio, spare] = [old, el];
                el = old;
                el.src = track.url;
                fadeIn(el, false);
                await el.play();
            }

            return;
        }

        if (spotifyAuth.premium && !sdkFailed) {
            stopEngines('sdk');
            try {
                await playViaSdk(track);
                startTicker();

                return;
            } catch (error) {
                toast.message(
                    tr(
                        'Повне відтворення Spotify недоступне — вмикаємо вбудований плеєр.',
                    ),
                    {
                        description:
                            error instanceof Error ? error.message : undefined,
                    },
                );
            }
        }

        stopEngines('embed');
        await playViaEmbed(track);
    } catch (error) {
        // AbortError («play() перервано викликом pause()» чи новим src) — звичайна гонка при швидкому
        // перемиканні треків: новий запуск уже керує станом, людині тут нічого показувати.
        if (error instanceof DOMException && error.name === 'AbortError')
            return;
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
            set({ loading: false, playing: false });

            return;
        }
        // Файл не відкрився: повтор або наступний трек.
        if (state.engine === 'audio' && state.current?.key === track.key) {
            trackFailed();

            return;
        }
        set({ loading: false, playing: false });
        toast.error(
            error instanceof Error && error.message
                ? error.message
                : tr('Не вдалося відтворити трек.'),
        );
    }
}

function onEnded() {
    const marker = `${state.index}:${state.current?.key}`;
    if (endedFor === marker) return;
    endedFor = marker;

    if (state.sleep === 'track') {
        set({ sleep: null, playing: false });

        return;
    }
    fadeInNext = true;

    if (state.repeat === 'one') {
        void start(state.index);

        return;
    }

    const following = upcoming(true);
    if (following !== null) {
        leaveTrail();
        void start(following);
    } else if (
        state.current?.source === 'local' &&
        (state.station || state.autoplay)
    )
        void extend().then((added) => {
            if (
                added &&
                state.current?.key === marker.split(':').slice(1).join(':')
            )
                next();
            else if (!added) set({ playing: false, position: 0 });
        });
    else set({ playing: false, position: 0 });
}

/**
 * Дописати в чергу наступну порцію: зі станції або «схожі на останній трек» (∞).
 * Повертає, чи щось додалося.
 */
async function extend(): Promise<boolean> {
    const last = [...state.queue].reverse().find((t) => t.source === 'local');
    const key = state.station ?? (last ? `track:${last.id}` : null);
    if (!key) return false;
    const exclude = state.queue
        .filter((t) => t.source === 'local')
        .map((t) => t.id)
        .slice(-300);
    try {
        const params = new URLSearchParams({ key });
        exclude.forEach((id) => params.append('exclude[]', String(id)));
        const { tracks } = await api<{ tracks: TrackCard[] }>(
            'GET',
            `/music/station?${params.toString()}`,
        );
        if (tracks.length === 0) return false;
        set({ queue: [...state.queue, ...tracks] });

        return true;
    } catch {
        return false;
    }
}

/** Нескінченна станція: перша порція одразу, далі — підвантажується, коли черга закінчується. */
export async function playStation(key: string, label?: string) {
    set({ station: key });
    try {
        const params = new URLSearchParams({ key });
        const { tracks } = await api<{ tracks: TrackCard[] }>(
            'GET',
            `/music/station?${params.toString()}`,
        );
        if (tracks.length === 0) {
            toast.message(tr('На цій станції поки немає треків.'));

            return;
        }
        resetOrder();
        set({
            queue: tracks,
            index: 0,
            station: key,
            from: label ? { label } : pageSource(),
        });
        void start(0);
    } catch {
        toast.error(tr('Не вдалося запустити станцію.'));
    }
}

/** Грати останнім (у кінці черги). */
export function playLater(track: TrackCard) {
    if (!state.current) {
        playTrack(track);

        return;
    }
    set({ queue: [...state.queue.filter((t) => t.key !== track.key), track] });
    toast.success(tr('Трек гратиме останнім.'));
}

export function toggleAutoplay() {
    set({ autoplay: !state.autoplay });
}

/** Перемістити трек у черзі (перетягування в «Далі в черзі»). */
export function moveInQueue(from: number, to: number) {
    if (from === to || from === state.index) return;
    const queue = [...state.queue];
    const [item] = queue.splice(from, 1);
    queue.splice(to, 0, item);
    const index = queue.findIndex((t) => t.key === state.current?.key);
    set({ queue, index });
}

/** Очистити «Далі в черзі» (усе після поточного треку). */
export function clearUpNext() {
    set({ queue: state.queue.slice(0, state.index + 1) });
}

export function setSpotifyAuth(auth: SpotifyAuth) {
    if (auth.premium !== spotifyAuth.premium) sdkFailed = false;
    spotifyAuth = auth;
}

export function playQueue(
    tracks: TrackCard[],
    index = 0,
    from: PlayFrom | null = null,
) {
    if (tracks.length === 0) return;
    const current = state.current;
    const target = tracks[index];

    if (current && target && current.key === target.key) {
        set({ queue: tracks, index, from: from ?? state.from });
        toggle();

        return;
    }

    resetOrder();
    set({ queue: tracks, index, station: null, from: from ?? pageSource() });
    void start(index);
}

/** «Грає з…» за замовчуванням — сторінка, з якої запустили (назва без « · GameCon» і посилання). */
function pageSource(): PlayFrom | null {
    if (typeof document === 'undefined') return null;
    const label = document.title.split(' · ').slice(0, -1).join(' · ');

    return label ? { label, href: location.pathname + location.search } : null;
}

export function shuffled<T>(items: T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    return copy;
}

/**
 * GameCon Connect, «Грати тут»: черга з іншого пристрою з того самого місця. Без дотику людини
 * браузер може не дати звуку — тоді трек стоїть на паузі на потрібній секунді.
 */
export async function playFrom(
    tracks: TrackCard[],
    index: number,
    position: number,
    playing: boolean,
    from: PlayFrom | null = null,
) {
    const at = Math.max(0, Math.min(index, tracks.length - 1));
    if (!tracks[at]) return;
    resetOrder();
    set({ queue: tracks, index: at, station: null, from });
    await start(at);
    if (position > 1 && state.current?.source !== 'radio') seek(position);
    if (!playing && state.playing) toggle();
}

export function playTrack(track: TrackCard) {
    playQueue([track], 0);
}

export function playNext(track: TrackCard) {
    if (!state.current) {
        playTrack(track);

        return;
    }

    const queue = state.queue.filter((t) => t.key !== track.key);
    const at = queue.findIndex((t) => t.key === state.current!.key) + 1;
    queue.splice(at, 0, track);
    set({ queue, index: at - 1 });
    toast.success(tr('Трек буде наступним.'));
}

export function jumpTo(index: number) {
    leaveTrail();
    void start(index);
}

export function removeFromQueue(index: number) {
    if (index === state.index) return;
    const track = state.queue[index];
    if (!track) return;
    const queue = state.queue.filter((_, i) => i !== index);
    set({ queue, index: index < state.index ? state.index - 1 : state.index });
    toastUndo(tr('Прибрано з черги.'), () => {
        // Чергу могли змінити чи замінити: той самий трек удруге не ставимо.
        if (state.queue.some((t) => t.key === track.key)) return;
        const at = Math.min(index, state.queue.length);
        set({
            queue: state.queue.toSpliced(at, 0, track),
            index: at <= state.index ? state.index + 1 : state.index,
        });
    });
}

export function toggle() {
    if (!state.current) return;

    switch (state.engine) {
        case 'audio': {
            const el = audioEl();
            resumeAudioGraph();
            if (el.paused) void el.play().catch(() => {});
            else el.pause();
            break;
        }
        case 'live': {
            // Живий ефір після паузи починається з поточного моменту, а не з буфера.
            const el = liveEl();
            if (el.paused) {
                el.src = state.current?.url ?? el.src;
                void el.play().catch(() => {});
            } else el.pause();
            break;
        }
        case 'sdk':
            void sdkPlayer?.togglePlay();
            break;
        case 'embed':
            embed?.togglePlay();
            break;
        default:
            void start(state.index);
    }
}

export function next() {
    if (state.queue.length === 0) return;
    leaveTrail();

    void start(upcoming(false) ?? 0);
}

export function prev() {
    if (state.position > 4) {
        seek(0);

        return;
    }

    let index = -1;
    while (trail.length > 0 && index < 0) {
        const key = trail.pop();
        index = state.queue.findIndex((t) => t.key === key);
    }
    void start(index >= 0 ? index : Math.max(state.index - 1, 0));
}

export function seek(seconds: number) {
    const position = Math.max(0, Math.min(seconds, state.duration || seconds));
    set({ position });
    if (state.engine === null) startAt = position;

    if (state.engine === 'audio') audioEl().currentTime = position;
    if (state.engine === 'sdk') void sdkPlayer?.seek(position * 1000);
    if (state.engine === 'embed') embed?.seek(position);
}

export function setVolume(volume: number) {
    set({ volume: Math.max(0, Math.min(1, volume)), muted: false });
    applyVolume();
}

export function toggleMute() {
    set({ muted: !state.muted });
    applyVolume();
}

function applyVolume() {
    if (audio) audio.volume = effectiveVolume() * fadeLevel;
    if (live) live.volume = effectiveVolume();
    void sdkPlayer?.setVolume(Math.max(effectiveVolume(), 0.0001));
}

export function toggleShuffle() {
    planned = null;
    heard.clear();
    if (state.current) heard.add(state.current.key);
    set({ shuffle: !state.shuffle });
}

export function cycleRepeat() {
    set({
        repeat:
            state.repeat === 'off'
                ? 'all'
                : state.repeat === 'all'
                  ? 'one'
                  : 'off',
    });
}

export function patchTrack(key: string, patch: Partial<TrackCard>) {
    const apply = (t: TrackCard) =>
        t.key === key ? ({ ...t, ...patch } as TrackCard) : t;
    set({
        queue: state.queue.map(apply),
        current: state.current ? apply(state.current) : null,
    });
}

export function closePlayer() {
    stopEngines();
    clearInterval(ticker);
    for (const el of [audio, spare]) el?.removeAttribute('src');
    spareKey = null;
    resetOrder();
    if (live) live.removeAttribute('src');
    set({
        queue: [],
        index: -1,
        current: null,
        playing: false,
        loading: false,
        position: 0,
        duration: 0,
        engine: null,
    });
    forgetResume();
    void api('DELETE', '/music/now-playing').catch(() => {});
}

/** Новий трек з’являється з тиші за половину тривалості переходу (або одразу на повній гучності). */
function fadeIn(el: HTMLAudioElement, smooth: boolean) {
    clearInterval(fadeTimer);
    fadingIn = false;
    if (!smooth) {
        fadeLevel = 1;
        el.volume = effectiveVolume();

        return;
    }
    fadeLevel = 0;
    fadingIn = true;
    el.volume = 0;
    const step = 50 / ((state.crossfade * 1000) / 2);
    fadeTimer = setInterval(() => {
        fadeLevel = Math.min(fadeLevel + step, 1);
        el.volume = effectiveVolume() * fadeLevel;
        if (fadeLevel >= 1) {
            clearInterval(fadeTimer);
            fadingIn = false;
        }
    }, 50);
}

export function setCrossfade(seconds: number) {
    set({ crossfade: Math.max(0, Math.min(12, Math.round(seconds))) });
}

export function setNormalizeVolume(on: boolean) {
    set({ normalize: on });
    if (on || audio) setNormalize(audioEl(), on);
}

/* Таймер сну: хвилини або «наприкінці треку»; null — вимкнути. */
let sleepTimer: ReturnType<typeof setInterval> | undefined;

export function setSleepTimer(value: number | 'track' | null) {
    clearInterval(sleepTimer);
    if (value === null || value === 'track') {
        set({ sleep: value });

        return;
    }
    set({ sleep: Date.now() + value * 60_000 });
    sleepTimer = setInterval(() => {
        if (typeof state.sleep !== 'number') {
            clearInterval(sleepTimer);

            return;
        }
        if (Date.now() >= state.sleep) {
            clearInterval(sleepTimer);
            set({ sleep: null });
            if (state.playing) toggle();
        }
    }, 1000);
}

export function setLyricsTranslate(on: boolean) {
    set({ lyricsTranslate: on });
}

/* ------------------------------------------------------------------ */
/* Продовжити з того самого місця                                      */
/* ------------------------------------------------------------------ */

const QUEUE_KEY = 'gc.player.queue';
const KEEP_MS = 14 * 86_400_000;

type SavedQueue = ResumePoint & { user: number; at: number };

/** Плеєр був на екрані, коли сторінка перезавантажилася: лише тоді він повертається сам. */
const OPEN_KEY = 'gc.player.open';
const RELOAD_MS = 60_000;

let owner: number | null = null;
let savedSig = '';
let savedAt = 0;

/** Черга й місце переживають оновлення сторінки: пишемо при зміні треку чи черги й раз на 5 секунд. */
function keepQueue(force = false) {
    if (owner === null) return;
    const sig = `${state.index}:${state.playing}:${state.queue.length}:${state.current?.key}`;
    if (!force && sig === savedSig && Date.now() - savedAt < 5000) return;
    // Вкладка, яка лише показує чергу, не перебиває ту, що грає.
    if (!state.playing && !savedSig) return;
    savedSig = sig;
    savedAt = Date.now();
    try {
        if (!state.current || state.current.source === 'radio') {
            localStorage.removeItem(QUEUE_KEY);

            return;
        }
        const first = Math.max(0, state.index - 50);
        const record: SavedQueue = {
            user: owner,
            at: Date.now(),
            queue: state.queue.slice(first, first + 200),
            index: state.index - first,
            position: state.position,
            station: state.station,
            from: state.from,
        };
        localStorage.setItem(QUEUE_KEY, JSON.stringify(record));
    } catch {
        // Без сховища черга живе до закриття вкладки.
    }
}

/** Сторінку оновили з відкритим плеєром — лишаємо його; інакше місце чекає в «Музиці». */
function offer(saved: ResumePoint) {
    if (!saved.queue[saved.index] || state.current) return;
    if (reloaded()) show(saved);
    else set({ resume: saved });
}

function reloaded(): boolean {
    try {
        const at = Number(sessionStorage.getItem(OPEN_KEY));
        sessionStorage.removeItem(OPEN_KEY);

        return Date.now() - at < RELOAD_MS;
    } catch {
        return false;
    }
}

function markOpen() {
    keepQueue(true);
    try {
        if (state.current) sessionStorage.setItem(OPEN_KEY, `${Date.now()}`);
        else sessionStorage.removeItem(OPEN_KEY);
    } catch {
        // Без сховища після оновлення сторінки лишиться «Продовжити слухати».
    }
}

/** «Продовжити слухати» в «Музиці». */
export function playResume() {
    if (!state.resume) return;
    show(state.resume);
    toggle();
}

/** Місце більше не потрібне — ні тут, ні на інших пристроях. */
export function forgetResume() {
    savedSig = '';
    try {
        localStorage.removeItem(QUEUE_KEY);
        sessionStorage.removeItem(OPEN_KEY);
    } catch {
        // Немає сховища — немає й чого стирати.
    }
    if (state.resume) set({ resume: null });
    void api('DELETE', '/music/connect/resume').catch(() => {});
}

/** Плеєр закрили в іншій вкладці — ця не повертає чергу назад, якщо сама не грає. */
function onClosedElsewhere(e: StorageEvent) {
    if (e.key === QUEUE_KEY && e.newValue === null && !state.playing)
        savedSig = '';
}

function show(saved: ResumePoint) {
    const track = saved.queue[saved.index];
    if (!track || state.current) return;
    resetOrder();
    set({
        queue: saved.queue,
        index: saved.index,
        current: track,
        position: saved.position,
        duration: track.duration,
        station: saved.station,
        from: saved.from,
        engine: null,
        playing: false,
        loading: false,
        resume: null,
    });
    startAt = saved.position;
}

/**
 * Відкрили сайт — «Музика» пропонує продовжити там, де людина зупинилася: у цьому браузері або, якщо
 * пізніше слухали деінде, на іншому пристрої. Нічого саме не грає й не з’являється внизу.
 */
export async function resumePlayer(user: number, device: string) {
    if (owner !== user) {
        owner = user;
        subscribePlayer(() => keepQueue());
        window.addEventListener('pagehide', markOpen);
        window.addEventListener('storage', onClosedElsewhere);
    }
    if (state.current) return;
    let saved: SavedQueue | null = null;
    try {
        saved = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? 'null');
    } catch {
        // Пошкоджений запис — як порожній.
    }
    if (
        saved &&
        (saved.user !== user ||
            !Array.isArray(saved.queue) ||
            Date.now() - saved.at > KEEP_MS)
    )
        saved = null;
    try {
        const { resume } = await api<{
            resume: {
                device_id: string;
                device_name: string;
                queue: TrackCard[];
                index: number;
                position: number;
                at: string;
            } | null;
        }>('GET', '/music/connect/resume');
        if (
            resume &&
            (!saved ||
                (resume.device_id !== device &&
                    Date.parse(resume.at) > saved.at))
        ) {
            offer({
                queue: resume.queue,
                index: resume.index,
                position: resume.position,
                station: null,
                from: { label: resume.device_name },
            });

            return;
        }
    } catch {
        // Без мережі — те, що збережено тут.
    }
    if (saved) offer(saved);
}
