import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import {
    localMicTrack,
    setQuietRoom,
    useVoice,
    voiceKey,
    voiceSettings,
} from '@/lib/voice';

/**
 * «Жива» розмова поверх голосу: субтитри (з перекладом), звукова панель, музика кімнати, запис.
 * Опитує /voice/live/{key} раз на 2 с, поки людина в розмові.
 */

export type LiveCaption = {
    id: number;
    user: { id: number; name: string };
    text: string;
    original: string | null;
    at: string | null;
};

export type LiveEvent = {
    id: number;
    kind: 'sound' | 'captions' | 'music' | 'recording';
    user: { id: number; name: string } | null;
    payload: Record<string, unknown>;
};

export type LiveMusic = {
    code: string;
    url: string;
    title: string | null;
    playing: boolean;
};

export type LiveState = {
    key: string | null;
    captionsOn: boolean;
    captions: LiveCaption[];
    quiet: boolean;
    music: LiveMusic | null;
    recording: { since: string | null; tracks: number } | null;
    /** Мова перекладу субтитрів (null — без перекладу). */
    translate: string | null;
    lastSound: { name: string; emoji: string | null; by: string } | null;
};

const initial: LiveState = {
    key: null,
    captionsOn: false,
    captions: [],
    quiet: false,
    music: null,
    recording: null,
    translate: null,
    lastSound: null,
};

let state = initial;
const listeners = new Set<() => void>();
let lastCaption = 0;
let lastEvent = 0;

function set(patch: Partial<LiveState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
}

export function useVoiceLive(): LiveState {
    return useSyncExternalStore(
        (l) => {
            listeners.add(l);

            return () => listeners.delete(l);
        },
        () => state,
        () => initial,
    );
}

type LiveResponse = {
    captions_on: boolean;
    captions: LiveCaption[];
    events: LiveEvent[];
    last_caption: number;
    last_event: number;
    quiet: boolean;
    music: LiveMusic | null;
    recording: { since: string | null; tracks: number } | null;
};

const played = new Set<string>();

function playSound(url: string) {
    if (voiceSettings().sounds_off) return;
    try {
        const el = new Audio(url);
        el.volume = 0.7;
        void el.play().catch(() => undefined);
    } catch {
        // Без звуку — нічого страшного.
    }
}

async function poll(key: string, first: boolean) {
    const params = new URLSearchParams({
        after_caption: String(lastCaption),
        after_event: String(first ? 0 : lastEvent),
    });
    if (state.translate) params.set('lang', state.translate);
    const data = await api<LiveResponse>(
        'GET',
        `/voice/live/${key}?${params.toString()}`,
    );
    if (state.key !== key) return;
    lastCaption = data.last_caption;
    lastEvent = data.last_event;
    for (const e of data.events) {
        // Перше опитування — лише «наздоганяємо» номер, старі звуки не граємо.
        if (first || played.has(`${key}:${e.id}`)) continue;
        played.add(`${key}:${e.id}`);
        if (e.kind === 'sound' && typeof e.payload.url === 'string') {
            playSound(e.payload.url);
            set({
                lastSound: {
                    name:
                        typeof e.payload.name === 'string'
                            ? e.payload.name
                            : '',
                    emoji: (e.payload.emoji as string | null) ?? null,
                    by: e.user?.name ?? '',
                },
            });
        }
    }
    setQuietRoom(data.quiet);
    set({
        captionsOn: data.captions_on,
        captions: [...state.captions, ...data.captions].slice(-6),
        quiet: data.quiet,
        music: data.music,
        recording: data.recording,
    });
}

export function setTranslate(lang: string | null) {
    set({ translate: lang, captions: [] });
}

export async function toggleCaptions() {
    if (!state.key) return;
    const on = !state.captionsOn;
    set({ captionsOn: on });
    try {
        await api('POST', `/voice/live/${state.key}/captions`, { on });
    } catch (e) {
        set({ captionsOn: !on });
        toast.error(e instanceof ApiError ? e.message : tr('Не вдалося'));
    }
}

export async function playBoardSound(sound: string) {
    if (!state.key) return;
    try {
        await api('POST', `/voice/live/${state.key}/sound`, { sound });
    } catch (e) {
        toast.error(e instanceof ApiError ? e.message : tr('Не вдалося'));
    }
}

/**
 * Субтитри від себе: поки мікрофон увімкнено й субтитри ввімкнено, мовлення шматками по ~5 с
 * іде на розпізнавання. Тиша (дуже малий файл) не надсилається.
 */
function startRecorder(key: string): () => void {
    let stopped = false;
    let recorder: MediaRecorder | null = null;
    let timer: number | null = null;
    let failures = 0;

    const cycle = () => {
        if (stopped) return;
        const track = localMicTrack();
        if (!track || typeof MediaRecorder === 'undefined') {
            timer = window.setTimeout(cycle, 2000);

            return;
        }
        const chunks: Blob[] = [];
        try {
            recorder = new MediaRecorder(new MediaStream([track]));
        } catch {
            return;
        }
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => {
            const blob = new Blob(chunks, {
                type: recorder?.mimeType || 'audio/webm',
            });
            if (!stopped && blob.size > 6000) {
                const form = new FormData();
                form.append('audio', blob, 'speech.webm');
                void api('POST', `/voice/live/${key}/caption`, form).catch(
                    (e) => {
                        failures++;
                        // Ключа розпізнавання немає — кажемо раз і більше не пробуємо.
                        if (failures === 1 && e instanceof ApiError)
                            toast(e.message);
                        if (e instanceof ApiError && e.status === 422)
                            stopped = true;
                    },
                );
            }
            if (!stopped) cycle();
        };
        recorder.start();
        timer = window.setTimeout(
            () => recorder?.state === 'recording' && recorder.stop(),
            5000,
        );
    };
    cycle();

    return () => {
        stopped = true;
        if (timer) window.clearTimeout(timer);
        if (recorder?.state === 'recording') recorder.stop();
    };
}

/** Підключити «живу» розмову: один раз у розмітці сайту (поруч із VoiceBar). */
export function useVoiceLiveSync() {
    const voice = useVoice();
    const key = voiceKey(voice);

    useEffect(() => {
        lastCaption = 0;
        lastEvent = 0;
        state = { ...initial, translate: state.translate };
        set({ key });
        if (!key) return;
        let alive = true;
        let first = true;
        const tick = async () => {
            if (!alive) return;
            try {
                await poll(key, first);
                first = false;
            } catch {
                // Мережа — спробуємо наступного разу.
            }
            if (alive) window.setTimeout(tick, 2000);
        };
        void tick();

        return () => {
            alive = false;
        };
    }, [key]);

    const captionsOn = useVoiceLive().captionsOn;
    useEffect(() => {
        if (!key || !captionsOn || !voice.micOn) return;

        return startRecorder(key);
    }, [key, captionsOn, voice.micOn]);
}
