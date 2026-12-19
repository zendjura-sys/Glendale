import {
    Captions,
    Circle,
    Languages,
    Mic,
    Music2,
    Radio,
    Settings2,
    Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { NoiseSlider } from '@/components/gc/noise-slider';
import { cn } from '@/lib/utils';
import {
    applyNoiseNow,
    pttActive,
    pushToTalk,
    saveVoiceSettings,
    useVoice,
    useVoiceSettings,
} from '@/lib/voice';
import {
    playBoardSound,
    setTranslate,
    toggleCaptions,
    useVoiceLive,
    useVoiceLiveSync,
} from '@/lib/voice-live';

const chip =
    'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition';
const idle = 'bg-white/[0.06] text-white/80 hover:bg-white/10';
const on = 'bg-[var(--gc-accent,#6b8afd)]/25 text-white';

type Sound = {
    id: string | number;
    name: string;
    emoji: string | null;
    url: string;
    mine: boolean;
};

type Sounds = {
    builtin: Sound[];
    mine: Sound[];
    group: Sound[];
    group_name: string | null;
    can_upload_group: boolean;
};

function SoundBoard({ voiceKey }: { voiceKey: string }) {
    const [sounds, setSounds] = useState<Sounds | null>(null);
    const settings = useVoiceSettings();
    useEffect(() => {
        void api<Sounds>('GET', `/voice/sounds?key=${voiceKey}`)
            .then(setSounds)
            .catch(() => undefined);
    }, [voiceKey]);

    const upload = async (file: File, group: boolean) => {
        const name =
            file.name.replace(/\.[^.]+$/, '').slice(0, 40) || tr('Звук');
        const form = new FormData();
        form.append('file', file);
        form.append('name', name);
        if (group) form.append('key', voiceKey);
        try {
            await api('POST', '/voice/sounds', form);
            setSounds(
                await api<Sounds>('GET', `/voice/sounds?key=${voiceKey}`),
            );
            toast.success(tr('Звук додано'));
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : tr('Не вдалося'));
        }
    };

    const grid = (list: Sound[]) => (
        <div className="grid grid-cols-4 gap-1.5">
            {list.map((s) => (
                <button
                    key={String(s.id)}
                    type="button"
                    onClick={() => void playBoardSound(String(s.id))}
                    className="flex flex-col items-center gap-0.5 rounded-lg bg-white/[0.05] p-1.5 text-[11px] text-white/80 hover:bg-white/10"
                >
                    <span className="text-lg leading-none">
                        {s.emoji ?? '🔊'}
                    </span>
                    <span className="w-full truncate">{s.name}</span>
                </button>
            ))}
        </div>
    );

    if (!sounds)
        return <p className="text-xs text-white/50">{tr('Завантаження…')}</p>;

    return (
        <div className="space-y-3">
            {grid(sounds.builtin)}
            {sounds.group.length > 0 && (
                <>
                    <p className="text-[11px] tracking-wide text-white/45 uppercase">
                        {sounds.group_name}
                    </p>
                    {grid(sounds.group)}
                </>
            )}
            {sounds.mine.length > 0 && (
                <>
                    <p className="text-[11px] tracking-wide text-white/45 uppercase">
                        {tr('Мої')}
                    </p>
                    {grid(sounds.mine)}
                </>
            )}
            <div className="flex flex-wrap gap-2 text-xs">
                <label className="cursor-pointer text-white/70 underline-offset-2 hover:underline">
                    {tr('+ Свій звук')}
                    <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void upload(f, false);
                        }}
                    />
                </label>
                {sounds.can_upload_group && (
                    <label className="cursor-pointer text-white/70 underline-offset-2 hover:underline">
                        {tr('+ У набір групи')}
                        <input
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void upload(f, true);
                            }}
                        />
                    </label>
                )}
                <button
                    type="button"
                    className="ml-auto text-white/60 hover:text-white"
                    onClick={() =>
                        void saveVoiceSettings({
                            sounds_off: !settings.sounds_off,
                        })
                    }
                >
                    {settings.sounds_off
                        ? tr('Увімкнути звуки')
                        : tr('Не чути звуки')}
                </button>
            </div>
        </div>
    );
}

type Karaoke = {
    track: { title: string; artist: string } | null;
    lines: string[];
    line: number;
};

function KaraokeView({ roomId }: { roomId: number }) {
    const [data, setData] = useState<Karaoke | null>(null);
    useEffect(() => {
        let alive = true;
        const tick = async () => {
            try {
                const next = await api<Karaoke>(
                    'GET',
                    `/voice/rooms/${roomId}/karaoke`,
                );
                if (alive) setData(next);
            } catch {
                // Наступного разу.
            }
            if (alive) window.setTimeout(tick, 2000);
        };
        void tick();

        return () => {
            alive = false;
        };
    }, [roomId]);
    if (!data?.track)
        return (
            <p className="text-xs text-white/50">
                {tr('Увімкніть трек у музиці кімнати — текст з’явиться тут.')}
            </p>
        );
    if (data.lines.length === 0)
        return (
            <p className="text-xs text-white/50">
                {tr('У цього треку немає тексту.')}
            </p>
        );

    return (
        <div className="space-y-1 text-center">
            <p className="text-[11px] text-white/45">
                {data.track.artist} — {data.track.title}
            </p>
            {[-1, 0, 1].map((d) => {
                const text = data.lines[data.line + d];

                return (
                    <p
                        key={d}
                        className={cn(
                            'min-h-5 transition-all',
                            d === 0
                                ? 'text-base font-semibold text-white'
                                : 'text-sm text-white/40',
                        )}
                    >
                        {text ?? ''}
                    </p>
                );
            })}
        </div>
    );
}

function VoiceSettingsForm() {
    const s = useVoiceSettings();
    const [capture, setCapture] = useState(false);
    useEffect(() => {
        if (!capture) return;
        const onKey = (e: KeyboardEvent) => {
            e.preventDefault();
            setCapture(false);
            void saveVoiceSettings({ ptt_key: e.code });
        };
        window.addEventListener('keydown', onKey, { once: true });

        return () => window.removeEventListener('keydown', onKey);
    }, [capture]);
    const row = 'flex items-center justify-between gap-3 text-sm text-white/85';

    return (
        <div className="space-y-2.5">
            <label className={row}>
                {tr('Рація (натисни й говори)')}
                <input
                    type="checkbox"
                    checked={s.ptt}
                    onChange={(e) =>
                        void saveVoiceSettings({ ptt: e.target.checked })
                    }
                />
            </label>
            <div className={row}>
                {tr('Клавіша рації')}
                <button
                    type="button"
                    onClick={() => setCapture(true)}
                    className={cn(chip, idle)}
                >
                    {capture ? tr('Натисніть клавішу…') : s.ptt_key}
                </button>
            </div>
            <div className="grid gap-1">
                <span className="text-xs text-white/70">{tr('Шумодав')}</span>
                <NoiseSlider
                    value={s.noise ? s.noise_level : 'off'}
                    deepReady={!!s.deep_url}
                    onChange={(v) =>
                        void saveVoiceSettings(
                            v === 'off'
                                ? { noise: false }
                                : { noise: true, noise_level: v },
                        ).then(async () => {
                            const got = await applyNoiseNow();
                            if (v !== 'off' && v !== 'standard' && got !== v)
                                toast.message(
                                    tr(
                                        'Цей пристрій не тягне вибраний рівень — увімкнено слабший.',
                                    ),
                                );
                        })
                    }
                />
            </div>
            <p className="text-[11px] text-white/40">
                {tr(
                    'Рівень шумодава змінюється одразу. Гучність кожного — у списку учасників кімнати.',
                )}
            </p>
        </div>
    );
}

/** Ряд «живих» кнопок під панеллю розмови + субтитри поверх сторінки. */
export function VoiceLive() {
    useVoiceLiveSync();
    const voice = useVoice();
    const live = useVoiceLive();
    const settings = useVoiceSettings();
    const captionsPlugin = usePlugin('live_captions');
    const translatePlugin = usePlugin('voice_translate');
    const soundsPlugin = usePlugin('voice_soundboard');
    const musicPlugin = usePlugin('voice_music');
    const karaokePlugin = usePlugin('voice_karaoke');
    const podcastPlugin = usePlugin('voice_podcast');
    const [karaoke, setKaraoke] = useState(false);
    const [panel, setPanel] = useState<'sounds' | 'settings' | null>(null);
    const [, force] = useState(0);
    useEffect(() => force((n) => n + 1), [settings.ptt, live.quiet]);
    if (!live.key || voice.status !== 'connected') return null;
    const isRoom = voice.kind === 'room' && voice.roomId !== null;
    const lang = (navigator.language || 'uk').slice(0, 2);
    const ptt = pttActive();

    const startMusic = async () => {
        if (!voice.roomId) return;
        try {
            const res = await api<{ music: { url: string } }>(
                'POST',
                `/voice/rooms/${voice.roomId}/music`,
            );
            window.open(res.music.url, '_blank', 'noopener');
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : tr('Не вдалося'));
        }
    };
    const record = async () => {
        if (!voice.roomId) return;
        try {
            await api('POST', `/voice/rooms/${voice.roomId}/record`, {
                on: !live.recording,
            });
            toast.success(
                live.recording
                    ? tr('Запис зупинено — файл з’явиться в подкастах')
                    : tr('Запис почався'),
            );
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : tr('Не вдалося'));
        }
    };

    return (
        <>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {ptt && (
                    <button
                        type="button"
                        onPointerDown={() => pushToTalk(true)}
                        onPointerUp={() => pushToTalk(false)}
                        onPointerLeave={() => pushToTalk(false)}
                        className={cn(
                            chip,
                            voice.micOn ? 'bg-emerald-500/30 text-white' : idle,
                        )}
                    >
                        <Mic className="size-3.5" />
                        {live.quiet
                            ? tr('Тиха кімната · рація')
                            : tr('Рація')}{' '}
                        · {settings.ptt_key}
                    </button>
                )}
                {captionsPlugin && (
                    <button
                        type="button"
                        onClick={() => void toggleCaptions()}
                        className={cn(chip, live.captionsOn ? on : idle)}
                        aria-pressed={live.captionsOn}
                    >
                        <Captions className="size-3.5" />
                        {tr('Субтитри')}
                    </button>
                )}
                {captionsPlugin && translatePlugin && live.captionsOn && (
                    <button
                        type="button"
                        onClick={() =>
                            setTranslate(
                                live.translate
                                    ? null
                                    : lang === 'uk'
                                      ? 'en'
                                      : lang,
                            )
                        }
                        className={cn(chip, live.translate ? on : idle)}
                        title={tr('Переклад субтитрів (бета)')}
                    >
                        <Languages className="size-3.5" />
                        {live.translate
                            ? live.translate.toUpperCase()
                            : tr('Переклад')}
                    </button>
                )}
                {soundsPlugin && (
                    <button
                        type="button"
                        onClick={() =>
                            setPanel(panel === 'sounds' ? null : 'sounds')
                        }
                        className={cn(chip, panel === 'sounds' ? on : idle)}
                        aria-expanded={panel === 'sounds'}
                    >
                        <Sparkles className="size-3.5" />
                        {tr('Звуки')}
                    </button>
                )}
                {isRoom && musicPlugin && (
                    <button
                        type="button"
                        onClick={() => void startMusic()}
                        className={cn(chip, live.music ? on : idle)}
                    >
                        <Music2 className="size-3.5" />
                        {live.music?.title ?? tr('Музика')}
                    </button>
                )}
                {isRoom && karaokePlugin && live.music && (
                    <button
                        type="button"
                        onClick={() => setKaraoke((v) => !v)}
                        className={cn(chip, karaoke ? on : idle)}
                    >
                        <Radio className="size-3.5" />
                        {tr('Караоке')}
                    </button>
                )}
                {isRoom && podcastPlugin && (
                    <button
                        type="button"
                        onClick={() => void record()}
                        className={cn(
                            chip,
                            live.recording ? 'bg-rose-500/30 text-white' : idle,
                        )}
                    >
                        <Circle
                            className={cn(
                                'size-3.5',
                                live.recording && 'fill-rose-400 text-rose-400',
                            )}
                        />
                        {live.recording ? tr('Пишемо') : tr('Запис')}
                    </button>
                )}
                <button
                    type="button"
                    onClick={() =>
                        setPanel(panel === 'settings' ? null : 'settings')
                    }
                    className={cn(chip, panel === 'settings' ? on : idle)}
                    aria-label={tr('Налаштування голосу')}
                    aria-expanded={panel === 'settings'}
                >
                    <Settings2 className="size-3.5" />
                </button>
            </div>
            {panel && (
                <div className="glass mt-1.5 rounded-2xl p-3">
                    {panel === 'sounds' ? (
                        <SoundBoard voiceKey={live.key} />
                    ) : (
                        <VoiceSettingsForm />
                    )}
                </div>
            )}
            {karaoke && isRoom && voice.roomId && (
                <div className="glass mt-1.5 rounded-2xl p-3">
                    <KaraokeView roomId={voice.roomId} />
                </div>
            )}
            {live.captionsOn && live.captions.length > 0 && (
                <div
                    aria-live="polite"
                    className="pointer-events-none fixed bottom-24 left-1/2 z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 space-y-1"
                >
                    {live.captions.slice(-2).map((c) => (
                        <p
                            key={c.id}
                            className="rounded-xl bg-black/75 px-3 py-1.5 text-center text-sm text-white"
                        >
                            <span className="text-white/55">
                                {c.user.name}:{' '}
                            </span>
                            {c.text}
                        </p>
                    ))}
                </div>
            )}
        </>
    );
}
