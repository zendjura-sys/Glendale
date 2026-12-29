import { useEffect } from 'react';
import type { RefObject } from 'react';

/** Перехід із пошуку (?find=назва): прокручує до потрібного поля чи блока й на мить підсвічує. */
export function useFound(
    region: RefObject<HTMLDivElement | null>,
    url: string,
) {
    useEffect(() => {
        const name = new URLSearchParams(window.location.search)
            .get('find')
            ?.trim()
            .toLocaleLowerCase();
        if (!name) return;
        let tries = 0;
        const timer = window.setInterval(() => {
            const hit = Array.from(
                region.current?.querySelectorAll<HTMLElement>(
                    'h1,h2,h3,h4,label,legend,span,p,div,button',
                ) ?? [],
            ).find(
                (el) =>
                    el.childElementCount < 3 &&
                    el.offsetParent !== null &&
                    el.textContent
                        ?.replace(/\s+/g, ' ')
                        .trim()
                        .toLocaleLowerCase() === name,
            );
            if (!hit && ++tries < 20) return;
            window.clearInterval(timer);
            if (!hit) return;
            hit.scrollIntoView({ block: 'center' });
            hit.classList.add('gc-admin-found');
            window.setTimeout(
                () => hit.classList.remove('gc-admin-found'),
                2600,
            );
        }, 120);
        return () => window.clearInterval(timer);
    }, [region, url]);
}
