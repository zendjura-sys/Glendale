import { Download, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Toggle } from '@/components/gc/admin';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { dayTime, formatBytes, formatDate, plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Saved = {
    id: number;
    status: 'pending' | 'ready' | 'failed';
    from: string;
    to: string;
    photos: boolean;
    size: number;
    messages: number;
    expires_at: string | null;
    name: string;
};
type State = { exports: Saved[]; left: number };

const PRESETS = [7, 30, 365] as const;

/** День у поясі людини, як у полі дати: 2026-12-26. */
function day(shift = 0): string {
    const at = new Date();
    at.setDate(at.getDate() - shift);

    return [
        at.getFullYear(),
        String(at.getMonth() + 1).padStart(2, '0'),
        String(at.getDate()).padStart(2, '0'),
    ].join('-');
}

const span = (item: Saved) =>
    item.from === item.to
        ? formatDate(item.from)
        : `${formatDate(item.from)} — ${formatDate(item.to)}`;

/** «Зберегти листування»: дні, фото — і файл, що відкривається без інтернету. */
export function SaveChatDialog({
    conversationId,
    open,
    onOpenChange,
}: {
    conversationId: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const [state, setState] = useState<State | null>(null);
    const [from, setFrom] = useState(() => day(7));
    const [to, setTo] = useState(() => day());
    const [photos, setPhotos] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const url = `/messages/${conversationId}/exports`;
    const waiting = state?.exports.some((e) => e.status === 'pending');

    useEffect(() => {
        if (!open) return;
        let live = true;
        const load = () =>
            void api<State>('GET', url)
                .then((r) => live && setState(r))
                .catch(
                    (e: unknown) =>
                        live && setError(e instanceof Error ? e.message : null),
                );
        load();
        const timer = waiting ? window.setInterval(load, 3000) : undefined;

        return () => {
            live = false;
            window.clearInterval(timer);
        };
    }, [open, url, waiting]);

    const save = () => {
        setBusy(true);
        setError(null);
        api<State>('POST', url, { from, to, photos })
            .then(setState)
            .catch((e: unknown) =>
                setError(
                    e instanceof Error ? e.message : tr('Не вдалося зберегти.'),
                ),
            )
            .finally(() => setBusy(false));
    };
    const input =
        'input-glass h-10 w-full rounded-xl px-3 text-sm focus:outline-none';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto sm:max-w-md">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold">
                        {tr('Зберегти листування')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-(--gc-text-2)">
                        {tr(
                            'Отримаєте один файл, який відкривається без інтернету. Зникаючі, видалені й «на один перегляд» повідомлення туди не потрапляють.',
                        )}
                    </DialogDescription>
                </div>

                <div className="flex flex-wrap gap-2">
                    {PRESETS.map((days) => {
                        const on = from === day(days) && to === day();

                        return (
                            <button
                                key={days}
                                type="button"
                                aria-pressed={on}
                                onClick={() => {
                                    setFrom(day(days));
                                    setTo(day());
                                }}
                                className={cn(
                                    'h-9 rounded-chip px-3.5 text-sm font-medium transition',
                                    on
                                        ? 'bg-(--gc-text) text-(--gc-l1)'
                                        : 'gc-solid-2 hover:bg-(--gc-l3)',
                                )}
                            >
                                {days === 7
                                    ? tr('Тиждень')
                                    : days === 30
                                      ? tr('Місяць')
                                      : tr('Рік')}
                            </button>
                        );
                    })}
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-sm">
                        <span>{tr('Перший день')}</span>
                        <input
                            type="date"
                            value={from}
                            max={to}
                            onChange={(e) => setFrom(e.target.value)}
                            className={input}
                        />
                    </label>
                    <label className="space-y-1 text-sm">
                        <span>{tr('Останній день')}</span>
                        <input
                            type="date"
                            value={to}
                            min={from}
                            max={day()}
                            onChange={(e) => setTo(e.target.value)}
                            className={input}
                        />
                    </label>
                </div>
                <div className="flex items-center gap-3">
                    <span className="flex-1 text-sm">
                        {tr('Разом із фото')}
                        <span className="block text-xs text-(--gc-text-2)">
                            {tr('Файл буде більший.')}
                        </span>
                    </span>
                    <Toggle
                        checked={photos}
                        onChange={setPhotos}
                        label={tr('Разом із фото')}
                    />
                </div>
                {error && (
                    <p role="alert" className="text-sm text-red-400">
                        {error}
                    </p>
                )}
                <button
                    type="button"
                    disabled={busy || !from || !to || state?.left === 0}
                    onClick={save}
                    className="h-11 rounded-control bg-primary font-semibold text-white disabled:opacity-50"
                >
                    {tr('Зберегти')}
                </button>
                {state && (
                    <p className="text-center text-xs text-(--gc-text-2)">
                        {state.left === 0
                            ? tr('На сьогодні досить: до трьох файлів на добу.')
                            : tr('Сьогодні можна ще {count}.', {
                                  count: `${state.left} ${plural(state.left, [tr('раз'), tr('рази'), tr('разів')])}`,
                              })}
                    </p>
                )}

                {state && state.exports.length > 0 && (
                    <ul className="space-y-2 border-t border-(--gc-hairline) pt-4">
                        {state.exports.map((item) => (
                            <li
                                key={item.id}
                                className="flex items-center gap-3 text-sm"
                            >
                                <FileText className="size-5 shrink-0 text-(--gc-text-2)" />
                                <span className="min-w-0 flex-1">
                                    <span className="block font-medium">
                                        {span(item)}
                                    </span>
                                    <span className="block text-xs text-(--gc-text-2)">
                                        {item.status === 'pending'
                                            ? tr(
                                                  'Готуємо. Можна закрити — повідомимо.',
                                              )
                                            : item.status === 'failed'
                                              ? tr(
                                                    'Не вийшло. Спробуйте ще раз.',
                                                )
                                              : tr('{size} · до {time}', {
                                                    size: formatBytes(
                                                        item.size,
                                                    ),
                                                    time: item.expires_at
                                                        ? dayTime(
                                                              item.expires_at,
                                                          )
                                                        : '',
                                                })}
                                    </span>
                                </span>
                                {item.status === 'ready' && (
                                    <a
                                        href={`/messages/exports/${item.id}`}
                                        download={item.name}
                                        className="gc-solid-2 inline-flex h-10 items-center gap-1.5 rounded-control px-3 font-medium hover:bg-(--gc-l3)"
                                    >
                                        <Download className="size-4" />
                                        {tr('Завантажити')}
                                    </a>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </DialogContent>
        </Dialog>
    );
}
