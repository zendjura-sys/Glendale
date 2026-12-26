import { useEffect, useRef } from 'react';

/**
 * Зберігає форму саму: через [delay] після останньої зміни. Поки попередній запит триває — чекає, потім
 * надсилає новіше. Той самий набір даних удруге не надсилає: після помилки сервера не зациклиться.
 */
export function useAutoSave(
    data: object,
    saved: object,
    busy: boolean,
    save: () => void,
    delay = 500,
): void {
    const run = useRef(save);
    run.current = save;
    const tried = useRef<object | null>(null);
    const dirty = JSON.stringify(data) !== JSON.stringify(saved);
    // Файл у JSON порожній, тож новий набір даних пізнаємо за посиланням.
    useEffect(() => {
        if (!dirty || busy || tried.current === data) return;
        const timer = window.setTimeout(() => {
            tried.current = data;
            run.current();
        }, delay);
        return () => window.clearTimeout(timer);
    }, [data, dirty, busy, delay]);
}
