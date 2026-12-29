import { Head, Link } from '@inertiajs/react';
import { Headphones, Loader2, Mic, MicOff, PhoneOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LogoMark } from '@/components/gc/logo';
import { clockTime } from '@/lib/format';
import { solveHumanCheck } from '@/lib/human-check';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
    joinGuestVoice,
    leaveVoice,
    pushToTalk,
    toggleDeafen,
    toggleMic,
    useVoice,
    voicePeople,
} from '@/lib/voice';

type Props = {
    token: string;
    room: {
        name: string;
        place: string | null;
        host: string | null;
        stage: boolean;
        quiet: boolean;
        expires_at: string;
    } | null;
    refusal: string | null;
};

const button =
    'inline-flex h-12 items-center justify-center gap-2 rounded-control px-4 font-semibold disabled:opacity-50';

/** Гість у голосовій: ім’я — і розмова. Ні чату, ні профілів, ні інших кімнат. */
export default function VoiceGuest({ token, room, refusal }: Props) {
    const voice = useVoice();
    const [name, setName] = useState('');
    const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
    const [talked, setTalked] = useState(false);
    const on = voice.status === 'connected';

    useEffect(() => {
        if (!on) return;
        const read = () => setPeople(voicePeople());
        read();
        const timer = window.setInterval(read, 1500);

        return () => window.clearInterval(timer);
    }, [on]);
    useEffect(() => () => void leaveVoice(), []);

    const enter = () =>
        void joinGuestVoice(
            token,
            name,
            room?.name ?? '',
            Boolean(room?.quiet),
            solveHumanCheck,
        ).then((ok) => ok && setTalked(true));

    return (
        <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-4">
            <Head title={tr('Голосова кімната')}>
                <meta name="robots" content="noindex" />
            </Head>
            <LogoMark className="mx-auto size-12" />
            <section className="gc-solid space-y-4 rounded-2xl p-6 text-center">
                <h1 className="font-display text-2xl font-bold">
                    {room?.name ?? tr('Сюди не зайти')}
                </h1>
                {!room ? (
                    <p className="text-(--gc-text-2)">{refusal}</p>
                ) : on ? (
                    <>
                        <ul className="space-y-1 text-left">
                            {people.map((p) => (
                                <li
                                    key={p.id}
                                    className={cn(
                                        'flex min-h-10 items-center gap-2 rounded-xl px-3',
                                        voice.speaking.includes(p.id) &&
                                            'gc-solid-2 font-semibold',
                                    )}
                                >
                                    <Mic
                                        className={cn(
                                            'size-4 shrink-0',
                                            !voice.speaking.includes(p.id) &&
                                                'opacity-30',
                                        )}
                                    />
                                    <span className="truncate">{p.name}</span>
                                    {p.id === voice.identity && (
                                        <span className="text-sm text-(--gc-text-2)">
                                            {tr('це ви')}
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ul>
                        <div className="grid grid-cols-3 gap-2">
                            {room.quiet ? (
                                <button
                                    type="button"
                                    onPointerDown={() => pushToTalk(true)}
                                    onPointerUp={() => pushToTalk(false)}
                                    onPointerLeave={() => pushToTalk(false)}
                                    onPointerCancel={() => pushToTalk(false)}
                                    disabled={voice.micBlocked}
                                    aria-label={tr('Затисніть і говоріть')}
                                    className={cn(
                                        button,
                                        'touch-none',
                                        voice.micOn
                                            ? 'bg-primary text-white'
                                            : 'gc-solid-2',
                                    )}
                                >
                                    <Mic className="size-5" />
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={toggleMic}
                                    disabled={voice.micBlocked}
                                    aria-pressed={voice.micOn}
                                    aria-label={tr('Мікрофон')}
                                    className={cn(
                                        button,
                                        voice.micOn
                                            ? 'bg-primary text-white'
                                            : 'gc-solid-2',
                                    )}
                                >
                                    {voice.micOn ? (
                                        <Mic className="size-5" />
                                    ) : (
                                        <MicOff className="size-5" />
                                    )}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={toggleDeafen}
                                aria-pressed={voice.deafened}
                                aria-label={tr('Не чути нікого')}
                                className={cn(
                                    button,
                                    voice.deafened
                                        ? 'bg-(--gc-text) text-(--gc-l1)'
                                        : 'gc-solid-2',
                                )}
                            >
                                <Headphones className="size-5" />
                            </button>
                            <button
                                type="button"
                                onClick={() => void leaveVoice()}
                                aria-label={tr('Вийти з розмови')}
                                className={cn(button, 'bg-red-600 text-white')}
                            >
                                <PhoneOff className="size-5" />
                            </button>
                        </div>
                        <p className="text-sm text-(--gc-text-2)">
                            {room.stage
                                ? tr('Тут сцена: гості лише слухають.')
                                : room.quiet
                                  ? tr(
                                        'Тиха кімната: тримайте кнопку мікрофона, поки говорите.',
                                    )
                                  : tr('Розмова для гостей — до {time}.', {
                                        time: clockTime(room.expires_at),
                                    })}
                        </p>
                    </>
                ) : (
                    <form
                        className="space-y-3 text-left"
                        onSubmit={(e) => {
                            e.preventDefault();
                            enter();
                        }}
                    >
                        <p className="text-center text-(--gc-text-2)">
                            {refusal ??
                                (talked
                                    ? tr('Розмову завершено. Дякуємо!')
                                    : [room.place, room.host]
                                          .filter(Boolean)
                                          .join(' · '))}
                        </p>
                        <label className="block space-y-1 text-sm">
                            <span>{tr('Як вас називати')}</span>
                            <input
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                minLength={2}
                                maxLength={24}
                                required
                                autoComplete="nickname"
                                className="input-glass h-12 w-full rounded-xl px-3 text-base"
                            />
                        </label>
                        <button
                            type="submit"
                            disabled={
                                voice.status === 'connecting' ||
                                name.trim().length < 2
                            }
                            className={cn(
                                button,
                                'w-full bg-primary text-white',
                            )}
                        >
                            {voice.status === 'connecting' && (
                                <Loader2 className="size-4 animate-spin" />
                            )}
                            {talked
                                ? tr('Зайти знову')
                                : tr('Зайти й говорити')}
                        </button>
                        <p className="text-center text-xs text-(--gc-text-2)">
                            {tr(
                                'Акаунт не потрібен. Решта побачать ваше ім’я з позначкою «Гість».',
                            )}
                        </p>
                    </form>
                )}
            </section>
            {!on && (
                <Link
                    href="/register"
                    className={cn(
                        button,
                        talked ? 'bg-(--gc-text) text-(--gc-l1)' : 'gc-solid',
                    )}
                >
                    {tr('Створити акаунт')}
                </Link>
            )}
        </main>
    );
}
