import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** Оголошення про оновлення сайту видно за 15 хвилин до нього й зникає за хвилину до нього. */
export function noticeOn(at: number | null, now = Date.now()): boolean {
    const left = at ? at - now / 1000 : 0;
    return left > 60 && left <= 900;
}

export function UpdateNotice() {
    const [at, setAt] = useState<number | null>(null);
    const [, tick] = useState(0);
    useEffect(() => {
        const load = (): void => void api<{ at: number | null }>('GET', '/api/v1/site-update').then((r) => setAt(r.at)).catch(() => undefined);
        load();
        const poll = window.setInterval(load, 120_000);
        const clock = window.setInterval(() => tick((n) => n + 1), 10_000);
        return () => {
            window.clearInterval(poll);
            window.clearInterval(clock);
        };
    }, []);
    if (!at || !noticeOn(at)) return null;
    return (
        <p role="status" className="pointer-events-none fixed top-14 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl bg-[#1d1d22] px-4 py-2.5 text-sm text-white">
            <RefreshCw className="size-4 shrink-0" />
            О {new Date(at * 1000).toLocaleTimeString('uk', { hour: 'numeric', minute: '2-digit' })} сайт оновиться: перерва кілька секунд. Збережіть, що пишете.
        </p>
    );
}
