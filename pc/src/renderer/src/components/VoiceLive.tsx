import { useHotkeyLabel } from '@/components/Hotkeys';
import { Captions, Disc, Music, Radio, SlidersHorizontal } from 'lucide-react';
import type { Room } from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { NoiseLevel } from '@/lib/noise';
import { JoinSoundPicker } from '@/components/JoinSound';
import { NoiseSlider } from '@/components/NoiseSlider';

/** Група 9 у вікні дзвінка ПК: субтитри (розпізнавання свого мікрофона), саундборд, гучність кожного, рація, шумодав, запис подкасту. */

export type VoiceSettings = { ptt: boolean; ptt_key: string; noise: boolean; noise_level: NoiseLevel; deep_url: string | null; sounds_off: boolean; muted_hint?: boolean; volumes: Record<string, number> };

export const DEFAULT_SETTINGS: VoiceSettings = { ptt: false, ptt_key: 'Space', noise: true, noise_level: 'standard', deep_url: null, sounds_off: false, volumes: {} };

export async function loadVoiceSettings(): Promise<VoiceSettings> {
    try {
        return { ...DEFAULT_SETTINGS, ...(await api<Partial<VoiceSettings>>('GET', '/api/v1/voice/settings')) };
    } catch {
        return DEFAULT_SETTINGS;
    }
}

type Caption = { id: number; user: { name: string }; text: string };
type Sound = { id: string | number; name: string; emoji?: string | null; url: string };
type Live = { captions_on: boolean; captions: Caption[]; events: { kind: string; payload: Record<string, unknown> }[]; last_caption: number; last_event: number; quiet: boolean; music: { code: string; title: string | null } | null; recording: { id: number } | null };

/** Опитування живої кімнати: субтитри, звуки інших, «Тиха кімната». */
export function useVoiceLive(key: string | null, soundsOff: boolean, onQuiet: (quiet: boolean) => void) {
    const [live, setLive] = useState<Live | null>(null);
    const [captions, setCaptions] = useState<Caption[]>([]);
    const cursor = useRef({ caption: 0, event: 0, first: true });
    const off = useRef(soundsOff);
    off.current = soundsOff;
    const quietCb = useRef(onQuiet);
    quietCb.current = onQuiet;

    const poll = useCallback(async () => {
        if (!key) return;
        try {
            const d = await api<Live>('GET', `/api/v1/voice/live/${key}?after_caption=${cursor.current.caption}&after_event=${cursor.current.event}`);
            if (!cursor.current.first && !off.current) {
                for (const e of d.events) if (e.kind === 'sound' && typeof e.payload.url === 'string') void new Audio(e.payload.url).play().catch(() => undefined);
            }
            cursor.current = { caption: d.last_caption, event: d.last_event, first: false };
            setLive(d);
            quietCb.current(d.quiet);
            if (d.captions.length) setCaptions((c) => [...c, ...d.captions].slice(-3));
        } catch {
            // Мережа — наступного разу.
        }
    }, [key]);

    useEffect(() => {
        cursor.current = { caption: 0, event: 0, first: true };
        setCaptions([]);
        void poll();
        const t = window.setInterval(() => void poll(), 2500);
        return () => window.clearInterval(t);
    }, [poll]);

    return { live, captions, poll };
}

/** Свій мікрофон → короткі шматки на розпізнавання, поки субтитри ввімкнені. */
export function useCaptionUpload(key: string | null, on: boolean, room: Room | null) {
    useEffect(() => {
        const track = room?.localParticipant.getTrackPublications().find((p) => p.kind === 'audio')?.track?.mediaStreamTrack;
        if (!key || !on || !track) return;
        let stopped = false;
        let recorder: MediaRecorder | null = null;
        const cycle = (): void => {
            if (stopped) return;
            recorder = new MediaRecorder(new MediaStream([track]), { mimeType: 'audio/webm' });
            const chunks: Blob[] = [];
            recorder.ondataavailable = (e) => chunks.push(e.data);
            recorder.onstop = async () => {
                const blob = new Blob(chunks, { type: 'audio/webm' });
                if (blob.size > 4000) {
                    const res = await window.gamecon.request('POST', `/api/v1/voice/live/${key}/caption`, { __form: true, fields: {}, files: [{ field: 'audio', name: 'chunk.webm', type: 'audio/webm', data: await blob.arrayBuffer() }] });
                    if (!res.ok && res.status === 422) stopped = true;
                }
                cycle();
            };
            recorder.start();
            window.setTimeout(() => recorder?.state === 'recording' && recorder.stop(), 5000);
        };
        cycle();
        return () => {
            stopped = true;
            if (recorder?.state === 'recording') recorder.stop();
        };
    }, [key, on, room]);
}

export function CaptionsBar({ captions }: { captions: Caption[] }) {
    if (captions.length === 0) return null;
    return (
        <div className="mx-3 mb-1 rounded-lg bg-black/70 px-3 py-1.5 text-[13px]">
            {captions.slice(-2).map((c) => (
                <p key={c.id} className="truncate">
                    <b className="text-gc-accent">{c.user.name}:</b> {c.text}
                </p>
            ))}
        </div>
    );
}

export function VoiceLivePanel({
    roomId,
    live,
    settings,
    people,
    onSettings,
    onVolume,
    refresh,
}: {
    roomId: number;
    live: Live | null;
    settings: VoiceSettings;
    people: { identity: string; name: string }[];
    onSettings: (patch: Partial<VoiceSettings>) => void;
    onVolume: (identity: string, value: number) => void;
    refresh: () => Promise<void>;
}) {
    const key = `room-${roomId}`;
    const talk = useHotkeyLabel('talk');
    const [sounds, setSounds] = useState<Sound[]>([]);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        void api<{ builtin: Sound[]; mine: Sound[]; group: Sound[] }>('GET', `/api/v1/voice/sounds?key=${key}`).then((d) => setSounds([...d.builtin, ...d.group, ...d.mine]), () => undefined);
    }, [key]);
    const run = async (fn: () => Promise<unknown>): Promise<void> => {
        setError(null);
        try {
            await fn();
            await refresh();
        } catch (e) {
            setError((e as Error).message);
        }
    };
    const chip = 'flex items-center gap-1.5 rounded-lg bg-ink/[0.07] px-2.5 py-1.5 text-xs hover:bg-ink/15';
    return (
        <div className="mx-3 mb-2 max-h-72 space-y-2 overflow-y-auto rounded-xl bg-ink/[0.04] p-3 text-sm">
            {live?.quiet && (
                <p className="flex items-center gap-1.5 text-xs text-gc-accent">
                    <Radio size={13} /> Тиха кімната: лише рація
                </p>
            )}
            <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chip} onClick={() => void run(() => api('POST', `/api/v1/voice/live/${key}/captions`, { on: !live?.captions_on }))}>
                    <Captions size={13} /> {live?.captions_on ? 'Вимкнути субтитри' : 'Субтитри'}
                </button>
                <button type="button" className={chip} onClick={() => void run(async () => window.gamecon.nav.open(`/listen/${live?.music?.code ?? (await api<{ music: { code: string } }>('POST', `/api/v1/voice/rooms/${roomId}/music`)).music.code}`))}>
                    <Music size={13} /> {live?.music ? 'Музика кімнати' : 'Увімкнути музику'}
                </button>
                <button type="button" className={`${chip} ${live?.recording ? 'text-rose-300' : ''}`} onClick={() => void run(() => api('POST', `/api/v1/voice/rooms/${roomId}/record`, { on: !live?.recording }))}>
                    <Disc size={13} /> {live?.recording ? 'Зупинити запис' : 'Записати подкаст'}
                </button>
            </div>
            {sounds.length > 0 && (
                <div className="flex flex-wrap gap-1">
                    {sounds.map((s) => (
                        <button key={s.id} type="button" title={s.name} className="rounded-lg bg-ink/[0.06] px-2 py-1 text-xs hover:bg-ink/15" onClick={() => void run(() => api('POST', `/api/v1/voice/live/${key}/sound`, { sound: String(s.id) }))}>
                            {s.emoji ?? '🔊'} {s.name}
                        </button>
                    ))}
                </div>
            )}
            {people.length > 0 && (
                <div className="space-y-1">
                    <p className="flex items-center gap-1 text-xs text-ink/65">
                        <SlidersHorizontal size={12} /> Гучність учасників
                    </p>
                    {people.map((p) => (
                        <label key={p.identity} className="flex items-center gap-2 text-xs">
                            <span className="w-24 truncate">{p.name}</span>
                            <input type="range" min={0} max={200} step={10} value={settings.volumes[p.identity.replace(/^u/, '')] ?? 100} onChange={(e) => onVolume(p.identity, Number(e.target.value))} className="flex-1" />
                            <span className="w-9 text-right text-ink/65">{settings.volumes[p.identity.replace(/^u/, '')] ?? 100}%</span>
                        </label>
                    ))}
                </div>
            )}
            <div className="space-y-1 text-xs">
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={settings.ptt} onChange={(e) => onSettings({ ptt: e.target.checked })} /> Рація: говорити, поки затиснуто {settings.ptt_key} у вікні{talk && ` або ${talk} у грі`}
                </label>
<div className="grid gap-1 pt-1">
                    <span className="text-ink/70">Шумодав</span>
                    <NoiseSlider value={settings.noise ? settings.noise_level : 'off'} deepReady={!!settings.deep_url} onChange={(v) => onSettings(v === 'off' ? { noise: false } : { noise: true, noise_level: v })} />
                </div>
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={settings.sounds_off} onChange={(e) => onSettings({ sounds_off: e.target.checked })} /> Не чути звуки інших
                </label>
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={settings.muted_hint !== false} onChange={(e) => onSettings({ muted_hint: e.target.checked })} /> Підказувати «Вас не чути»
                </label>
                <JoinSoundPicker />
            </div>
            {error && <p className="text-[11px] text-rose-300">{error}</p>}
        </div>
    );
}
