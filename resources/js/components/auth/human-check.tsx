import { useEffect, useRef } from 'react';
import { solveHumanCheck } from '@/lib/human-check';

/** Задача діє 30 хвилин на сервері — беремо нову завчасно. */
const FRESH_MS = 20 * 60_000;

/**
 * Приховане поле форми гостя: задача розв’язується, поки людина пише. Натиснули раніше —
 * надсилання трохи чекає. Після кожної спроби береться нова: одна відповідь діє один раз.
 */
export function HumanCheck() {
    const field = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const input = field.current;
        const form = input?.form;
        if (!input || !form) return;
        let alive = true;
        let pending: Promise<void> | null = null;
        let solvedAt = 0;

        const solve = () =>
            (pending ??= solveHumanCheck()
                .then((answer) => {
                    if (!alive) return;
                    input.value = answer;
                    solvedAt = Date.now();
                })
                // Немає зв’язку: форма надішлеться без відповіді, і сервер пояснить, що робити.
                .catch(() => {})
                .finally(() => {
                    pending = null;
                }));

        const onSubmit = (event: SubmitEvent) => {
            if (input.value && Date.now() - solvedAt < FRESH_MS) {
                delete form.dataset.humanWait;
                setTimeout(() => {
                    input.value = '';
                    if (alive) void solve();
                });
                return;
            }
            if (form.dataset.humanWait === 'done') {
                delete form.dataset.humanWait;
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (form.dataset.humanWait) return;
            form.dataset.humanWait = 'solving';
            void solve().then(() => {
                form.dataset.humanWait = 'done';
                if (alive) form.requestSubmit();
            });
        };

        void solve();
        form.addEventListener('submit', onSubmit);
        return () => {
            alive = false;
            form.removeEventListener('submit', onSubmit);
        };
    }, []);

    return <input ref={field} type="hidden" name="human" />;
}
