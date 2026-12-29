import { useEffect, useRef } from 'react';

const open: symbol[] = [];

/**
 * Esc закриває верхнє вікно, а не сторінку під ним: без цього «назад» спрацьовував під відкритим вікном.
 * Слухаємо document — після полів самого вікна, але раніше за навігацію, яка слухає window.
 */
export function useEscape(onClose: () => void, active = true): void {
    const close = useRef(onClose);
    useEffect(() => {
        close.current = onClose;
    });
    useEffect(() => {
        if (!active) return;
        const me = Symbol('вікно');
        open.push(me);
        const press = (e: KeyboardEvent): void => {
            if (e.key !== 'Escape' || e.defaultPrevented || open[open.length - 1] !== me) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            close.current();
        };
        document.addEventListener('keydown', press);
        return () => {
            document.removeEventListener('keydown', press);
            open.splice(open.indexOf(me), 1);
        };
    }, [active]);
}
