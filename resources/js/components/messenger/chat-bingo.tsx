import { Grid3x3 } from 'lucide-react';
import { useState } from 'react';
import { btnGhost, btnPrimary } from '@/components/families/ui';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChatGame } from '@/types/messenger';

/** Скільки людей має підтвердити клітинку й скільки фраз вміщає гра (як на сервері, `ChatBingo`). */
const CONFIRM = 2;
const MIN = 16;
const MAX = 20;

type Set = 'friends' | 'family' | 'stream' | 'own';

/** Бульбашка чату: коротко, як іде гра, і кнопка на повне поле — 16 фраз у вузьку бульбашку не влізуть. */
export function BingoCard({
    game,
    me,
    busy,
    onMove,
}: {
    game: ChatGame;
    me: number;
    busy: boolean;
    onMove: (body: { cell?: number }) => Promise<void>;
}) {
    const [open, setOpen] = useState(false);
    const phrases = game.phrases ?? [];
    const marks = (i: number) => game.marks?.[i] ?? [];
    const ready = (i: number) => marks(i).length >= CONFIRM;
    const board = game.boards?.[me];
    const line = game.lines?.[me] ?? [];
    // Чужа позначка, яку можна підтвердити, навіть коли цієї фрази немає на моєму полі.
    const waiting = game.done
        ? []
        : phrases
              .map((_, i) => i)
              .filter(
                  (i) =>
                      marks(i).length > 0 &&
                      !ready(i) &&
                      !marks(i).includes(me),
              );

    return (
        <div className="w-[240px] space-y-2.5">
            <p className="text-sm font-semibold">{tr('Бінго вечора')}</p>
            <p className="text-xs opacity-70">
                {game.done
                    ? `🏆 ${(game.winners ?? []).map((w) => w.name).join(', ')}`
                    : tr('У грі: {n} · сталося: {m} з {k}', {
                          n: Object.keys(game.boards ?? {}).length,
                          m: phrases.filter((_, i) => ready(i)).length,
                          k: phrases.length,
                      })}
            </p>
            {(board || !game.done) && (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                        setOpen(true);
                        if (!board) void onMove({});
                    }}
                    className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-black/20 px-3 text-sm font-semibold transition hover:bg-black/30"
                >
                    <Grid3x3 className="size-4" />
                    {!board
                        ? tr('Взяти картку')
                        : waiting.length > 0
                          ? tr('Поле · підтвердіть {n}', {
                                n: waiting.length,
                            })
                          : tr('Відкрити поле')}
                </button>
            )}

            <Dialog open={open && !!board} onOpenChange={setOpen}>
                <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[540px]">
                    <DialogTitle>{tr('Бінго вечора')}</DialogTitle>
                    <DialogDescription>
                        {game.done
                            ? tr('Гру завершено.')
                            : tr(
                                  'Сталося — натисніть клітинку. Коли підтвердить ще хтось, вона зарахується. Чотири в ряд — перемога.',
                              )}
                    </DialogDescription>
                    <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                        {board?.map((phrase, cell) => {
                            const mine = marks(phrase).includes(me);
                            const done = ready(phrase);

                            return (
                                <button
                                    key={cell}
                                    type="button"
                                    disabled={busy || game.done || done}
                                    aria-pressed={mine || done}
                                    onClick={() =>
                                        void onMove({ cell: phrase })
                                    }
                                    className={cn(
                                        'relative flex aspect-square flex-col items-center justify-center rounded-xl bg-[var(--gc-l2)] p-1 text-center text-[11px] leading-tight font-medium [overflow-wrap:anywhere] text-[var(--gc-text)] transition enabled:hover:bg-[var(--gc-l3)] sm:p-2 sm:text-[13px]',
                                        done && 'gc-on',
                                        line.includes(cell) &&
                                            'ring-2 ring-[var(--gc-accent)]',
                                    )}
                                >
                                    {phrases[phrase]}
                                    {!done && marks(phrase).length > 0 && (
                                        <span className="mt-1 text-[10px] font-semibold text-[var(--gc-accent)] sm:text-[11px]">
                                            {mine
                                                ? tr('чекає ще 1')
                                                : tr('сталося?')}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    {waiting.length > 0 && (
                        <section>
                            <h3 className="mb-2 text-sm font-semibold text-[var(--gc-text)]">
                                {tr('Чекають підтвердження')}
                            </h3>
                            <ul className="space-y-1.5">
                                {waiting.map((i) => (
                                    <li
                                        key={i}
                                        className="flex items-center gap-3 text-sm text-[var(--gc-text)]"
                                    >
                                        <span className="min-w-0 flex-1">
                                            {phrases[i]}
                                        </span>
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() =>
                                                void onMove({ cell: i })
                                            }
                                            className={btnGhost}
                                        >
                                            {tr('Так, було')}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}

/** Нова гра: готовий набір чи свої фрази. */
export function BingoStart({
    onStart,
    onClose,
}: {
    onStart: (body: { set?: string; phrases?: string[] }) => void;
    onClose: () => void;
}) {
    const [set, setSet] = useState<Set>('friends');
    const [text, setText] = useState('');
    const own = [
        ...new Map(
            text
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line) => [line.toLowerCase(), line]),
        ).values(),
    ];
    const enough = set !== 'own' || own.length >= MIN;

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-[480px]">
                <DialogTitle>{tr('Бінго вечора')}</DialogTitle>
                <DialogDescription>
                    {tr(
                        'У кожного своє поле 4×4 з тих самих фраз. Хто перший збере лінію — отримає XP сезону.',
                    )}
                </DialogDescription>
                <div className="flex flex-wrap gap-2">
                    {(
                        [
                            ['friends', tr('Друзі')],
                            ['family', tr('Сім’я чи клан')],
                            ['stream', tr('Ефір')],
                            ['own', tr('Свої фрази')],
                        ] as [Set, string][]
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            aria-pressed={set === key}
                            onClick={() => setSet(key)}
                            className={cn(btnGhost, set === key && 'gc-on')}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                {set === 'own' && (
                    <label className="block text-sm text-[var(--gc-text)]">
                        {tr('Кожна фраза з нового рядка, до 40 символів')}
                        <textarea
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            rows={8}
                            placeholder={tr('Хтось упав із даху')}
                            className="mt-2 w-full resize-y rounded-xl bg-[var(--gc-l2)] p-3 text-sm text-[var(--gc-text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-accent)]"
                        />
                        <span className="text-xs text-[var(--gc-text-2)]">
                            {tr('Фраз: {n}. Треба від {min} до {max}.', {
                                n: own.length,
                                min: MIN,
                                max: MAX,
                            })}
                        </span>
                    </label>
                )}
                <button
                    type="button"
                    disabled={!enough}
                    onClick={() =>
                        onStart(set === 'own' ? { phrases: own } : { set })
                    }
                    className={btnPrimary}
                >
                    {tr('Почати гру')}
                </button>
            </DialogContent>
        </Dialog>
    );
}
