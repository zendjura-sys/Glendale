import { Copy, Forward, Trash2, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Input, Loading, Modal, useToast } from '@/components/kit';
import { api } from '@/lib/api';

/** Стільки повідомлень сервер бере за один запит. */
export const PICK_LIMIT = 50;

export type Pickable = { id: number; type: string; body: string | null; user: { id: number; name: string } | null; expires_at?: string | null; publish_at?: string | null; attachments: { view_once?: boolean }[] };

export const canPick = (m: Pickable): boolean => m.id > 0 && m.type !== 'system';
/** Копія пережила б оригінал — так само вирішує сервер. */
const canForward = (m: Pickable): boolean => canPick(m) && !m.expires_at && !m.publish_at && !m.attachments.some((a) => a.view_once);

/** Новий вибір після кліку; із Shift — проміжок від попереднього. null — забагато. */
export function nextPick(messages: Pickable[], picked: number[], last: number | null, id: number, range: boolean): number[] | null {
    const from = messages.findIndex((m) => m.id === last);
    const to = messages.findIndex((m) => m.id === id);
    const next =
        range && from >= 0 && to >= 0
            ? [
                  ...new Set([
                      ...picked,
                      ...messages
                          .slice(Math.min(from, to), Math.max(from, to) + 1)
                          .filter(canPick)
                          .map((m) => m.id),
                  ]),
              ]
            : picked.includes(id)
              ? picked.filter((x) => x !== id)
              : [...picked, id];
    return next.length > PICK_LIMIT ? null : next;
}

/** Смуга замість поля вводу: переслати, скопіювати, видалити вибране. */
export function SelectionBar({ conversationId, picked, me, manager, forwardOn, onClose, onDeleted }: { conversationId: number; picked: Pickable[]; me: number; manager: boolean; forwardOn: boolean; onClose: () => void; onDeleted: (ids: number[]) => void }) {
    const toast = useToast();
    const [forwarding, setForwarding] = useState(false);
    const texts = picked.filter((m) => m.body);
    const removable = picked.filter((m) => manager || m.user?.id === me);
    const sendable = picked.filter(canForward);

    useEffect(() => {
        const esc = (e: KeyboardEvent): void => {
            if (e.key !== 'Escape') return;
            // Інакше Esc ще й закрив би сторінку.
            e.stopImmediatePropagation();
            e.preventDefault();
            if (forwarding) setForwarding(false);
            else onClose();
        };
        window.addEventListener('keydown', esc, true);
        return () => window.removeEventListener('keydown', esc, true);
    }, [forwarding, onClose]);

    const copy = async (): Promise<void> => {
        await navigator.clipboard.writeText(texts.length === 1 ? (texts[0].body ?? '') : texts.map((m) => `${m.user?.name ?? 'GameCon'}: ${m.body}`).join('\n'));
        toast('Скопійовано.');
        onClose();
    };
    const remove = async (): Promise<void> => {
        if (!window.confirm(`Видалити повідомлень: ${removable.length}?`)) return;
        try {
            const r = await api<{ deleted: number[] }>('POST', `/api/v1/site/messages/${conversationId}/delete`, { ids: removable.map((m) => m.id) });
            onDeleted(r.deleted);
        } catch (e) {
            toast((e as Error).message, 'error');
        }
    };
    return (
        <div role="toolbar" aria-label="Вибрані повідомлення" className="flex items-center gap-1 border-t border-white/5 p-3">
            <BarButton label="Скасувати вибір" onClick={onClose}>
                <X size={16} />
            </BarButton>
            <p className="mr-auto px-2 text-sm text-white/75">Вибрано: {picked.length}</p>
            {forwardOn && (
                <BarButton label="Переслати" text disabled={!sendable.length} onClick={() => setForwarding(true)}>
                    <Forward size={16} />
                </BarButton>
            )}
            <BarButton label="Копіювати" text disabled={!texts.length} onClick={() => void copy()}>
                <Copy size={16} />
            </BarButton>
            <BarButton label="Видалити" text disabled={!removable.length} onClick={() => void remove()}>
                <Trash2 size={16} />
            </BarButton>
            {forwarding && (
                <ForwardTo
                    conversationId={conversationId}
                    ids={sendable.map((m) => m.id)}
                    onClose={() => setForwarding(false)}
                    onDone={() => {
                        setForwarding(false);
                        onClose();
                    }}
                />
            )}
        </div>
    );
}

function BarButton({ label, text, disabled, onClick, children }: { label: string; text?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-white/10 disabled:opacity-40">
            {children}
            {text && label}
        </button>
    );
}

function ForwardTo({ conversationId, ids, onClose, onDone }: { conversationId: number; ids: number[]; onClose: () => void; onDone: () => void }) {
    const toast = useToast();
    const [chats, setChats] = useState<{ id: number; title: string }[] | null>(null);
    const [q, setQ] = useState('');
    useEffect(() => {
        void api<{ conversations: { id: number; title: string }[] }>('GET', '/api/v1/messages').then((r) => setChats(r.conversations), () => setChats([]));
    }, []);
    const shown = chats?.filter((c) => c.id !== conversationId && c.title.toLowerCase().includes(q.trim().toLowerCase()));
    const send = (target: number): void => {
        void api('POST', `/api/v1/site/messages/${conversationId}/forward`, { ids, conversation_id: target }).then(
            () => (toast('Переслано.'), onDone()),
            (e: Error) => toast(e.message, 'error'),
        );
    };
    return (
        <Modal title={ids.length > 1 ? `Переслати · ${ids.length}` : 'Переслати'} onClose={onClose}>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук бесіди" autoFocus />
            <ul className="mt-3 max-h-96 overflow-y-auto">
                {!shown && <Loading id="messages.Forward" like="rows" />}
                {shown?.length === 0 && <li className="py-3 text-sm text-white/65">Немає інших чатів.</li>}
                {shown?.map((c) => (
                    <li key={c.id}>
                        <button type="button" onClick={() => send(c.id)} className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm hover:bg-white/5">
                            {c.title}
                        </button>
                    </li>
                ))}
            </ul>
        </Modal>
    );
}
