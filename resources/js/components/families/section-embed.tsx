import { router, usePage } from '@inertiajs/react';
import { createContext, useCallback, useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { tr } from '@/lib/i18n';

/** Сторінка розділу всередині розкритої картки: оболонка сім’ї малює лише вміст. */
export const FamilyEmbedContext = createContext(false);

// Сторінки розділів сім’ї — ті самі компоненти, що й окремі сторінки.
const pages = import.meta.glob<{ default: ComponentType<object> }>(
    '../../pages/families/*.tsx',
);

type Loaded = { Page: ComponentType<object>; props: object };

/**
 * Розділ сім’ї, відкритий у картці без переходу між сторінками: беремо props сторінки
 * тим самим запитом Inertia, що й під час переходу, і малюємо її компонент тут.
 * Після будь-якої дії на сторінці (збереження, схвалення…) розділ підтягується наново.
 */
export function EmbeddedSection({ href }: { href: string }) {
    const version = usePage().version;
    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const [failed, setFailed] = useState(false);

    const load = useCallback(async () => {
        try {
            const res = await fetch(href, {
                credentials: 'same-origin',
                headers: {
                    Accept: 'text/html, application/xhtml+xml',
                    'X-Inertia': 'true',
                    'X-Inertia-Version': version ?? '',
                    'X-Requested-With': 'XMLHttpRequest',
                },
            });
            // Нова версія сайту — відкриваємо розділ звичайним переходом.
            if (res.status === 409) {
                window.location.href = href;
                return;
            }
            if (!res.ok) throw new Error(String(res.status));
            const page = (await res.json()) as {
                component: string;
                props: object;
            };
            const loader = pages[`../../pages/${page.component}.tsx`];
            if (!loader) throw new Error(page.component);
            const module = await loader();
            setLoaded({ Page: module.default, props: page.props });
            setFailed(false);
        } catch {
            setFailed(true);
        }
    }, [href, version]);

    useEffect(() => {
        void load();
    }, [load]);
    useEffect(() => router.on('success', () => void load()), [load]);

    if (failed) {
        return (
            <p className="p-4 text-sm text-[var(--gc-text-2)]">
                {tr('Не вдалося відкрити розділ.')}{' '}
                <button
                    type="button"
                    onClick={() => void load()}
                    className="font-semibold text-[var(--gc-accent)]"
                >
                    {tr('Спробувати знову')}
                </button>
            </p>
        );
    }
    if (!loaded) {
        return (
            <div className="space-y-2 p-1" aria-busy>
                {[0, 1, 2].map((i) => (
                    <div
                        key={i}
                        className="h-14 animate-pulse rounded-xl bg-[var(--gc-l2)]"
                    />
                ))}
            </div>
        );
    }
    const { Page, props } = loaded;

    return (
        <FamilyEmbedContext.Provider value>
            <Page {...props} />
        </FamilyEmbedContext.Provider>
    );
}
