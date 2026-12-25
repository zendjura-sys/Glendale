import { Link } from '@inertiajs/react';
import {
    Captions,
    Download,
    File as FileIcon,
    FileArchive,
    FileAudio,
    FileCode,
    FileSpreadsheet,
    FileText,
    FileVideo,
    Eye,
    MessageCircle,
    Pause,
    Play,
    UserRound,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { UserAvatar } from '@/components/gc/user-avatar';
import { VerifiedBadge } from '@/components/gc/verified-badge';
import { formatBytes, formatDuration } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ChatAttachment, ContactCard } from '@/types';
import { tr } from '@/lib/i18n';
import { api } from '@/lib/api';
import { toast } from 'sonner';

let playing: HTMLAudioElement | null = null;

const SPEEDS = [1, 1.5, 2] as const;
const SPEED_KEY = 'gc-voice-speed';

/** Остання вибрана швидкість голосових — одна для всіх чатів. */
function savedSpeed(): (typeof SPEEDS)[number] {
    try {
        const value = Number(localStorage.getItem(SPEED_KEY));

        return SPEEDS.find((speed) => speed === value) ?? 1;
    } catch {
        return 1;
    }
}

/** Дослухали голосове — вмикаємо наступне нижче в чаті. */
function playNextVoice(box: HTMLElement | null): void {
    const all = [
        ...document.querySelectorAll<HTMLElement>('[data-voice-play]'),
    ];
    const index = all.findIndex((button) => box?.contains(button));
    if (index >= 0) all[index + 1]?.click();
}

export function VoicePlayer({
    attachment,
    own,
    transcribeUrl,
}: {
    attachment: ChatAttachment;
    own: boolean;
    /** Адреса розшифровки (плагін voice_transcripts); без неї кнопки «Текст» немає. */
    transcribeUrl?: string | null;
}) {
    const [transcript, setTranscript] = useState<string | null>(
        attachment.transcript ?? null,
    );
    const [transcribing, setTranscribing] = useState(false);
    const [showText, setShowText] = useState(false);
    const transcribe = () => {
        if (transcript !== null) {
            setShowText((v) => !v);
            return;
        }
        if (!transcribeUrl) return;
        setTranscribing(true);
        api<{ text: string }>('POST', transcribeUrl)
            .then((d) => {
                setTranscript(d.text);
                setShowText(true);
            })
            .catch((e: unknown) =>
                toast.error(
                    e instanceof Error
                        ? e.message
                        : tr('Не вдалося розшифрувати.'),
                ),
            )
            .finally(() => setTranscribing(false));
    };
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [isPlaying, setPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [current, setCurrent] = useState(0);
    const [speed, setSpeed] = useState(savedSpeed);
    const box = useRef<HTMLDivElement>(null);
    const duration = attachment.duration ?? 0;
    const bars = attachment.waveform?.length
        ? attachment.waveform
        : Array.from({ length: 40 }, (_, i) => 20 + ((i * 37) % 60));

    useEffect(() => {
        const audio = new Audio(attachment.url);
        audio.preload = 'metadata';
        audioRef.current = audio;

        const onTime = () => {
            const total =
                Number.isFinite(audio.duration) && audio.duration > 0
                    ? audio.duration
                    : duration;
            setCurrent(audio.currentTime);
            setProgress(total ? Math.min(1, audio.currentTime / total) : 0);
        };
        const onEnd = () => {
            setPlaying(false);
            setProgress(0);
            setCurrent(0);
            playNextVoice(box.current);
        };
        const onPause = () => setPlaying(false);
        const onPlay = () => setPlaying(true);

        audio.addEventListener('timeupdate', onTime);
        audio.addEventListener('ended', onEnd);
        audio.addEventListener('pause', onPause);
        audio.addEventListener('play', onPlay);

        return () => {
            audio.pause();
            audio.removeEventListener('timeupdate', onTime);
            audio.removeEventListener('ended', onEnd);
            audio.removeEventListener('pause', onPause);
            audio.removeEventListener('play', onPlay);
            if (playing === audio) playing = null;
        };
    }, [attachment.url, duration]);

    const toggle = () => {
        const audio = audioRef.current;
        if (!audio) return;
        if (audio.paused) {
            if (playing && playing !== audio) playing.pause();
            playing = audio;
            // Швидкість могли змінити на іншому голосовому.
            const now = savedSpeed();
            setSpeed(now);
            audio.playbackRate = now;
            void audio.play();
        } else {
            audio.pause();
        }
    };

    const seekTo = (value: number) => {
        const audio = audioRef.current;
        if (!audio) return;
        const ratio = Math.min(1, Math.max(0, value));
        const total =
            Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : duration;
        audio.currentTime = ratio * total;
        setProgress(ratio);
    };

    const seek = (event: PointerEvent<HTMLDivElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        seekTo((event.clientX - rect.left) / rect.width);
        if (audioRef.current?.paused) toggle();
    };

    /** Стрілки перемотують на 5 %, Home і End — на початок і кінець. */
    const seekByKey = (event: KeyboardEvent<HTMLDivElement>) => {
        const to: Record<string, number> = {
            ArrowLeft: progress - 0.05,
            ArrowDown: progress - 0.05,
            ArrowRight: progress + 0.05,
            ArrowUp: progress + 0.05,
            Home: 0,
            End: 1,
        };
        if (!(event.key in to)) return;
        event.preventDefault();
        seekTo(to[event.key]);
    };

    const cycleSpeed = () => {
        const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
        setSpeed(next);
        try {
            localStorage.setItem(SPEED_KEY, String(next));
        } catch {
            // Приватний режим: швидкість діє лише зараз.
        }
        if (audioRef.current) audioRef.current.playbackRate = next;
    };

    return (
        <div
            ref={box}
            className="flex w-[min(280px,62vw)] items-center gap-2.5 py-0.5"
        >
            <button
                type="button"
                data-voice-play
                onClick={toggle}
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-full transition hover:scale-105',
                    own ? 'bg-white text-[#1d6fe0]' : 'bg-sky-500 text-white',
                )}
                aria-label={isPlaying ? tr('Пауза') : tr('Відтворити')}
            >
                {isPlaying ? (
                    <Pause className="size-[18px] fill-current" />
                ) : (
                    <Play className="ml-0.5 size-[18px] fill-current" />
                )}
            </button>
            <div className="min-w-0 flex-1">
                <div
                    role="slider"
                    tabIndex={0}
                    aria-label={tr('Позиція відтворення')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(progress * 100)}
                    onPointerDown={seek}
                    onKeyDown={seekByKey}
                    className="flex h-7 cursor-pointer items-center gap-[2px]"
                >
                    {bars.map((value, index) => {
                        const active = index / bars.length < progress;

                        return (
                            <span
                                key={index}
                                className={cn(
                                    'w-[3px] min-w-[2px] flex-1 rounded-full transition-colors',
                                    own
                                        ? active
                                            ? 'bg-white'
                                            : 'bg-white/40'
                                        : active
                                          ? 'bg-sky-400'
                                          : 'bg-white/25',
                                )}
                                style={{
                                    height: `${Math.max(12, value)}%`,
                                }}
                            />
                        );
                    })}
                </div>
                <div
                    className={cn(
                        'mt-0.5 flex items-center gap-2 text-xs',
                        own ? 'text-white/75' : 'text-white/45',
                    )}
                >
                    <span className="tabular-nums">
                        {formatDuration(
                            isPlaying || current > 0 ? current : duration,
                        )}
                    </span>
                    <button
                        type="button"
                        onClick={cycleSpeed}
                        aria-label={tr('Швидкість: {n}×', { n: speed })}
                        className={cn(
                            'min-h-6 min-w-7 rounded-md px-1.5 text-xs font-bold transition',
                            own
                                ? 'bg-white/15 hover:bg-white/25'
                                : 'bg-white/[0.07] hover:bg-white/15',
                        )}
                    >
                        {speed}×
                    </button>
                    {(transcribeUrl || transcript !== null) && (
                        <button
                            type="button"
                            onClick={transcribe}
                            disabled={transcribing}
                            aria-expanded={showText}
                            className={cn(
                                'inline-flex min-h-6 items-center gap-1 rounded-md px-1.5 text-xs font-semibold transition disabled:opacity-60',
                                own
                                    ? 'bg-white/15 hover:bg-white/25'
                                    : 'bg-white/[0.07] hover:bg-white/15',
                            )}
                        >
                            <Captions className="size-3.5" />
                            {transcribing ? tr('Розпізнаємо…') : tr('Текст')}
                        </button>
                    )}
                </div>
                {showText && transcript !== null && (
                    <p
                        className={cn(
                            'mt-1.5 text-sm leading-snug whitespace-pre-wrap',
                            own ? 'text-white/90' : 'text-white/80',
                        )}
                    >
                        {transcript || tr('Слів не розпізнано.')}
                    </p>
                )}
            </div>
        </div>
    );
}

function fileVisual(name: string | null | undefined, mime?: string | null) {
    const ext = (name?.split('.').pop() ?? '').toLowerCase();

    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
        return { icon: FileArchive, tone: 'from-amber-400 to-orange-500' };
    }
    if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) {
        return { icon: FileSpreadsheet, tone: 'from-emerald-400 to-teal-500' };
    }
    if (mime?.startsWith('audio/')) {
        return { icon: FileAudio, tone: 'from-gc-pink to-gc-purple' };
    }
    if (mime?.startsWith('video/')) {
        return { icon: FileVideo, tone: 'from-red-400 to-gc-pink' };
    }
    if (['js', 'ts', 'php', 'json', 'html', 'css', 'py', 'cs'].includes(ext)) {
        return { icon: FileCode, tone: 'from-gc-cyan to-gc-blue' };
    }
    if (['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt', 'md'].includes(ext)) {
        return { icon: FileText, tone: 'from-gc-blue to-gc-indigo' };
    }

    return { icon: FileIcon, tone: 'from-slate-400 to-slate-600' };
}

export function FileAttachment({
    attachment,
    own,
    onPreview,
}: {
    attachment: ChatAttachment;
    own: boolean;
    onPreview?: (attachment: ChatAttachment) => void;
}) {
    const { icon: Icon, tone } = fileVisual(attachment.name, attachment.mime);
    const ext = attachment.name?.split('.').pop()?.toUpperCase();
    const card = (
        <a
            href={attachment.url}
            download={attachment.name ?? true}
            className={cn(
                'group/file flex w-[min(300px,62vw)] items-center gap-3 rounded-[14px] p-2 transition',
                own ? 'hover:bg-white/10' : 'hover:bg-[var(--gc-l3)]',
            )}
        >
            <span
                className={cn(
                    'relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white',
                    tone,
                )}
            >
                <Icon className="size-5 transition group-hover/file:opacity-0" />
                <Download className="absolute size-5 opacity-0 transition group-hover/file:opacity-100" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">
                    {attachment.name ?? tr('Файл')}
                </span>
                <span
                    className={cn(
                        'block text-xs',
                        own ? 'text-white/70' : 'text-white/45',
                    )}
                >
                    {formatBytes(attachment.size)}
                    {ext && ` · ${ext}`}
                </span>
            </span>
        </a>
    );

    if (!attachment.preview || !onPreview) return card;

    // Документ, який можна відкрити тут: кнопка «Переглянути» поруч із карткою.
    return (
        <div className="flex items-center gap-1">
            {card}
            <button
                type="button"
                onClick={(event) => {
                    event.stopPropagation();
                    onPreview(attachment);
                }}
                aria-label={tr('Переглянути')}
                title={tr('Переглянути')}
                className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-xl transition',
                    own
                        ? 'text-white/80 hover:bg-white/15'
                        : 'text-white/55 hover:bg-[var(--gc-l3)] hover:text-white',
                )}
            >
                <Eye className="size-4" />
            </button>
        </div>
    );
}

export function ContactAttachment({
    contact,
    own,
}: {
    contact: ContactCard | null | undefined;
    own: boolean;
}) {
    if (!contact) {
        return (
            <div className="flex w-[min(260px,62vw)] items-center gap-3 py-1 text-sm opacity-70">
                <span className="flex size-11 items-center justify-center rounded-full bg-white/10">
                    <UserRound className="size-5" />
                </span>
                {tr('Акаунт видалено')}
            </div>
        );
    }

    return (
        <div className="w-[min(260px,62vw)] py-0.5">
            <div className="flex items-center gap-3">
                <UserAvatar user={contact} size="md" />
                <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 truncate text-[14.5px] font-semibold">
                        {contact.name}
                        {contact.is_verified && (
                            <VerifiedBadge kind={contact.verified_kind} />
                        )}
                    </span>
                    <span
                        className={cn(
                            'block truncate text-xs',
                            own ? 'text-white/70' : 'text-white/45',
                        )}
                    >
                        @{contact.username}
                    </span>
                </span>
            </div>
            <div
                className={cn(
                    'mt-2.5 grid grid-cols-2 gap-1.5 pt-2',
                    own ? '' : '',
                )}
            >
                <Link
                    href={`/${contact.username}`}
                    className={cn(
                        'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition',
                        own
                            ? 'bg-white/15 hover:bg-white/25'
                            : 'gc-solid-2 hover:bg-white/10',
                    )}
                >
                    <UserRound className="size-3.5" /> {tr('Профіль')}
                </Link>
                <Link
                    href={`/messages/with/${contact.username}`}
                    className={cn(
                        'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition',
                        own
                            ? 'bg-white/15 hover:bg-white/25'
                            : 'bg-(--gc-l3) text-(--gc-text) hover:brightness-95',
                    )}
                >
                    <MessageCircle className="size-3.5" /> {tr('Написати')}
                </Link>
            </div>
        </div>
    );
}
