import {
    AudioLines,
    BellRing,
    Flag,
    Hand,
    Headphones,
    Link2,
    Loader2,
    Lock,
    Mic,
    MicOff,
    MoreHorizontal,
    Pencil,
    Plus,
    Presentation,
    Trash2,
    UserX,
    Volume2,
} from 'lucide-react';
import { JoinSoundDialog } from '@/components/gc/join-sound';
import { ReportDialog } from '@/components/gc/report-dialog';
import { ListSkeleton, Sk } from '@/components/gc/skeletons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useRealtime } from '@/hooks/use-realtime';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
    joinVoice,
    participantVolume,
    setParticipantVolume,
    useVoice,
    useVoiceSettings,
} from '@/lib/voice';
import type { VoiceOwner } from '@/lib/voice';
import { openSoundCheck } from '@/lib/sound-check-open';
import { inviteGuest, VoiceGuests } from '@/components/gc/voice-guests';
import type { GuestRoom } from '@/components/gc/voice-guests';
import type { UserCard } from '@/types';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { usePage } from '@inertiajs/react';

type Participant = UserCard & {
    muted: boolean;
    joined_at: string;
    speaker?: boolean;
    /** Керівник кімнати: і так говорить, його не повертають у слухачі. */
    manager?: boolean;
    hand?: boolean;
    /** Власний звук входу: на нього можна поскаржитися. */
    join_sound_id?: number | null;
};

type VoiceRoom = GuestRoom & {
    name: string;
    locked: boolean;
    system: boolean;
    stage?: boolean;
    quiet?: boolean;
    join_sounds?: boolean;
    count: number;
    participants: Participant[];
};

type VoiceState = {
    enabled: boolean;
    can_manage: boolean;
    rooms: VoiceRoom[];
};

const failed = (e: unknown) =>
    toast.error(
        e instanceof ApiError ? e.message : tr('Не вдалося виконати дію'),
    );

/**
 * Голосові кімнати сім’ї чи спільноти: хто де сидить, вхід одним кліком,
 * для керівників — створення, перейменування, вимкнення мікрофона й виключення.
 */
export function VoiceRooms({
    owner,
    label,
    href,
    className,
}: {
    owner: VoiceOwner;
    label: string;
    href: string;
    className?: string;
}) {
    const voice = useVoice();
    const { auth } = usePage().props;
    const stageOn = usePlugin('voice_stage');
    const quietOn = usePlugin('voice_quiet');
    const joinSoundOn = usePlugin('voice_join_sound');
    const [joinSound, setJoinSound] = useState(false);
    const [reported, setReported] = useState<number | null>(null);
    const groupStickersOn =
        usePlugin('group_stickers') &&
        ['family', 'clan', 'server'].includes(owner.type);
    const [busy, setBusy] = useState(false);
    const [data, setData] = useState<VoiceState | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(
        () =>
            api<VoiceState>('GET', `/voice/${owner.type}/${owner.id}`)
                .then((state) => {
                    setData(state);
                    setError(null);
                })
                .catch((e: unknown) =>
                    setError(
                        e instanceof ApiError
                            ? e.message
                            : tr('Голосові кімнати зараз недоступні'),
                    ),
                ),
        [owner.type, owner.id],
    );

    useEffect(() => {
        void load();
    }, [load]);

    // Хтось зайшов чи вийшов (вебхук LiveKit) або керівник змінив кімнати.
    useRealtime(`${owner.type}.${owner.id}`, {
        'voice.changed': () => void load(),
    });
    // Власний вхід і вихід показуємо одразу, не чекаючи вебхука.
    useEffect(() => {
        if (voice.status !== 'connecting') void load();
    }, [voice.status, voice.roomId, load]);

    // Посилання-запрошення: ?voice=ID на сторінці групи — одразу заходимо в цю кімнату.
    const autoJoined = useRef(false);
    useEffect(() => {
        if (!data || autoJoined.current) return;
        const wanted = Number(
            new URLSearchParams(window.location.search).get('voice'),
        );
        const room = data.rooms.find((r) => r.id === wanted);
        if (!room) return;
        autoJoined.current = true;
        const url = new URL(window.location.href);
        url.searchParams.delete('voice');
        window.history.replaceState(window.history.state, '', url.toString());
        if (data.enabled && !room.locked)
            void joinVoice(room, owner, label, href);
    }, [data, owner, label, href]);

    if (!data) {
        // Помилку показуємо, а не ховаємо панель, — інакше незрозуміло, куди вона поділась.
        return error ? (
            <section
                className={cn('gc-solid rounded-2xl p-3 sm:p-3.5', className)}
            >
                <div className="flex items-center gap-2 text-sm text-white/55">
                    <Volume2 className="size-4 text-white/35" />
                    {error}
                </div>
            </section>
        ) : (
            <section
                className={cn('gc-solid rounded-2xl p-3 sm:p-3.5', className)}
            >
                <Sk className="mb-4 h-4 w-40" />
                <ListSkeleton rows={2} avatar="square" card={false} />
            </section>
        );
    }

    const run = async (fn: () => Promise<VoiceState>) => {
        setBusy(true);
        try {
            setData(await fn());
        } catch (e) {
            failed(e);
        } finally {
            setBusy(false);
        }
    };

    const create = () => {
        const name = prompt(tr('Назва нової кімнати'))?.trim();
        if (name)
            void run(() =>
                api('POST', `/voice/${owner.type}/${owner.id}`, { name }),
            );
    };
    const rename = (room: VoiceRoom) => {
        const name = prompt(tr('Нова назва кімнати'), room.name)?.trim();
        if (name && name !== room.name)
            void run(() => api('PATCH', `/voice/rooms/${room.id}`, { name }));
    };
    const remove = (room: VoiceRoom) => {
        if (confirm(tr('Видалити кімнату «{name}»?', { name: room.name })))
            void run(() => api('DELETE', `/voice/rooms/${room.id}`));
    };
    // Посилання на 14 днів: хто відкриє — одразу опиниться в цій кімнаті (якщо має доступ).
    const copyInvite = async (room: VoiceRoom) => {
        try {
            const { url } = await api<{ url: string }>(
                'POST',
                `/voice/rooms/${room.id}/invite-link`,
            );
            await navigator.clipboard.writeText(url);
            toast(tr('Запрошення скопійовано'));
        } catch (e) {
            failed(e);
        }
    };
    const moderate = (
        room: VoiceRoom,
        user: Participant,
        action: 'mute' | 'unmute' | 'kick' | 'speaker' | 'listener',
    ) =>
        void run(() =>
            api('POST', `/voice/rooms/${room.id}/members/${user.id}`, {
                action,
            }),
        );

    const setStage = (room: VoiceRoom, stage: boolean) =>
        void run(() => api('PATCH', `/voice/rooms/${room.id}`, { stage }));
    const setQuiet = (room: VoiceRoom, quiet: boolean) =>
        void run(() => api('PATCH', `/voice/rooms/${room.id}`, { quiet }));
    const setJoinSounds = (room: VoiceRoom, join_sounds: boolean) =>
        void run(() =>
            api('PATCH', `/voice/rooms/${room.id}`, { join_sounds }),
        );
    const toggleHand = (room: VoiceRoom, raised: boolean) =>
        void run(() => api('POST', `/voice/rooms/${room.id}/hand`, { raised }));
    const meId = auth.user?.id;

    return (
        <section className={cn('gc-solid rounded-2xl p-3 sm:p-3.5', className)}>
            <div className="mb-3 flex items-center gap-2">
                <Volume2 className="size-4 text-sky-400" />
                <h2 className="flex-1 font-display text-base font-semibold text-white">
                    {tr('Голосові кімнати')}
                </h2>
                {groupStickersOn && (
                    <a
                        href={`/stickers/group/${owner.type}/${owner.id}`}
                        className="rounded-lg px-2 py-1 text-xs text-white/55 transition hover:bg-white/10 hover:text-white"
                        title={tr('Стікери й емодзі групи')}
                    >
                        {tr('Стікери')}
                    </a>
                )}
                {auth.user && (
                    <button
                        type="button"
                        onClick={openSoundCheck}
                        aria-label={tr('Перевірити звук')}
                        title={tr('Перевірити звук')}
                        className="inline-flex size-8 items-center justify-center rounded-lg text-white/55 transition hover:bg-white/10 hover:text-white"
                    >
                        <AudioLines className="size-4" />
                    </button>
                )}
                {joinSoundOn && auth.user && (
                    <button
                        type="button"
                        onClick={() => setJoinSound(true)}
                        aria-label={tr('Мій звук входу')}
                        title={tr('Мій звук входу')}
                        className="inline-flex size-8 items-center justify-center rounded-lg text-white/55 transition hover:bg-white/10 hover:text-white"
                    >
                        <BellRing className="size-4" />
                    </button>
                )}
                {data.can_manage && (
                    <button
                        type="button"
                        onClick={create}
                        disabled={busy}
                        aria-label={tr('Нова кімната')}
                        className="inline-flex size-8 items-center justify-center rounded-lg text-white/55 transition hover:bg-white/10 hover:text-white"
                    >
                        <Plus className="size-4" />
                    </button>
                )}
            </div>

            {!data.enabled && (
                <p className="gc-solid-2 mb-3 rounded-xl px-3 py-2 text-xs text-white/45">
                    {tr(
                        'Голосовий сервер ще не підключено адміністрацією сайту.',
                    )}
                </p>
            )}

            <ul className="space-y-1">
                {data.rooms.map((room) => {
                    const here =
                        voice.kind === 'room' &&
                        voice.roomId === room.id &&
                        voice.status !== 'idle';

                    return (
                        <li key={room.id}>
                            <div
                                className={cn(
                                    'group flex items-center gap-2 rounded-xl px-2.5 py-2 transition',
                                    here
                                        ? 'bg-[var(--accent)]/15'
                                        : 'hover:bg-[var(--gc-l3)]',
                                )}
                            >
                                <button
                                    type="button"
                                    disabled={
                                        room.locked || !data.enabled || here
                                    }
                                    onClick={() =>
                                        void joinVoice(room, owner, label, href)
                                    }
                                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm text-white/80 disabled:cursor-default"
                                    title={
                                        room.locked
                                            ? tr('Закрито для вашого рангу')
                                            : here
                                              ? tr('Ви тут')
                                              : tr('Приєднатися')
                                    }
                                >
                                    {room.locked ? (
                                        <Lock className="size-4 shrink-0 text-white/35" />
                                    ) : here &&
                                      voice.status === 'connecting' ? (
                                        <Loader2 className="size-4 shrink-0 animate-spin text-white/60" />
                                    ) : (
                                        <Volume2 className="size-4 shrink-0 text-white/45" />
                                    )}
                                    <span
                                        className={cn(
                                            'truncate',
                                            here && 'font-semibold text-white',
                                            room.locked && 'text-white/45',
                                        )}
                                    >
                                        {room.name}
                                    </span>
                                    {room.stage && (
                                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                            <Presentation className="size-3" />
                                            {tr('Сцена')}
                                        </span>
                                    )}
                                    {room.quiet && (
                                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                                            {tr('Тиха')}
                                        </span>
                                    )}
                                    {room.count > 0 && (
                                        <span className="ml-auto text-xs text-white/40">
                                            {room.count}
                                        </span>
                                    )}
                                </button>
                                {!room.locked && data.enabled && (
                                    <button
                                        type="button"
                                        onClick={() => void copyInvite(room)}
                                        aria-label={tr(
                                            'Скопіювати запрошення в кімнату',
                                        )}
                                        title={tr('Запрошення в кімнату')}
                                        className="inline-flex size-7 items-center justify-center rounded-lg text-white/40 opacity-0 transition group-hover:opacity-100 hover:bg-white/10 hover:text-white focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                                    >
                                        <Link2 className="size-4" />
                                    </button>
                                )}
                                {data.can_manage && (
                                    <DropdownMenu>
                                        <DropdownMenuTrigger
                                            aria-label={tr('Дії з кімнатою')}
                                            className="inline-flex size-7 items-center justify-center rounded-lg text-white/40 opacity-0 transition group-hover:opacity-100 hover:bg-white/10 hover:text-white focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                                        >
                                            <MoreHorizontal className="size-4" />
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem
                                                onClick={() => rename(room)}
                                            >
                                                <Pencil /> {tr('Перейменувати')}
                                            </DropdownMenuItem>
                                            {room.can_invite && (
                                                <DropdownMenuItem
                                                    onClick={() =>
                                                        inviteGuest(room, load)
                                                    }
                                                >
                                                    <Link2 />{' '}
                                                    {tr('Покликати гостя')}
                                                </DropdownMenuItem>
                                            )}
                                            {stageOn && (
                                                <DropdownMenuItem
                                                    onClick={() =>
                                                        setStage(
                                                            room,
                                                            !room.stage,
                                                        )
                                                    }
                                                >
                                                    <Presentation />{' '}
                                                    {room.stage
                                                        ? tr('Вимкнути сцену')
                                                        : tr('Зробити сценою')}
                                                </DropdownMenuItem>
                                            )}
                                            {quietOn && (
                                                <DropdownMenuItem
                                                    onClick={() =>
                                                        setQuiet(
                                                            room,
                                                            !room.quiet,
                                                        )
                                                    }
                                                >
                                                    <MicOff />{' '}
                                                    {room.quiet
                                                        ? tr('Звичайна кімната')
                                                        : tr(
                                                              'Тиха кімната (лише рація)',
                                                          )}
                                                </DropdownMenuItem>
                                            )}
                                            {joinSoundOn && (
                                                <DropdownMenuItem
                                                    onClick={() =>
                                                        setJoinSounds(
                                                            room,
                                                            room.join_sounds ===
                                                                false,
                                                        )
                                                    }
                                                >
                                                    <BellRing />{' '}
                                                    {room.join_sounds === false
                                                        ? tr(
                                                              'Увімкнути звуки входу',
                                                          )
                                                        : tr(
                                                              'Вимкнути звуки входу для всіх',
                                                          )}
                                                </DropdownMenuItem>
                                            )}
                                            {!room.system && (
                                                <DropdownMenuItem
                                                    onClick={() => remove(room)}
                                                    className="text-red-400"
                                                >
                                                    <Trash2 /> {tr('Видалити')}
                                                </DropdownMenuItem>
                                            )}
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                )}
                            </div>

                            {room.stage &&
                                here &&
                                !data.can_manage &&
                                (() => {
                                    const me = room.participants.find(
                                        (p) => p.id === meId,
                                    );
                                    if (!me) return null;
                                    if (me.speaker) {
                                        return (
                                            <p className="mt-1 mb-1.5 pl-8 text-xs text-emerald-200/80">
                                                {tr('Ви на сцені.')}
                                            </p>
                                        );
                                    }

                                    return (
                                        <div className="mt-1 mb-1.5 flex items-center gap-2 pl-8 text-xs text-white/55">
                                            {tr('Ви слухач.')}
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    toggleHand(room, !me.hand)
                                                }
                                                className={cn(
                                                    'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 font-medium transition',
                                                    me.hand
                                                        ? 'bg-amber-500/20 text-amber-100'
                                                        : 'bg-white/[0.07] text-white hover:bg-white/[0.11]',
                                                )}
                                            >
                                                <Hand className="size-3.5" />
                                                {me.hand
                                                    ? tr('Опустити руку')
                                                    : tr('Підняти руку')}
                                            </button>
                                        </div>
                                    );
                                })()}
                            <VoiceGuests<VoiceState>
                                room={room}
                                speaking={voice.speaking}
                                onState={setData}
                            />
                            {room.participants.length > 0 && (
                                <ul className="mt-0.5 mb-1 space-y-0.5 pl-8">
                                    {room.participants.map((p) => {
                                        const speaking =
                                            voice.speaking.includes(`u${p.id}`);

                                        return (
                                            <li
                                                key={p.id}
                                                className="group/p flex items-center gap-2 rounded-lg px-1.5 py-1"
                                            >
                                                <span
                                                    className={cn(
                                                        'rounded-full ring-2 transition',
                                                        speaking
                                                            ? ''
                                                            : 'ring-transparent',
                                                    )}
                                                >
                                                    <UserAvatar
                                                        user={p}
                                                        size="xs"
                                                    />
                                                </span>
                                                <span className="min-w-0 flex-1 truncate text-xs text-white/70">
                                                    {p.name}
                                                </span>
                                                {voice.kind === 'room' &&
                                                    voice.roomId === room.id &&
                                                    voice.identity !==
                                                        `u${p.id}` && (
                                                        <ParticipantVolume
                                                            userId={p.id}
                                                        />
                                                    )}
                                                {p.join_sound_id &&
                                                    p.id !== meId && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setReported(
                                                                    p.join_sound_id ??
                                                                        null,
                                                                )
                                                            }
                                                            aria-label={tr(
                                                                'Поскаржитися на звук входу',
                                                            )}
                                                            title={tr(
                                                                'Поскаржитися на звук входу',
                                                            )}
                                                            className="inline-flex size-6 items-center justify-center rounded-md text-white/40 opacity-0 transition group-hover/p:opacity-100 hover:bg-white/10 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                                                        >
                                                            <Flag className="size-3.5" />
                                                        </button>
                                                    )}
                                                {room.stage && p.hand && (
                                                    <Hand
                                                        className="size-3.5 text-amber-300"
                                                        aria-label={tr(
                                                            'Підняв руку',
                                                        )}
                                                    />
                                                )}
                                                {room.stage &&
                                                    p.speaker &&
                                                    !p.muted && (
                                                        <Mic
                                                            className="size-3.5 text-emerald-300"
                                                            aria-label={tr(
                                                                'На сцені',
                                                            )}
                                                        />
                                                    )}
                                                {room.stage &&
                                                    !p.speaker &&
                                                    !p.hand && (
                                                        <Headphones
                                                            className="size-3.5 text-white/30"
                                                            aria-label={tr(
                                                                'Слухач',
                                                            )}
                                                        />
                                                    )}
                                                {p.muted && (
                                                    <MicOff
                                                        className="size-3.5 text-red-400"
                                                        aria-label={tr(
                                                            'Мікрофон вимкнено модератором',
                                                        )}
                                                    />
                                                )}
                                                {data.can_manage && (
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger
                                                            aria-label={tr(
                                                                'Модерація',
                                                            )}
                                                            className="inline-flex size-6 items-center justify-center rounded-md text-white/40 opacity-0 transition group-hover/p:opacity-100 hover:bg-white/10 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                                                        >
                                                            <MoreHorizontal className="size-3.5" />
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            {room.stage &&
                                                                !p.manager && (
                                                                    <DropdownMenuItem
                                                                        onClick={() =>
                                                                            moderate(
                                                                                room,
                                                                                p,
                                                                                p.speaker
                                                                                    ? 'listener'
                                                                                    : 'speaker',
                                                                            )
                                                                        }
                                                                    >
                                                                        <Presentation />{' '}
                                                                        {p.speaker
                                                                            ? tr(
                                                                                  'Повернути в слухачі',
                                                                              )
                                                                            : tr(
                                                                                  'Запросити на сцену',
                                                                              )}
                                                                    </DropdownMenuItem>
                                                                )}
                                                            <DropdownMenuItem
                                                                onClick={() =>
                                                                    moderate(
                                                                        room,
                                                                        p,
                                                                        p.muted
                                                                            ? 'unmute'
                                                                            : 'mute',
                                                                    )
                                                                }
                                                            >
                                                                {p.muted ? (
                                                                    <>
                                                                        <Mic />{' '}
                                                                        {tr(
                                                                            'Дозволити мікрофон',
                                                                        )}
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <MicOff />{' '}
                                                                        {tr(
                                                                            'Вимкнути мікрофон',
                                                                        )}
                                                                    </>
                                                                )}
                                                            </DropdownMenuItem>
                                                            <DropdownMenuItem
                                                                onClick={() =>
                                                                    moderate(
                                                                        room,
                                                                        p,
                                                                        'kick',
                                                                    )
                                                                }
                                                                className="text-red-400"
                                                            >
                                                                <UserX />{' '}
                                                                {tr(
                                                                    'Виключити',
                                                                )}
                                                            </DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </li>
                    );
                })}
            </ul>
            <JoinSoundDialog open={joinSound} onOpenChange={setJoinSound} />
            {reported !== null && (
                <ReportDialog
                    target={{ type: 'voice_sound', id: reported }}
                    open
                    onOpenChange={(open) => !open && setReported(null)}
                />
            )}
        </section>
    );
}

/** Гучність людини лише для себе (0–200 %, але браузер грає максимум 100 %); запам’ятовується. */
function ParticipantVolume({ userId }: { userId: number }) {
    useVoiceSettings();
    const value = participantVolume(userId);

    return (
        <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.min(100, value)}
            onChange={(e) =>
                setParticipantVolume(userId, Number(e.target.value))
            }
            aria-label={tr('Гучність учасника')}
            title={`${Math.min(100, value)}%`}
            className="h-1 w-14 cursor-pointer accent-[#6b8afd] opacity-0 transition group-hover/p:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        />
    );
}
