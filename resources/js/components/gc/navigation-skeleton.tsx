import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { SkeletonFrame } from '@/components/gc/skeleton-frame';
import {
    capture,
    loadBundled,
    remember,
    shapesFor,
} from '@/lib/skeleton-memory';
import type { Shape } from '@/lib/skeleton-memory';
import { isPrefetchReady, isPrefetching } from '@/lib/prefetch';

/** Звичайна затримка: скелетон лише якщо відповідь справді довго йде. */
const DELAY_COLD = 160;
/** Prefetch уже летить — трохи довше тримаємо стару сторінку, часто встигає. */
const DELAY_WARM = 280;
/** Коли знімати зліпок: дані й картинки вже стали на місця. */
const CAPTURE_AFTER = 1400;

/**
 * Поки йде перехід на іншу сторінку, замість старого вмісту — скелетон нової сторінки
 * за зліпком, який зняли, коли людина бачила її востаннє. Сама сторінка лишається змонтованою
 * й прихованою: якщо перехід скасують, вона повернеться без втрати стану.
 *
 * Якщо дані вже в кеші prefetch — скелетон не показуємо (миттєвий безшовний своп).
 */
export function NavigationSkeleton({ children }: { children: ReactNode }) {
    const [frame, setFrame] = useState<{ shapes: Shape[] | null } | null>(null);
    const content = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let timer: number | undefined;
        /** Звідки йдемо: «navigate» шле й фонове оновлення цієї самої сторінки. */
        let from = '';
        const stop = () => {
            window.clearTimeout(timer);
            setFrame(null);
        };
        // «before», а не «start»: перехід на вже підтягнуту (prefetch) сторінку, що ще вантажиться, «start» не надсилає.
        const offStart = router.on('before', (event) => {
            const visit = event.detail.visit;
            const target = visit.url;
            // Лише справжній перехід: GET на іншу адресу, без часткового перезавантаження й префетчу.
            if (
                visit.method !== 'get' ||
                visit.only.length > 0 ||
                visit.prefetch ||
                target.pathname === window.location.pathname
            ) {
                return;
            }
            from = window.location.pathname;
            const href = target.pathname + target.search;
            // Кеш уже є — Inertia віддасть сторінку одразу, скелетон лише блимав би.
            if (isPrefetchReady(href)) {
                window.clearTimeout(timer);
                setFrame(null);
                return;
            }
            window.clearTimeout(timer);
            const delay = isPrefetching(href) ? DELAY_WARM : DELAY_COLD;
            timer = window.setTimeout(() => {
                // Інший обробник міг скасувати перехід (напр., незбережені зміни).
                if (!event.defaultPrevented) {
                    setFrame({ shapes: shapesFor(target.pathname) });
                }
            }, delay);
        });
        // Фонове оновлення частини сторінки не має ховати скелетон справжнього переходу.
        const offFinish = router.on('finish', (event) => {
            const { only, prefetch } = event.detail.visit;
            if (only.length === 0 && !prefetch) stop();
        });
        const offError = router.on('networkError', stop);
        const offNavigate = router.on('navigate', (event) => {
            const { url } = event.detail.page;
            if (new URL(url, window.location.origin).pathname !== from) stop();
        });
        // Для перевірки й автотестів: показати скелетон адреси без переходу
        // (window.dispatchEvent(new CustomEvent('gc:skeleton', { detail: '/feed' })), null — сховати).
        const onProbe = (event: Event) => {
            const path = (event as CustomEvent<string | null>).detail;
            from = window.location.pathname;
            setFrame(path ? { shapes: shapesFor(path) } : null);
        };
        window.addEventListener('gc:skeleton', onProbe);

        return () => {
            window.clearTimeout(timer);
            offStart();
            offFinish();
            offError();
            offNavigate();
            window.removeEventListener('gc:skeleton', onProbe);
        };
    }, []);

    useEffect(() => {
        void loadBundled().catch(() => undefined);
        let timer: number | undefined;
        const shoot = (): Shape[] | null => {
            const root = content.current;
            const box = root?.parentElement;
            const first = root?.firstElementChild;
            if (!root || !box || !first || root.hidden) return null;
            const style = getComputedStyle(box);
            const left =
                box.getBoundingClientRect().left +
                parseFloat(style.paddingLeft);
            const width =
                box.clientWidth -
                parseFloat(style.paddingLeft) -
                parseFloat(style.paddingRight);

            return capture(
                root,
                left,
                first.getBoundingClientRect().top,
                width,
            );
        };
        const plan = (path: string, component: string) => {
            window.clearTimeout(timer);
            let last = '';
            let tries = 0;
            const run = () => {
                // Лише верх сторінки, на якій ніхто не прокручував і не відкрив вікно.
                if (
                    window.scrollY > 40 ||
                    window.location.pathname !== path ||
                    document.querySelector('[role="dialog"]')
                ) {
                    return;
                }
                const shapes = shoot();
                const now = JSON.stringify(shapes);
                // Два однакові зняття поспіль: анімації закінчились, дані стали на місця.
                if (shapes && now === last) {
                    remember(path, component, shapes);
                } else if (++tries < 5) {
                    last = now;
                    timer = window.setTimeout(idle, 700);
                }
            };
            const idle = () => {
                if ('requestIdleCallback' in window) {
                    window.requestIdleCallback(run, { timeout: 3000 });
                } else {
                    run();
                }
            };
            timer = window.setTimeout(idle, CAPTURE_AFTER);
        };
        const off = router.on('navigate', (event) => {
            const { component, url } = event.detail.page;
            plan(new URL(url, window.location.origin).pathname, component);
        });
        // Для scripts/skeletons.mjs: зняти зліпок зараз.
        const onShoot = (event: Event) => {
            (event as CustomEvent<(shapes: Shape[] | null) => void>).detail(
                shoot(),
            );
        };
        window.addEventListener('gc:skeleton-shoot', onShoot);

        return () => {
            window.clearTimeout(timer);
            off();
            window.removeEventListener('gc:skeleton-shoot', onShoot);
        };
    }, []);

    return (
        <>
            {frame && (
                <div
                    className="gc-nav-skeleton"
                    aria-busy="true"
                    aria-live="polite"
                >
                    <SkeletonFrame shapes={frame.shapes} />
                </div>
            )}
            <div ref={content} hidden={frame !== null} className="contents">
                {children}
            </div>
        </>
    );
}
