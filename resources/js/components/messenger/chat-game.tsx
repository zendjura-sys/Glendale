import { usePage } from '@inertiajs/react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { BingoCard } from './chat-bingo';
import type { ChatGame, ChatMessage } from '@/types/messenger';

type MoveResult = { game: ChatGame; won: boolean; xp: number };

/** Міні-гра в бульбашці чату: вікторина, «вгадай гру», хрестики-нулики, бінго. */
export function GameCard({
    message,
    onChange,
}: {
    message: ChatMessage;
    onChange?: (m: ChatMessage) => void;
}) {
    const me =
        (usePage().props.auth as { user?: { id: number } } | undefined)?.user
            ?.id ?? 0;
    const [busy, setBusy] = useState(false);
    const game = message.game;
    if (!game) return null;

    const move = async (body: { option?: number; cell?: number }) => {
        setBusy(true);
        try {
            const res = await api<MoveResult>(
                'POST',
                `/messages/${message.conversation_id}/messages/${message.id}/game`,
                body,
            );
            onChange?.({ ...message, game: res.game });
            if (res.won)
                toast.success(
                    res.xp > 0
                        ? `${tr('Перемога!')} +${res.xp} XP`
                        : tr('Перемога!'),
                );
        } catch (e) {
            toast.error(
                e instanceof ApiError
                    ? e.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setBusy(false);
        }
    };

    if (game.kind === 'tictac') {
        const board = game.board ?? '---------';
        const finished = game.winner !== null && game.winner !== undefined;
        const myTurn =
            !finished &&
            ((game.turn === 'x' && game.x === me) ||
                (game.turn === 'o' &&
                    (game.o === me || (game.o === null && game.x !== me))));
        const status = finished
            ? game.winner === 'draw'
                ? tr('Нічия')
                : `${tr('Переміг')}: ${game.winner === 'x' ? game.x_name : game.o_name}`
            : myTurn
              ? tr('Ваш хід')
              : `${tr('Хід')}: ${game.turn === 'x' ? game.x_name : (game.o_name ?? tr('суперник'))}`;

        return (
            <div className="w-[210px] space-y-2">
                <p className="text-sm font-semibold">
                    ❌⭕ {tr('Хрестики-нулики')}
                </p>
                <div className="grid grid-cols-3 gap-1">
                    {board.split('').map((c, i) => (
                        <button
                            key={i}
                            type="button"
                            disabled={busy || c !== '-' || !myTurn}
                            onClick={() => void move({ cell: i })}
                            aria-label={`${tr('Клітинка')} ${i + 1}`}
                            className={cn(
                                'flex aspect-square items-center justify-center rounded-lg bg-black/25 text-2xl font-bold transition',
                                c === '-' && myTurn && 'hover:bg-white/15',
                                game.line?.includes(i) && 'bg-emerald-500/30',
                            )}
                        >
                            {c === 'x' ? '✕' : c === 'o' ? '○' : ''}
                        </button>
                    ))}
                </div>
                <p className="text-xs opacity-70">{status}</p>
            </div>
        );
    }

    if (game.kind === 'bingo')
        return <BingoCard game={game} me={me} busy={busy} onMove={move} />;

    const answered = game.answers?.some((a) => a.user_id === me) ?? false;

    return (
        <div className="w-[240px] space-y-2">
            <p className="text-sm font-semibold">
                {game.kind === 'guess'
                    ? `🎮 ${tr('Вгадай гру')}`
                    : `🧠 ${tr('Ігрова вікторина')}`}
            </p>
            {game.image && (
                <img
                    src={game.image}
                    alt=""
                    className="max-h-36 w-full rounded-lg object-cover"
                    loading="lazy"
                />
            )}
            <p className="text-sm">{game.question}</p>
            <div className="grid gap-1">
                {game.options?.map((o, i) => {
                    const right = game.done && game.answer === i;
                    const picked =
                        game.answers?.filter((a) => a.option === i) ?? [];

                    return (
                        <button
                            key={i}
                            type="button"
                            disabled={busy || game.done || answered}
                            onClick={() => void move({ option: i })}
                            className={cn(
                                'rounded-lg bg-black/25 px-2.5 py-1.5 text-left text-sm transition enabled:hover:bg-white/15',
                                right && 'bg-emerald-500/35',
                                !right && picked.length > 0 && 'bg-rose-500/25',
                            )}
                        >
                            {o}
                            {picked.length > 0 && (
                                <span className="ml-1 text-xs opacity-70">
                                    · {picked.map((p) => p.name).join(', ')}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            <p className="text-xs opacity-70">
                {game.done
                    ? game.winner_name
                        ? `🏆 ${game.winner_name}`
                        : tr('Ніхто не вгадав')
                    : answered
                      ? tr('Чекаємо інших…')
                      : tr('Перша правильна відповідь перемагає — +XP сезону')}
            </p>
        </div>
    );
}

/** Текст із власними емодзі :код: (сім'я, клан, сервер). */
export function withEmoji(
    text: string,
    emoji: Record<string, string> | null | undefined,
) {
    if (!emoji || Object.keys(emoji).length === 0) return text;
    const parts = text.split(/(:[a-z0-9_]{2,32}:)/g);

    return parts.map((part, i) => {
        const code =
            part.length > 2 && part.startsWith(':') && part.endsWith(':')
                ? part.slice(1, -1)
                : null;
        const url = code ? emoji[code] : undefined;

        return url ? (
            <img
                key={i}
                src={url}
                alt={part}
                title={part}
                className="inline-block size-6 align-text-bottom"
            />
        ) : (
            part
        );
    });
}
