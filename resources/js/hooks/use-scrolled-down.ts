import { useEffect, useState } from 'react';

/**
 * Чи людина зараз гортає вниз. Напрям міняється лише після 12 px руху, щоб панель не блимала від тремтіння пальця;
 * біля верху й низу сторінки завжди false: там панель показуємо повністю.
 */
export function useScrolledDown(active: boolean): boolean {
    const [down, setDown] = useState(false);
    useEffect(() => {
        if (!active) return;
        let anchor = window.scrollY;
        const onScroll = () => {
            const y = window.scrollY;
            const end =
                y + window.innerHeight >=
                document.documentElement.scrollHeight - 24;
            if (y < 80 || end) {
                anchor = y;
                setDown(false);
            } else if (Math.abs(y - anchor) > 12) {
                setDown(y > anchor);
                anchor = y;
            }
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, [active]);
    return active && down;
}
