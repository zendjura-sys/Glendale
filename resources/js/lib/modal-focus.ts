/**
 * Фокус у власних вікнах сайту (role="dialog" aria-modal="true" без Radix): відкрилося — фокус усередині,
 * Tab ходить лише вікном, закрилося — фокус повертається туди, звідки його відкрили.
 * data-modal-dismiss на вікні: Escape робить те саме, що натискання на тло.
 * Вікна Radix роблять це самі, тому їх не чіпаємо.
 */
const MODAL =
    '[role="dialog"][aria-modal="true"]:not([data-slot]):not([data-radix-dialog-content])';
const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, video[controls], audio[controls], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

function visible(element: HTMLElement): boolean {
    return (
        element.getClientRects().length > 0 &&
        getComputedStyle(element).visibility !== 'hidden'
    );
}

/** Елементи вікна, до яких можна дійти клавішею Tab. */
export function focusables(modal: HTMLElement): HTMLElement[] {
    return [...modal.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
}

/** Останнє відкрите власне вікно, якщо над ним немає вікна Radix. */
function topModal(): HTMLElement | null {
    if (document.querySelector('[role="dialog"][data-state="open"]')) {
        return null;
    }

    return (
        [...document.querySelectorAll<HTMLElement>(MODAL)]
            .filter(visible)
            .at(-1) ?? null
    );
}

function focusInside(modal: HTMLElement): void {
    if (modal.contains(document.activeElement)) return;
    const target = focusables(modal)[0];
    if (target) {
        target.focus({ preventScroll: true });

        return;
    }
    modal.tabIndex = -1;
    modal.focus({ preventScroll: true });
}

export function installModalFocus(): void {
    if (typeof document === 'undefined') return;

    let current: HTMLElement | null = null;
    let opener: HTMLElement | null = null;
    // Фокус до відкриття вікна: коли спостерігач спрацює, autofocus уже міг його забрати.
    let lastOutside: HTMLElement | null = null;

    document.addEventListener('focusin', (event) => {
        const target = event.target as HTMLElement;
        if (!target.closest(MODAL)) lastOutside = target;
    });

    document.addEventListener('keydown', (event) => {
        if (event.defaultPrevented) return;
        if (event.key !== 'Tab' && event.key !== 'Escape') return;
        const modal = topModal();
        if (!modal) return;
        if (event.key === 'Escape') {
            // Вікно, що закривається натисканням на тло, закриває й Escape.
            if ('modalDismiss' in modal.dataset) modal.click();

            return;
        }
        const items = focusables(modal);
        const edge = event.shiftKey ? items[0] : items.at(-1);
        const active = document.activeElement;
        if (items.length === 0) {
            event.preventDefault();
        } else if (!modal.contains(active) || active === edge) {
            event.preventDefault();
            (event.shiftKey ? items.at(-1) : items[0])?.focus();
        }
    });

    new MutationObserver(() => {
        if (current?.isConnected) return;
        const modal = topModal();
        if (current && !modal) {
            const back = opener;
            current = null;
            opener = null;
            // Повертаємо, лише якщо людина не перейшла далі сама.
            if (back?.isConnected && document.activeElement === document.body) {
                back.focus({ preventScroll: true });
            }

            return;
        }
        if (!modal) return;
        opener ??= lastOutside;
        current = modal;
        focusInside(modal);
    }).observe(document.body, { childList: true, subtree: true });
}
