import {
    InfiniteScroll as InertiaInfiniteScroll,
    router,
    usePage,
} from '@inertiajs/react';
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
} from 'react';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import { tr } from '@/lib/i18n';

/** Сторінка розділу всередині розкритої картки: оболонка сім’ї малює лише вміст. */
export const FamilyEmbedContext = createContext(false);

// Сторінки розділів сім’ї — ті самі компоненти, що й окремі сторінки.
const pages = import.meta.glob<{ default: ComponentType<object> }>(
    '../../pages/families/*.tsx',
);

type ScrollMeta = { pageName: string; nextPage: number | string | null };
type PageObject = {
    component: string;
    props: Record<string, unknown>;
    scrollProps?: Record<string, ScrollMeta>;
};
type Loaded = { Page: ComponentType<object>; page: PageObject; at: number };

// Розділи, вже завантажені чи ті, що вантажаться: відкриття з кешу — миттєве.
const cache = new Map<string, Loaded>();
const inflight = new Map<string, Promise<Loaded>>();
/** Скільки кеш вважається свіжим без перезавантаження, мс. */
const FRESH = 60_000;

// Будь-яка дія на сайті (збереження, схвалення, оновлення з realtime) — кеш застарів.
if (typeof window !== 'undefined') {
    router.on('success', () => cache.clear());
}

const sectionOf = (href: string) =>
    new URL(href, 'http://x').pathname.split('/')[3] ?? 'overview';

/** Спільні імена, які сторінки розділів задають самі (рейтинг — свій season): їх не відрізаємо. */
const OWN = new Set(['season', 'name', 'errors']);

async function request(
    href: string,
    version: string | null,
    shared: string[],
    only?: string,
): Promise<PageObject> {
    const headers: Record<string, string> = {
        Accept: 'text/html, application/xhtml+xml',
        'X-Inertia': 'true',
        'X-Inertia-Version': version ?? '',
        'X-Requested-With': 'XMLHttpRequest',
        // Лише props розділу: спільні (меню, футер…) у картці вже є від огляду — утричі швидше.
        'X-Inertia-Partial-Component': `families/${sectionOf(href)}`,
    };
    if (only) headers['X-Inertia-Partial-Data'] = only;
    else {
        const skip = shared.filter((key) => !OWN.has(key));
        if (skip.length) headers['X-Inertia-Partial-Except'] = skip.join(',');
    }
    const res = await fetch(href, { credentials: 'same-origin', headers });
    // Нова версія сайту — відкриваємо розділ звичайним переходом.
    if (res.status === 409) {
        window.location.href = href;
        throw new Error('version');
    }
    if (!res.ok) throw new Error(String(res.status));
    return (await res.json()) as PageObject;
}

/**
 * Завантажити розділ заздалегідь (наведення, дотик, простій сторінки) — у кеш.
 * Повертає той самий проміс для повторних викликів.
 */
export function preloadSection(
    href: string,
    version: string | null,
    shared: string[],
): Promise<Loaded> {
    const hit = cache.get(href);
    if (hit && Date.now() - hit.at < FRESH) return Promise.resolve(hit);
    const running = inflight.get(href);
    if (running) return running;
    const loader = pages[`../../pages/families/${sectionOf(href)}.tsx`];
    const job = Promise.all([request(href, version, shared), loader?.()])
        .then(([page, module]) => {
            const found = pages[`../../pages/${page.component}.tsx`];
            const ready =
                module && page.component === `families/${sectionOf(href)}`
                    ? Promise.resolve(module)
                    : found?.();
            if (!ready) throw new Error(page.component);
            return ready.then((m) => {
                const loaded = { Page: m.default, page, at: Date.now() };
                cache.set(href, loaded);
                return loaded;
            });
        })
        .finally(() => inflight.delete(href));
    inflight.set(href, job);
    return job;
}

/** Розділ уже в кеші — відкривається без очікування. */
export const isSectionReady = (href: string) => cache.has(href);

/** Для предзавантаження з компонентів: версія сайту й спільні props огляду. */
export function usePreloadSection() {
    const page = usePage();
    const shared = sharedKeys(page);
    return useCallback(
        (href: string) => preloadSection(href, page.version, shared),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [page.version],
    );
}

/** Імена спільних props сторінки (меню, auth, модулі…) — Inertia передає їх у sharedProps. */
const sharedKeys = (page: object): string[] =>
    (page as { sharedProps?: string[] }).sharedProps ?? [];

type ScrollApi = {
    meta: (name: string) => ScrollMeta | undefined;
    more: (name: string) => Promise<void>;
};
const EmbedScrollContext = createContext<ScrollApi | null>(null);

/**
 * Розділ сім’ї, відкритий у картці без переходу між сторінками: беремо props сторінки
 * тим самим запитом Inertia, що й під час переходу (лише props розділу), і малюємо її компонент тут.
 * Після будь-якої дії на сторінці (збереження, схвалення…) розділ підтягується наново.
 */
export function EmbeddedSection({ href }: { href: string }) {
    const outer = usePage();
    const preload = usePreloadSection();
    const [loaded, setLoaded] = useState<Loaded | null>(
        () => cache.get(href) ?? null,
    );
    const [failed, setFailed] = useState(false);

    const load = useCallback(async () => {
        try {
            setLoaded(await preload(href));
            setFailed(false);
        } catch {
            setFailed(true);
        }
    }, [href, preload]);

    useEffect(() => {
        void load();
    }, [load]);
    useEffect(() => router.on('success', () => void load()), [load]);

    const scroll: ScrollApi = {
        meta: (name) => loaded?.page.scrollProps?.[name],
        more: async (name) => {
            const current = loaded;
            const meta = current?.page.scrollProps?.[name];
            if (!current || !meta?.nextPage) return;
            const url = new URL(href, window.location.origin);
            url.searchParams.set(meta.pageName, String(meta.nextPage));
            const next = await request(
                url.pathname + url.search,
                outer.version,
                [],
                name,
            );
            const before = current.page.props[name] as { data?: unknown[] };
            const after = next.props[name] as { data?: unknown[] };
            const page: PageObject = {
                ...current.page,
                props: {
                    ...current.page.props,
                    [name]: {
                        ...after,
                        data: [...(before?.data ?? []), ...(after?.data ?? [])],
                    },
                },
                scrollProps: {
                    ...current.page.scrollProps,
                    ...next.scrollProps,
                },
            };
            const merged = { ...current, page };
            cache.set(href, merged);
            setLoaded(merged);
        },
    };

    if (failed && !loaded) {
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
    const { Page, page } = loaded;
    const shared = Object.fromEntries(
        sharedKeys(outer).map((key) => [key, outer.props[key]]),
    );

    return (
        <FamilyEmbedContext.Provider value>
            <EmbedScrollContext.Provider value={scroll}>
                {/* Спільні props (auth, модулі…) — від огляду, решта — свої. */}
                <Page {...shared} {...page.props} />
            </EmbedScrollContext.Provider>
        </FamilyEmbedContext.Provider>
    );
}

/**
 * Нескінченний список розділу сім’ї: на окремій сторінці — InfiniteScroll Inertia,
 * у розкритій картці — те саме, але наступні сторінки догружаються в картку.
 */
export function InfiniteScroll(
    props: ComponentProps<typeof InertiaInfiniteScroll>,
) {
    const embed = useContext(EmbedScrollContext);
    if (!embed) return <InertiaInfiniteScroll {...props} />;

    return <EmbedScroll api={embed} {...props} />;
}

function EmbedScroll({
    api,
    data,
    loading,
    className,
    children,
}: ComponentProps<typeof InertiaInfiniteScroll> & { api: ScrollApi }) {
    const sentinel = useRef<HTMLDivElement>(null);
    const [busy, setBusy] = useState(false);
    const name = String(data);
    const hasMore = !!api.meta(name)?.nextPage;

    useEffect(() => {
        const el = sentinel.current;
        if (!el || !hasMore) return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting || busy) return;
                setBusy(true);
                void api.more(name).finally(() => setBusy(false));
            },
            { rootMargin: '400px' },
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [api, name, hasMore, busy]);

    return (
        <>
            <div className={className}>{children as ReactNode}</div>
            {hasMore && <div ref={sentinel} />}
            {busy && (loading as ReactNode)}
        </>
    );
}
