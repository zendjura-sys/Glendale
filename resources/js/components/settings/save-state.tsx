import { router } from '@inertiajs/react';
import { Check, CircleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Spinner } from '@/components/ui/spinner';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type State = 'idle' | 'saving' | 'saved' | 'error';

/** «Зберігаємо… / Збережено» біля назви розділу — для всіх змін, що йдуть на сервер без кнопки. */
export function SaveState() {
    const [state, setState] = useState<State>('idle');
    useEffect(() => {
        // Фото фону йде POST-ом на ту саму адресу; решта POST — дії (запросити, додати), не збереження.
        const mine = (visit: { method: string; url: URL }) =>
            ['put', 'patch'].includes(visit.method) ||
            (visit.method === 'post' &&
                visit.url.pathname === '/settings/appearance');
        let busy = false;
        let failed = false;
        const off = [
            router.on('start', ({ detail }) => {
                if (!mine(detail.visit)) return;
                busy = true;
                failed = false;
                setState('saving');
            }),
            router.on('error', () => {
                failed = true;
            }),
            router.on('finish', ({ detail }) => {
                if (!busy || !mine(detail.visit)) return;
                busy = false;
                setState(failed || !detail.visit.completed ? 'error' : 'saved');
            }),
        ];
        return () => off.forEach((stop) => stop());
    }, []);
    useEffect(() => {
        if (state !== 'saved') return;
        const timer = window.setTimeout(() => setState('idle'), 2400);
        return () => window.clearTimeout(timer);
    }, [state]);

    return (
        <span
            role="status"
            className={cn(
                'flex h-8 shrink-0 items-center gap-1.5 rounded-control px-3 text-[13px] text-white/80',
                state !== 'idle' && 'gc-solid-2',
            )}
        >
            {state === 'saving' && (
                <>
                    <Spinner className="size-3.5" />
                    {tr('Зберігаємо…')}
                </>
            )}
            {state === 'saved' && (
                <>
                    <Check className="size-4 text-gc-mint" />
                    {tr('Збережено')}
                </>
            )}
            {state === 'error' && (
                <>
                    <CircleAlert className="size-4 text-rose-300" />
                    {tr('Не збережено')}
                </>
            )}
        </span>
    );
}
