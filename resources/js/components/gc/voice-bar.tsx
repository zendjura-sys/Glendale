import { Link } from '@inertiajs/react';
import {
    Headphones,
    HeadphoneOff,
    Loader2,
    Mic,
    MicOff,
    MonitorUp,
    PhoneOff,
    Video,
    VideoOff,
    Volume2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { RoomBoardButton } from '@/components/gc/room-board';
import { cn } from '@/lib/utils';
import {
    leaveVoice,
    toggleCamera,
    toggleDeafen,
    toggleMic,
    toggleScreenShare,
    useVoice,
} from '@/lib/voice';
import { tr } from '@/lib/i18n';

const iconBtn =
    'inline-flex size-9 items-center justify-center rounded-xl transition';

/** Панель поточної розмови під шапкою: видно на всіх сторінках, поки ви в голосовій кімнаті. */
function useElapsed(since: number | null) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (since === null) return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);

        return () => window.clearInterval(timer);
    }, [since]);
    if (since === null) return '';
    const seconds = Math.max(0, Math.floor((now - since) / 1000));
    const m = Math.floor(seconds / 60);

    return `${m}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Панель розмови (дзвінок, голосова кімната, GameCast, ефір).
 * `docked` — у ряду з нижнім меню: меню зсувається вправо, панель стоїть ліворуч на тій самій лінії.
 * Без `docked` — під шапкою чату (повноекранний чат без нижнього меню): її кнопки лишаються вільними.
 */
export function VoiceBar({ docked = false }: { docked?: boolean }) {
    const voice = useVoice();
    const elapsed = useElapsed(voice.connectedAt);
    if (voice.status === 'idle') return null;

    return (
        <div
            className={
                docked
                    ? 'gc-dock-call'
                    : 'fixed top-[72px] right-4 left-4 z-40 sm:left-auto sm:w-[380px] md:top-[calc(var(--gc-stick)+3.75rem)]'
            }
            role="region"
            aria-label={tr('Поточна розмова')}
            // У ряду з меню: довге натискання/правий клік по панелі не відкриває перемикач режиму.
            onContextMenu={docked ? (e) => e.stopPropagation() : undefined}
            onPointerDown={docked ? (e) => e.stopPropagation() : undefined}
        >
            <div
                className={cn(
                    'flex items-center gap-2 p-2 pl-3',
                    docked
                        ? 'gc-dock-bar h-full'
                        : 'glass rounded-2xl shadow-lg',
                )}
            >
                {voice.status === 'connecting' || voice.net === 'lost' ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-white/60" />
                ) : (
                    <Volume2
                        className={cn(
                            'size-4 shrink-0',
                            voice.net === 'weak'
                                ? 'text-amber-300'
                                : 'text-emerald-300',
                        )}
                    />
                )}
                <Link href={voice.href} className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-white">
                        {voice.roomName}
                    </span>
                    <span className="block truncate text-xs text-white/45">
                        {voice.net === 'lost'
                            ? tr('Зв’язок зник, повертаємось…')
                            : voice.status === 'connecting'
                              ? tr('Підключення…')
                              : voice.net === 'weak'
                                ? voice.kind === 'broadcast'
                                    ? tr('Слабкий інтернет: якість знижено')
                                    : tr('Слабкий інтернет: лише голос')
                                : voice.kind === 'call'
                                  ? `${voice.label} · ${elapsed}`
                                  : voice.label}
                    </span>
                </Link>
                <button
                    type="button"
                    onClick={toggleMic}
                    disabled={voice.status !== 'connected'}
                    aria-label={
                        voice.micOn
                            ? tr('Вимкнути мікрофон')
                            : tr('Увімкнути мікрофон')
                    }
                    className={cn(
                        iconBtn,
                        voice.micOn
                            ? 'bg-white/[0.06] text-white hover:bg-white/10'
                            : 'bg-rose-500/15 text-rose-200 hover:bg-rose-500/25',
                    )}
                >
                    {voice.micOn ? (
                        <Mic className="size-4" />
                    ) : (
                        <MicOff className="size-4" />
                    )}
                </button>
                {/* Камера й екран — у дзвінках, LiveCast і голосових кімнатах (№235). */}
                {(voice.kind === 'call' ||
                    voice.kind === 'broadcast' ||
                    voice.kind === 'room') && (
                    <>
                        <button
                            type="button"
                            onClick={toggleCamera}
                            disabled={voice.status !== 'connected'}
                            aria-label={
                                voice.cameraOn
                                    ? tr('Вимкнути камеру')
                                    : tr('Увімкнути камеру')
                            }
                            className={cn(
                                iconBtn,
                                voice.cameraOn
                                    ? 'bg-white/[0.06] text-white hover:bg-white/10'
                                    : 'bg-rose-500/15 text-rose-200 hover:bg-rose-500/25',
                            )}
                        >
                            {voice.cameraOn ? (
                                <Video className="size-4" />
                            ) : (
                                <VideoOff className="size-4" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={toggleScreenShare}
                            disabled={voice.status !== 'connected'}
                            aria-label={
                                voice.screenShareOn
                                    ? tr('Зупинити екран')
                                    : tr('Поділитися екраном')
                            }
                            className={cn(
                                iconBtn,
                                voice.screenShareOn
                                    ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                    : 'bg-white/[0.06] text-white hover:bg-white/10',
                            )}
                        >
                            <MonitorUp className="size-4" />
                        </button>
                    </>
                )}
                <RoomBoardButton
                    className={cn(
                        iconBtn,
                        'bg-white/[0.06] text-white hover:bg-white/10',
                    )}
                />
                <button
                    type="button"
                    onClick={toggleDeafen}
                    aria-label={
                        voice.deafened
                            ? tr('Увімкнути звук')
                            : tr('Вимкнути звук')
                    }
                    className={cn(
                        iconBtn,
                        voice.deafened
                            ? 'bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                            : 'bg-white/[0.06] text-white hover:bg-white/10',
                    )}
                >
                    {voice.deafened ? (
                        <HeadphoneOff className="size-4" />
                    ) : (
                        <Headphones className="size-4" />
                    )}
                </button>
                <button
                    type="button"
                    onClick={() => void leaveVoice()}
                    aria-label={
                        voice.kind === 'call'
                            ? tr('Покласти слухавку')
                            : tr('Вийти з кімнати')
                    }
                    className={cn(
                        iconBtn,
                        'bg-rose-500 text-white hover:bg-rose-500/85',
                    )}
                >
                    <PhoneOff className="size-4" />
                </button>
            </div>
        </div>
    );
}
