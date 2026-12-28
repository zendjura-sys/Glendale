import { router } from '@inertiajs/react';
import { BookmarkPlus, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type DeclineReplies = { ready: string[]; own: string[]; max: number };

/** Що бачить кандидат після відмови: причина й коли можна знову. Хто відмовив — не показуємо. */
export type Declined = { reason: string | null; retry_at: string | null };

const WAITS = [0, 3, 7, 14, 30];

/** Відмова в заявці до сім’ї чи клану: готова відповідь або власний текст, і коли можна пробувати знову. */
export function DeclineDialog({
    name,
    url,
    repliesUrl,
    replies,
    extra,
    onClose,
}: {
    name: string;
    url: string;
    repliesUrl: string;
    replies: DeclineReplies;
    extra?: Record<string, string>;
    onClose: () => void;
}) {
    const [reason, setReason] = useState('');
    const [days, setDays] = useState(0);
    const [busy, setBusy] = useState(false);
    const text = reason.trim();
    const saveOwn = (own: string[]) =>
        router.put(
            repliesUrl,
            { replies: own },
            { preserveScroll: true, preserveState: true },
        );
    const canSave =
        text !== '' &&
        replies.own.length < replies.max &&
        !replies.own.includes(text) &&
        !replies.ready.includes(text);
    const submit = (e: FormEvent) => {
        e.preventDefault();
        router.post(
            url,
            { ...extra, reason: text || null, days },
            {
                preserveScroll: true,
                onStart: () => setBusy(true),
                onFinish: () => setBusy(false),
                onSuccess: onClose,
            },
        );
    };
    const chip = (on: boolean) =>
        cn(
            'min-h-9 rounded-xl px-3 py-1.5 text-left text-[13px] transition',
            on
                ? 'bg-[#2f5df0] text-[#fff]'
                : 'bg-[var(--gc-l2)] text-[var(--gc-text)] hover:bg-[var(--gc-l3)]',
        );

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto sm:max-w-lg">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold text-white">
                        {tr('Відхилити заявку: {name}', { name })}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/60">
                        {tr(
                            'Кандидат отримає причину й строк у сповіщенні. Хто саме відмовив, він не побачить.',
                        )}
                    </DialogDescription>
                </div>
                <form onSubmit={submit} className="space-y-4">
                    <div
                        role="group"
                        aria-label={tr('Готові відповіді')}
                        className="flex flex-wrap gap-1.5"
                    >
                        {replies.own.map((r) => (
                            <span key={r} className="flex max-w-full gap-px">
                                <button
                                    type="button"
                                    aria-pressed={text === r}
                                    onClick={() => setReason(r)}
                                    className={cn(
                                        chip(text === r),
                                        'min-w-0 rounded-r-none break-words',
                                    )}
                                >
                                    {r}
                                </button>
                                <button
                                    type="button"
                                    aria-label={tr(
                                        'Прибрати готову відповідь «{text}»',
                                        { text: r },
                                    )}
                                    onClick={() =>
                                        saveOwn(
                                            replies.own.filter((x) => x !== r),
                                        )
                                    }
                                    className={cn(
                                        chip(false),
                                        'rounded-l-none px-2',
                                    )}
                                >
                                    <X className="size-3.5" />
                                </button>
                            </span>
                        ))}
                        {replies.ready.map((r) => (
                            <button
                                key={r}
                                type="button"
                                aria-pressed={text === r}
                                onClick={() => setReason(r)}
                                className={chip(text === r)}
                            >
                                {r}
                            </button>
                        ))}
                    </div>
                    <label className="block space-y-1.5 text-sm text-white/60">
                        <span>{tr('Причина (необов’язково)')}</span>
                        <textarea
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            maxLength={300}
                            rows={3}
                            className="gc-field h-auto min-h-22 w-full py-2.5"
                        />
                    </label>
                    {canSave && (
                        <button
                            type="button"
                            onClick={() => saveOwn([...replies.own, text])}
                            className="gc-ghost-btn h-9 px-3 text-[13px]"
                        >
                            <BookmarkPlus className="size-4" />
                            {tr('Зберегти як готову відповідь')}
                        </button>
                    )}
                    <fieldset>
                        <legend className="mb-1.5 text-sm text-white/60">
                            {tr('Подати заявку знову можна')}
                        </legend>
                        <div className="flex flex-wrap gap-1.5">
                            {WAITS.map((n) => (
                                <button
                                    key={n}
                                    type="button"
                                    aria-pressed={days === n}
                                    onClick={() => setDays(n)}
                                    className={chip(days === n)}
                                >
                                    {n === 0
                                        ? tr('Одразу')
                                        : tr('Через {n} дн.', { n })}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="gc-ghost-btn h-10 px-4"
                        >
                            {tr('Скасувати')}
                        </button>
                        <button
                            type="submit"
                            disabled={busy}
                            className="gc-primary-btn h-10 px-4"
                        >
                            {tr('Відхилити')}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Картка для кандидата на сторінці сім’ї чи клану. */
export function DeclinedNote({ data }: { data: Declined }) {
    return (
        <div className="rounded-xl bg-[var(--gc-l2)] px-3 py-2.5 text-sm text-[var(--gc-text)]">
            <p className="font-semibold">{tr('Попередню заявку відхилено.')}</p>
            {data.reason && <p className="mt-0.5 break-words">{data.reason}</p>}
            <p className="mt-0.5 text-[var(--gc-text-2)]">
                {data.retry_at
                    ? tr('Подати знову можна з {date}.', {
                          date: new Date(data.retry_at).toLocaleString(LOCALE, {
                              day: 'numeric',
                              month: 'long',
                              hour: '2-digit',
                              minute: '2-digit',
                          }),
                      })
                    : tr('Можна подати знову.')}
            </p>
        </div>
    );
}
