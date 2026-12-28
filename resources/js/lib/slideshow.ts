import { useCallback, useEffect, useState } from 'react';

export type Slide = { id: number; url: string; alt: string | null };

/** Скільки секунд фото на екрані. */
export const SHOW_SECONDS = [3, 5, 10] as const;

const KEY = 'gc-slideshow';

type Saved = { seconds: number; loop: boolean };

function saved(): Saved {
    try {
        const raw = JSON.parse(
            localStorage.getItem(KEY) ?? '{}',
        ) as Partial<Saved>;

        return {
            seconds: SHOW_SECONDS.find((s) => s === raw.seconds) ?? 5,
            loop: raw.loop !== false,
        };
    } catch {
        return { seconds: 5, loop: true };
    }
}

/** Куди далі; null — показ скінчився (останнє фото й не по колу). */
export function stepSlide(
    index: number,
    count: number,
    delta: 1 | -1,
    loop: boolean,
): number | null {
    const next = index + delta;
    if (count < 1) return null;
    if (next >= 0 && next < count) return next;

    return loop ? (next + count) % count : null;
}

/** Екран не гасне, поки показ іде. Після повернення до вкладки браузер відпускає замок — беремо знову. */
function useAwake(on: boolean): void {
    useEffect(() => {
        if (!on || !('wakeLock' in navigator)) return;
        let lock: WakeLockSentinel | null = null;
        let gone = false;
        const take = () => {
            if (document.visibilityState !== 'visible') return;
            navigator.wakeLock.request('screen').then(
                (l) => {
                    if (gone) void l.release();
                    else lock = l;
                },
                () => undefined,
            );
        };
        take();
        document.addEventListener('visibilitychange', take);

        return () => {
            gone = true;
            document.removeEventListener('visibilitychange', take);
            void lock?.release();
        };
    }, [on]);
}

/** Показ альбому (T111): відлік починається, лише коли фото вже видно, тож повільна мережа кадрів не з’їдає. */
export function useSlideshow(slides: Slide[]) {
    const [index, setIndex] = useState(0);
    const [playing, setPlaying] = useState(true);
    const [ready, setReady] = useState<number | null>(null);
    const [failed, setFailed] = useState(0);
    const [prefs, setPrefs] = useState(saved);
    const count = slides.length;
    const slide = slides[index];
    const following = stepSlide(index, count, 1, prefs.loop);

    const go = useCallback(
        (delta: 1 | -1) => {
            const next = stepSlide(index, count, delta, prefs.loop);
            if (next === null) setPlaying(false);
            else setIndex(next);
        },
        [index, count, prefs.loop],
    );
    const toggle = useCallback(() => {
        // «Далі» наприкінці показу — почати спочатку.
        if (!playing && stepSlide(index, count, 1, prefs.loop) === null)
            setIndex(0);
        setPlaying(!playing);
    }, [playing, index, count, prefs.loop]);

    useEffect(() => {
        if (!playing || count < 2 || ready !== slide?.id) return;
        const timer = window.setTimeout(() => go(1), prefs.seconds * 1000);

        return () => window.clearTimeout(timer);
    }, [playing, count, ready, slide?.id, go, prefs.seconds]);

    useEffect(() => {
        const key = (event: KeyboardEvent) => {
            if ((event.target as HTMLElement).closest('input, select')) return;
            if (event.key === ' ') {
                event.preventDefault();
                // Пробіл на кнопці з фокусом інакше натиснув би ще й її.
                (document.activeElement as HTMLElement | null)?.blur();
                toggle();
            } else if (event.key === 'ArrowRight') go(1);
            else if (event.key === 'ArrowLeft') go(-1);
        };
        window.addEventListener('keydown', key);

        return () => window.removeEventListener('keydown', key);
    }, [go, toggle]);

    useAwake(playing && count > 1);

    const save = (next: Partial<Saved>) => {
        const value = { ...prefs, ...next };
        setPrefs(value);
        try {
            localStorage.setItem(KEY, JSON.stringify(value));
        } catch {
            // Без сховища вибір діє до закриття.
        }
    };

    return {
        slide,
        next: following === null ? undefined : slides[following],
        index,
        count,
        playing,
        ...prefs,
        go,
        toggle,
        save,
        loaded: () => {
            setFailed(0);
            setReady(slide?.id ?? null);
        },
        /** Фото не відкрилося — далі; якщо не відкрилося жодне, зупиняємося. */
        broken: () => {
            if (failed + 1 >= count) setPlaying(false);
            else {
                setFailed(failed + 1);
                go(1);
            }
        },
    };
}
