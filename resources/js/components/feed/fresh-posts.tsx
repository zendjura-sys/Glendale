import { router } from '@inertiajs/react';
import { ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from '@/lib/api';
import { useDataSaver } from '@/lib/data-saver';
import { plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';

const EVERY = 60_000;
const TIMELINES = ['friends', 'country', 'topics'];

type Fresh = { count: number; loading: boolean; show: () => void };

/**
 * «5 нових записів» над стрічкою. Самі записи не вставляються: стрічка не стрибає під час читання,
 * поки людина не натисне. Питаємо раз на хвилину й лише з відкритої вкладки без економії трафіку.
 */
export function useFreshPosts(
    tab: string,
    lang: string | null,
    newest: number,
): Fresh {
    const on = usePlugin('fresh_posts');
    const saver = useDataSaver();
    const [count, setCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const asked = useRef(0);
    const active = on && !saver && newest > 0 && TIMELINES.includes(tab);

    useEffect(() => {
        setCount(0);
        if (!active) return;
        let live = true;
        asked.current = Date.now();
        const ask = () => {
            if (document.hidden || Date.now() - asked.current < EVERY - 500)
                return;
            asked.current = Date.now();
            const query = new URLSearchParams({ tab, after: String(newest) });
            if (lang) query.set('lang', lang);
            api<{ count: number }>('GET', `/feed/fresh?${query}`)
                .then((data) => live && setCount(data.count))
                .catch(() => undefined);
        };
        const timer = window.setInterval(ask, 5_000);
        document.addEventListener('visibilitychange', ask);

        return () => {
            live = false;
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', ask);
        };
    }, [active, tab, lang, newest]);

    const show = () => {
        setLoading(true);
        router.reload({
            only: ['posts'],
            reset: ['posts'],
            onSuccess: () => {
                setCount(0);
                requestAnimationFrame(toPosts);
            },
            onFinish: () => setLoading(false),
        });
    };

    return { count, loading, show };
}

/** Угорі сторінки — кнопка в ряду лобі; коли його прогорнули — капсула під шапкою. */
export function FreshPosts({
    fresh,
    floating = false,
}: {
    fresh: Fresh;
    floating?: boolean;
}) {
    const scrolled = useSyncExternalStore(
        subscribeScroll,
        () => window.scrollY > 260,
        () => false,
    );
    if (fresh.count === 0 || floating !== scrolled) return null;
    const button = (
        <button
            type="button"
            onClick={fresh.show}
            disabled={fresh.loading}
            className={cn(
                'gc-primary-btn h-10 shrink-0 px-4',
                floating
                    ? 'pointer-events-auto shadow-[0_8px_24px_rgb(0_0_0/0.28)]'
                    : 'max-sm:hidden',
            )}
        >
            <ArrowUp className="size-4" />
            {label(fresh.count)}
        </button>
    );
    if (!floating) return button;

    return (
        <div className="pointer-events-none sticky top-[calc(var(--gc-stick,4.5rem)+0.75rem)] z-20 flex h-0 justify-center">
            {button}
        </div>
    );
}

function subscribeScroll(onChange: () => void): () => void {
    window.addEventListener('scroll', onChange, { passive: true });

    return () => window.removeEventListener('scroll', onChange);
}

/** До першого запису: на телефоні над стрічкою ще блоки лобі. */
function toPosts(): void {
    const first = document.querySelector('.gc-bento-cell.is-feed');
    if (first === null) return;
    const header =
        document.querySelector('header')?.getBoundingClientRect().height ?? 0;
    window.scrollTo({
        top: window.scrollY + first.getBoundingClientRect().top - header - 24,
    });
}

function label(count: number): string {
    if (count > 99) return tr('Понад 99 нових записів');

    return `${count} ${plural(count, [tr('новий запис'), tr('нові записи'), tr('нових записів')])}`;
}
