/**
 * Обкладинка чи аватар «переїжджає» з картки на сторінку (ПК, де працюють View Transitions).
 *
 * Картки нічого не позначають: беремо найбільшу картинку посилання, яке щойно натиснули.
 * Сторінка позначає місце посадки класом `gc-art-landing`.
 */
const NAME = 'gc-art';
const PAGES = /^\/(u|games|families|f)\/[^/]+\/?$|^\/music\/album$/;

let picked: { art: HTMLElement; at: number } | null = null;

/** Найбільша картинка в посиланні або `null`, якщо посилання веде не на альбом, профіль, гру чи сім’ю. */
export function artOf(target: Element | null): HTMLElement | null {
    const link = target?.closest<HTMLAnchorElement>('a[href]');
    if (!link || !PAGES.test(new URL(link.href, location.href).pathname))
        return null;
    let best: HTMLElement | null = null;
    let area = 24 * 24 - 1;
    for (const img of link.querySelectorAll<HTMLElement>('img')) {
        const box = img.getBoundingClientRect();
        if (box.width * box.height > area) {
            best = img;
            area = box.width * box.height;
        }
    }

    return best;
}

export function watchSharedArt() {
    document.addEventListener(
        'click',
        (event) => {
            const art = artOf(event.target as Element | null);
            picked = art && { art, at: performance.now() };
        },
        true,
    );
}

/** Перед знімком старої сторінки. Повертає дію для нової сторінки й прибирання після переходу. */
export function liftArt(): { land: () => void; clear: () => void } | null {
    const from = picked;
    picked = null;
    // Довге завантаження — картку вже могли прогорнути чи забути.
    if (!from?.art.isConnected || performance.now() - from.at > 4000)
        return null;
    from.art.style.viewTransitionName = NAME;
    let landing: HTMLElement | null = null;

    return {
        land: () => {
            from.art.style.viewTransitionName = '';
            landing = document.querySelector<HTMLElement>('.gc-art-landing');
            if (landing) landing.style.viewTransitionName = NAME;
        },
        clear: () => {
            from.art.style.viewTransitionName = '';
            if (landing) landing.style.viewTransitionName = '';
        },
    };
}
