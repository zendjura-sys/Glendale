import { Flame, Search, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Modal, useToast } from '@/components/kit';
import { api } from '@/lib/api';

/** Група 9 у чатах ПК-програми: міні-ігри, вогник серії, швидкі відповіді ШІ, пошук з голосовими. */

export type ChatGame = {
    kind: 'trivia' | 'guess' | 'tictac' | 'bingo';
    phrases?: string[];
    boards?: Record<number, number[]>;
    marks?: Record<number, number[]>;
    lines?: Record<number, number[]>;
    winners?: { id: number; name: string }[];
    question?: string;
    image?: string | null;
    options?: string[];
    answer?: number;
    answers?: { user_id: number; name: string; option: number; right: boolean }[];
    done?: boolean;
    winner?: number | string | null;
    winner_name?: string | null;
    board?: string;
    x?: number;
    o?: number | null;
    x_name?: string;
    o_name?: string | null;
    turn?: 'x' | 'o';
};

const site = (path: string): string => `/api/v1/site${path}`;

/** Ігрова картка в бульбашці. Перемога — XP сезону (сервер рахує ліміт на день). */
export function GameCard({ conversationId, messageId, game: initial, me }: { conversationId: number; messageId: number; game: ChatGame; me: number }) {
    const toast = useToast();
    const [game, setGame] = useState(initial);
    const [busy, setBusy] = useState(false);
    useEffect(() => setGame(initial), [initial]);

    const move = async (body: { option?: number; cell?: number }): Promise<void> => {
        setBusy(true);
        try {
            const r = await api<{ game: ChatGame; won: boolean; xp: number }>('POST', site(`/messages/${conversationId}/messages/${messageId}/game`), body);
            setGame(r.game);
            if (r.won) toast(r.xp > 0 ? `Перемога! +${r.xp} XP` : 'Перемога!');
        } catch (e) {
            toast((e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    if (game.kind === 'bingo') return <Bingo game={game} me={me} busy={busy} onMove={move} />;
    if (game.kind === 'tictac') {
        const board = (game.board ?? '---------').split('');
        const mark = game.x === me ? 'x' : game.o === me ? 'o' : game.o == null ? 'o' : null;
        const status = game.winner === 'draw' ? 'Нічия' : game.winner ? `Переміг ${game.winner === 'x' ? game.x_name : game.o_name}` : game.turn === mark ? 'Ваш хід' : 'Хід суперника';
        return (
            <div className="w-44">
                <p className="mb-1 font-semibold">Хрестики-нулики</p>
                <div className="grid grid-cols-3 gap-1">
                    {board.map((cell, i) => (
                        <button
                            key={i}
                            type="button"
                            disabled={busy || !!game.winner || cell !== '-' || !mark || game.turn !== mark}
                            onClick={() => void move({ cell: i })}
                            className="grid aspect-square place-items-center rounded-lg bg-white/10 text-xl font-extrabold enabled:hover:bg-white/20"
                        >
                            <span className={cell === 'x' ? 'text-gc-accent' : 'text-rose-300'}>{cell === '-' ? '' : cell.toUpperCase()}</span>
                        </button>
                    ))}
                </div>
                <p className="mt-1 text-xs text-white/70">{status}</p>
            </div>
        );
    }
    const mine = game.answers?.find((a) => a.user_id === me);
    return (
        <div className="w-64">
            <p className="text-xs font-semibold text-white/70">{game.kind === 'guess' ? 'Вгадай гру' : 'Вікторина'}</p>
            {game.image && <img src={game.image} alt="" className="my-1.5 h-28 w-full rounded-lg object-cover" />}
            <p className="mb-1.5 font-medium">{game.question}</p>
            {game.options?.map((o, i) => (
                <button
                    key={i}
                    type="button"
                    disabled={busy || game.done || !!mine}
                    onClick={() => void move({ option: i })}
                    className={`mb-1 block w-full rounded-lg px-2.5 py-1.5 text-left text-sm ${game.done && game.answer === i ? 'bg-emerald-500/30' : mine?.option === i ? 'bg-white/20' : 'bg-white/10 enabled:hover:bg-white/15'}`}
                >
                    {o}
                </button>
            ))}
            {game.done && <p className="text-xs text-white/70">{game.winner_name ? `Переміг ${game.winner_name}` : 'Ніхто не вгадав'}</p>}
        </div>
    );
}

/** Текст з емодзі групи `:код:` → картинка. */
export function EmojiText({ text, emoji }: { text: string; emoji?: Record<string, string> | null }) {
    if (!emoji || Object.keys(emoji).length === 0) return <>{text}</>;
    return (
        <>
            {text.split(/(:[a-z0-9_]{2,32}:)/g).map((part, i) => {
                const url = emoji[part.slice(1, -1)];
                return url && part.startsWith(':') ? <img key={i} src={url} alt={part} className="inline h-6 w-6 align-middle" /> : <span key={i}>{part}</span>;
            })}
        </>
    );
}

export function StreakFlame({ conversationId }: { conversationId: number }) {
    const [s, setS] = useState<{ count: number; best: number; at_risk: boolean } | null>(null);
    useEffect(() => {
        void api<{ streak: { count: number; best: number; at_risk: boolean } | null }>('GET', site(`/messages/${conversationId}/streak`)).then((d) => setS(d.streak), () => setS(null));
    }, [conversationId]);
    if (!s || s.count < 1) return null;
    return (
        <span title={s.at_risk ? 'Напишіть сьогодні, щоб не втратити серію' : `Серія: ${s.count} дн. поспіль (рекорд ${s.best})`} className={`flex items-center gap-0.5 text-sm font-extrabold ${s.at_risk ? 'text-white/65' : 'text-orange-400'}`}>
            <Flame size={16} /> {s.count}
        </span>
    );
}

export function SmartReplies({ conversationId, lastId, onPick }: { conversationId: number; lastId: number; onPick: (text: string) => void }) {
    const [replies, setReplies] = useState<string[]>([]);
    useEffect(() => {
        if (!lastId) return;
        let live = true;
        void api<{ replies: string[] }>('GET', site(`/messages/${conversationId}/replies`)).then((d) => live && setReplies(d.replies), () => undefined);
        return () => {
            live = false;
        };
    }, [conversationId, lastId]);
    if (replies.length === 0) return null;
    return (
        <div className="mb-2 flex flex-wrap gap-1.5">
            {replies.map((r) => (
                <button key={r} type="button" onClick={() => (setReplies([]), onPick(r))} className="flex items-center gap-1 rounded-full bg-white/[0.07] px-3 py-1 text-xs hover:bg-white/15">
                    <Sparkles size={12} className="text-gc-accent" /> {r}
                </button>
            ))}
        </div>
    );
}

type Found = { id: number; body: string | null; user: { name: string } | null; created_at: string; attachments: { type: string }[] };

export function ChatSearch({ conversationId, onClose }: { conversationId: number; onClose: () => void }) {
    const [q, setQ] = useState('');
    const [found, setFound] = useState<Found[]>([]);
    useEffect(() => {
        const term = q.trim();
        if (term.length < 2) return setFound([]);
        const t = window.setTimeout(() => void api<{ messages: Found[] }>('GET', site(`/messages/${conversationId}/search?q=${encodeURIComponent(term)}`)).then((d) => setFound(d.messages), () => setFound([])), 350);
        return () => window.clearTimeout(t);
    }, [q, conversationId]);
    return (
        <Modal title="Пошук у чаті" onClose={onClose}>
            <label className="flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2">
                <Search size={15} className="text-white/65" />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Слово з повідомлення чи голосового" className="flex-1 bg-transparent text-sm outline-none" />
            </label>
            <div className="mt-2 max-h-80 space-y-1 overflow-y-auto">
                {found.map((m) => (
                    <div key={m.id} className="rounded-lg bg-white/[0.04] px-3 py-2 text-sm">
                        <p className="line-clamp-2">{m.body ?? (m.attachments.some((a) => a.type === 'voice') ? 'Голосове' : '')}</p>
                        <p className="text-[11px] text-white/65">
                            {m.user?.name} · {new Date(m.created_at).toLocaleString('uk-UA')}
                        </p>
                    </div>
                ))}
                {q.trim().length >= 2 && found.length === 0 && <p className="p-3 text-center text-sm text-white/65">Нічого не знайдено</p>}
            </div>
        </Modal>
    );
}

/** Бінго вечора: у бульбашці — підсумок, поле 4×4 — у вікні. Клітинку зараховано, коли підтвердили двоє. */
function Bingo({ game, me, busy, onMove }: { game: ChatGame; me: number; busy: boolean; onMove: (body: { cell?: number }) => Promise<void> }) {
    const [open, setOpen] = useState(false);
    const phrases = game.phrases ?? [];
    const board = game.boards?.[me];
    const marks = (i: number): number[] => game.marks?.[i] ?? [];
    const ready = (i: number): boolean => marks(i).length >= 2;
    const waiting = game.done ? [] : phrases.map((_, i) => i).filter((i) => marks(i).length > 0 && !ready(i) && !marks(i).includes(me));
    return (
        <div className="w-60">
            <p className="font-semibold">Бінго вечора</p>
            <p className="mb-2 text-xs text-white/70">
                {game.done ? `🏆 ${(game.winners ?? []).map((w) => w.name).join(', ')}` : `У грі: ${Object.keys(game.boards ?? {}).length} · сталося: ${phrases.filter((_, i) => ready(i)).length} з ${phrases.length}`}
            </p>
            {(board || !game.done) && (
                <Button
                    disabled={busy}
                    onClick={() => {
                        setOpen(true);
                        if (!board) void onMove({});
                    }}
                >
                    {!board ? 'Взяти картку' : waiting.length > 0 ? `Поле · підтвердіть ${waiting.length}` : 'Відкрити поле'}
                </Button>
            )}
            {open && board && (
                <Modal title="Бінго вечора" onClose={() => setOpen(false)}>
                    <p className="mb-3 text-sm text-white/70">{game.done ? 'Гру завершено.' : 'Сталося — натисніть клітинку. Коли підтвердить ще хтось, вона зарахується. Чотири в ряд — перемога.'}</p>
                    <div className="grid grid-cols-4 gap-1.5">
                        {board.map((phrase, cell) => (
                            <button
                                key={cell}
                                type="button"
                                disabled={busy || game.done || ready(phrase)}
                                aria-pressed={ready(phrase) || marks(phrase).includes(me)}
                                onClick={() => void onMove({ cell: phrase })}
                                className={`flex aspect-square flex-col items-center justify-center rounded-lg p-1 text-center text-xs leading-tight [overflow-wrap:anywhere] ${game.lines?.[me]?.includes(cell) ? 'bg-gc-accent text-white' : ready(phrase) ? 'bg-white text-black' : 'bg-white/10 enabled:hover:bg-white/20'}`}
                            >
                                {phrases[phrase]}
                                {!ready(phrase) && marks(phrase).length > 0 && <span className="mt-1 text-[10px] font-semibold">{marks(phrase).includes(me) ? 'чекає ще 1' : 'сталося?'}</span>}
                            </button>
                        ))}
                    </div>
                    {waiting.map((i) => (
                        <div key={i} className="mt-2 flex items-center gap-3 text-sm">
                            <span className="min-w-0 flex-1">{phrases[i]}</span>
                            <Button disabled={busy} onClick={() => void onMove({ cell: i })}>
                                Так, було
                            </Button>
                        </div>
                    ))}
                </Modal>
            )}
        </div>
    );
}

export function GamePicker({ conversationId, onSent, onClose }: { conversationId: number; onSent: () => void; onClose: () => void }) {
    const toast = useToast();
    const start = async (kind: ChatGame['kind'], set?: string): Promise<void> => {
        try {
            await api('POST', site(`/messages/${conversationId}/games`), { kind, set });
            onSent();
            onClose();
        } catch (e) {
            toast((e as Error).message);
        }
    };
    return (
        <Modal title="Міні-гра" onClose={onClose}>
            <div className="grid gap-2">
                <Button onClick={() => void start('trivia')}>Вікторина</Button>
                <Button onClick={() => void start('guess')}>Вгадай гру</Button>
                <Button onClick={() => void start('tictac')}>Хрестики-нулики</Button>
                <Button onClick={() => void start('bingo', 'friends')}>Бінго: друзі</Button>
                <Button onClick={() => void start('bingo', 'family')}>Бінго: сім’я чи клан</Button>
                <Button onClick={() => void start('bingo', 'stream')}>Бінго: ефір</Button>
            </div>
        </Modal>
    );
}
