import { MonitorSmartphone, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useRealtime } from '@/hooks/use-realtime';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { btnPrimary } from '@/components/families/ui';
import { cn } from '@/lib/utils';
import { moveCallHere, useVoice, voiceState } from '@/lib/voice';
import type { CallState } from '@/lib/voice';

type Elsewhere = {
    id: number;
    conversation_id: number;
    title: string;
    device_label: string;
};

/** «Ви в дзвінку на телефоні — перейти сюди»: розмова йде на іншому пристрої цього ж акаунта. */
export function CallElsewhere({ userId }: { userId: number }) {
    const voice = useVoice();
    const [call, setCall] = useState<Elsewhere | null>(null);
    const [hidden, setHidden] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const timer = useRef<number | null>(null);

    // Подія приходить і тому пристрою, що сам щойно ввійшов чи вийшов: даємо йому мить усталитись.
    const check = () => {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
            if (voiceState().kind === 'call') return setCall(null);
            void api<{ current: Elsewhere | null }>('GET', '/calls/current')
                .then((r) => setCall(r.current ?? null))
                .catch(() => undefined);
        }, 1500);
    };
    useEffect(() => {
        check();

        return () => {
            if (timer.current) window.clearTimeout(timer.current);
        };
    }, []);

    useRealtime(`App.Models.User.${userId}`, {
        'call.updated': (event: {
            conversation_id: number;
            call: CallState | null;
        }) => {
            const mine = event.call?.joined.some((u) => u.id === userId);
            if (mine) return check();
            setCall((now) =>
                now?.conversation_id === event.conversation_id ? null : now,
            );
        },
    });

    if (!call || hidden === call.id || voice.kind === 'call') return null;

    return (
        <div
            role="status"
            data-call-elsewhere
            className="fixed inset-x-4 top-[72px] z-[45] flex items-center gap-x-3 gap-y-2 rounded-2xl bg-[var(--gc-l1)] p-3 text-[var(--gc-text)] shadow-lg max-sm:flex-wrap sm:top-auto sm:right-auto sm:bottom-6 sm:left-[104px] sm:w-[400px] sm:[body:has(.gc-player-dock)_&]:bottom-28"
        >
            <MonitorSmartphone className="size-5 shrink-0" />
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                    {tr('Ви в дзвінку {device}', {
                        device: tr(call.device_label),
                    })}
                </span>
                <span className="block truncate text-xs text-[var(--gc-text-2)]">
                    {call.title}
                </span>
            </span>
            <button
                type="button"
                disabled={busy}
                onClick={() => {
                    setBusy(true);
                    void moveCallHere(call).finally(() => {
                        setBusy(false);
                        check();
                    });
                }}
                className={cn(
                    btnPrimary,
                    'h-9 shrink-0 max-sm:order-last max-sm:w-full',
                )}
            >
                {tr('Перейти сюди')}
            </button>
            <button
                type="button"
                aria-label={tr('Сховати')}
                onClick={() => setHidden(call.id)}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-[var(--gc-l2)]"
            >
                <X className="size-4" />
            </button>
        </div>
    );
}
