import { Check, Copy, Forward, Trash2, X } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { ChatMessage, ConversationSummary } from '@/types';

/** Стільки повідомлень сервер бере за один запит (MessageBatchController::LIMIT). */
const LIMIT = 50;

const pickable = (message: ChatMessage) =>
    !message.pending && message.id > 0 && message.type !== 'system';

/** Копія пережила б оригінал — як на сервері (Messenger::forwardable). */
export const canForward = (message: ChatMessage) =>
    pickable(message) &&
    message.type !== 'call_plan' &&
    message.type !== 'time_poll' &&
    !message.expires_at &&
    !message.publish_at &&
    !message.attachments.some((a) => a.view_once);

/** Вибір кількох повідомлень: галочки, проміжок із Shift, Esc виходить. */
export function useMessageSelection(messages: ChatMessage[]) {
    const [ids, setIds] = useState<number[] | null>(null);
    const [last, setLast] = useState<number | null>(null);
    const clear = () => setIds(null);

    const toggle = (message: ChatMessage, range = false) => {
        if (!pickable(message)) return;
        const current = ids ?? [];
        const from = messages.findIndex((m) => m.id === last);
        const to = messages.findIndex((m) => m.id === message.id);
        let next: number[];
        if (range && from >= 0 && to >= 0) {
            const span = messages
                .slice(Math.min(from, to), Math.max(from, to) + 1)
                .filter(pickable)
                .map((m) => m.id);
            next = [...new Set([...current, ...span])];
        } else {
            next = current.includes(message.id)
                ? current.filter((id) => id !== message.id)
                : [...current, message.id];
        }
        if (next.length > LIMIT) {
            toast.error(
                tr('За раз — до {count} повідомлень.', { count: LIMIT }),
            );

            return;
        }
        setLast(message.id);
        setIds(next);
    };

    const onKey = useEffectEvent((event: KeyboardEvent) => {
        if (event.key === 'Escape' && !event.defaultPrevented) clear();
    });
    const active = ids !== null;
    useEffect(() => {
        if (!active) return;
        const listen = (event: KeyboardEvent) => onKey(event);
        window.addEventListener('keydown', listen);

        return () => window.removeEventListener('keydown', listen);
    }, [active]);

    return {
        active,
        has: (message: ChatMessage) => !!ids?.includes(message.id),
        pickable,
        toggle,
        clear,
        // Видалене тим часом іншими у вибір уже не входить.
        picked: messages.filter((m) => ids?.includes(m.id)),
    };
}

export function SelectionMark({
    checked,
    label,
}: {
    checked: boolean;
    label: string;
}) {
    return (
        <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={label}
            className="absolute inset-y-0 left-0 z-10 flex w-10 items-center justify-center"
        >
            <span
                className={
                    checked
                        ? 'flex size-5 items-center justify-center rounded-full bg-[#2f5df0] text-[#ffffff]'
                        : 'size-5 rounded-full border-2 border-white/35'
                }
            >
                {checked && <Check className="size-3.5" />}
            </span>
        </button>
    );
}

/** Смуга дій замість поля вводу, поки триває вибір. */
export function SelectionBar({
    picked,
    canDelete,
    forwardOn,
    onForward,
    onDelete,
    onClose,
}: {
    picked: ChatMessage[];
    canDelete: (message: ChatMessage) => boolean;
    forwardOn: boolean;
    onForward: (messages: ChatMessage[]) => void;
    onDelete: (messages: ChatMessage[]) => void;
    onClose: () => void;
}) {
    const [sure, setSure] = useState(false);
    const removable = picked.filter(canDelete);
    const sendable = picked.filter(canForward);
    const texts = picked.filter((m) => m.body);
    const count = picked.length;
    useEffect(() => setSure(false), [count]);

    const copy = () => {
        const text =
            texts.length === 1
                ? (texts[0].body ?? '')
                : texts
                      .map(
                          (m) =>
                              `${m.user?.name ?? m.bot?.name ?? m.guest?.name ?? 'GameCon'}: ${m.body}`,
                      )
                      .join('\n');
        void navigator.clipboard?.writeText(text).then(() => {
            toast.success(tr('Скопійовано.'));
            onClose();
        });
    };
    const button =
        'flex min-h-10 items-center min-w-10 justify-center gap-2 rounded-control px-3 text-sm font-medium text-white transition hover:bg-[var(--gc-l3)] disabled:opacity-40';

    return (
        <div
            role="toolbar"
            aria-label={tr('Позначені повідомлення')}
            className="mx-3 mb-3 flex flex-wrap items-center gap-1 rounded-2xl bg-[var(--gc-l2)] p-2 sm:mx-4"
        >
            <button
                type="button"
                onClick={onClose}
                aria-label={tr('Скасувати вибір')}
                className={button}
            >
                <X className="size-4" />
            </button>
            <p aria-live="polite" className="mr-auto text-sm text-white/70">
                {tr('Обрано: {count}', { count })}
            </p>
            {forwardOn && (
                <button
                    type="button"
                    disabled={sendable.length === 0}
                    onClick={() => onForward(sendable)}
                    className={button}
                >
                    <Forward className="size-4" />
                    <span className="max-sm:sr-only">{tr('Переслати')}</span>
                </button>
            )}
            <button
                type="button"
                disabled={texts.length === 0}
                onClick={copy}
                className={button}
            >
                <Copy className="size-4" />
                <span className="max-sm:sr-only">{tr('Копіювати')}</span>
            </button>
            <button
                type="button"
                disabled={removable.length === 0}
                onClick={() => (sure ? onDelete(removable) : setSure(true))}
                className={
                    sure
                        ? 'flex min-h-10 items-center gap-2 rounded-control bg-[#c92a3a] px-3 text-sm font-semibold text-[#ffffff]'
                        : button
                }
            >
                <Trash2 className="size-4" />
                <span className={sure ? undefined : 'max-sm:sr-only'}>
                    {sure
                        ? tr('Видалити: {count}', { count: removable.length })
                        : tr('Видалити')}
                </span>
            </button>
        </div>
    );
}

/** Куди переслати: одне повідомлення чи весь вибір. */
export function ForwardPanel({
    conversationId,
    messages,
    conversations,
    onClose,
    onDone,
}: {
    conversationId: number;
    messages: ChatMessage[];
    conversations: ConversationSummary[];
    onClose: () => void;
    onDone: () => void;
}) {
    const others = conversations.filter((item) => item.id !== conversationId);
    const send = (target: ConversationSummary) => {
        onClose();
        void api<{ forwarded: number }>(
            'POST',
            `/messages/${conversationId}/forward`,
            { conversation_id: target.id, ids: messages.map((m) => m.id) },
        )
            .then(() => {
                toast.success(tr('Переслано.'));
                onDone();
            })
            .catch((error: Error) =>
                toast.error(error.message || tr('Не вдалося переслати.')),
            );
    };

    return (
        <div className="bg-[var(--gc-l1)] px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-white">
                    {tr('Переслати')}
                    {messages.length > 1 && ` · ${messages.length}`}
                </p>
                <button
                    type="button"
                    onClick={onClose}
                    className="text-xs text-white/50 hover:text-white"
                >
                    {tr('Скасувати')}
                </button>
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto">
                {others.length === 0 && (
                    <p className="text-sm text-white/45">
                        {tr('Немає інших чатів.')}
                    </p>
                )}
                {others.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => send(item)}
                        className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm text-white hover:bg-[var(--gc-l3)]"
                    >
                        {item.title}
                    </button>
                ))}
            </div>
        </div>
    );
}
