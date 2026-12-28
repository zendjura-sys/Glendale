import { Phone, PhoneOff } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Avatar } from '@/components/ui';
import { api, type User } from '@/lib/api';

// Окремо від DirectCall: чат має знати про вхідний дзвінок, а важку бібліотеку зв'язку читаємо, коли розмова почалася.
export type CallState = { id: number; status: string; started_by: number; caller: User | null; joined?: User[]; invited?: number[] } | null;

/** Стан дзвінка в бесіді: опитує сервер, щоб показати вхідний дзвінок у відкритому чаті. */
export function useConversationCall(conversationId: number): { call: CallState; refresh: () => Promise<void> } {
    const [call, setCall] = useState<CallState>(null);
    const refresh = useCallback(async () => {
        const r = await api<{ call: CallState }>('GET', `/api/v1/messages/${conversationId}/call`).catch(() => null);
        if (r) setCall(r.call);
    }, [conversationId]);
    useEffect(() => {
        void refresh();
        const t = window.setInterval(() => void refresh(), 4000);
        return () => window.clearInterval(t);
    }, [refresh]);
    return { call, refresh };
}

/** Смуга вхідного дзвінка над чатом: «Прийняти» / «Відхилити». */
export function IncomingCall({ call, onAccept, onDecline }: { call: NonNullable<CallState>; onAccept: () => void; onDecline: () => void }) {
    return (
        <div className="flex items-center gap-3 border-b border-emerald-400/20 bg-emerald-400/10 px-4 py-2.5">
            {call.caller && <Avatar user={call.caller} size={32} />}
            <span className="flex-1 text-sm">
                <b>{call.caller?.name ?? 'Хтось'}</b> дзвонить…
            </span>
            <button type="button" onClick={onAccept} className="flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-sm font-semibold hover:bg-emerald-400">
                <Phone size={15} /> Прийняти
            </button>
            <button type="button" onClick={onDecline} className="flex h-9 items-center gap-1.5 rounded-xl bg-rose-500/80 px-3 text-sm font-semibold hover:bg-rose-500">
                <PhoneOff size={15} /> Відхилити
            </button>
        </div>
    );
}
