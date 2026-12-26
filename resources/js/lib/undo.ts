import { router } from '@inertiajs/react';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';

/** Видалене, яке сервер ще хвилину дозволяє повернути (T22). */
export type Undo = { kind: 'post' | 'comment' | 'photo'; id: number };

const RESTORED = 'gc:restored';

/** «Повернути» замість «Ви впевнені?»: дію вже зроблено, 5 секунд її можна скасувати. */
export function toastUndo(
    message: string,
    back: () => void | Promise<unknown>,
): void {
    toast.success(message, {
        duration: 5000,
        action: {
            label: tr('Повернути'),
            onClick: () => {
                void (async () => {
                    try {
                        await back();
                    } catch (error) {
                        toast.error(
                            error instanceof ApiError
                                ? error.message
                                : tr('Не вдалося. Спробуйте ще раз.'),
                        );
                    }
                })();
            },
        },
    });
}

export async function restore(undo: Undo): Promise<void> {
    await api('POST', '/undo', undo);
    window.dispatchEvent(new CustomEvent<Undo>(RESTORED, { detail: undo }));
}

/** Повідомлення сервера з «Повернути»: після повернення сторінка показує запис знову. */
export const toastRestore = (message: string, undo: Undo) =>
    toastUndo(message, async () => {
        await restore(undo);
        router.reload();
    });

/** Картка, що сховалась після видалення, з’являється, коли його скасували. */
export function useRestored(
    kind: Undo['kind'],
    onRestored: (id: number) => void,
): void {
    const run = useRef(onRestored);
    useEffect(() => {
        run.current = onRestored;
    });
    useEffect(() => {
        const listen = (event: Event) => {
            const undo = (event as CustomEvent<Undo>).detail;
            if (undo.kind === kind) run.current(undo.id);
        };
        window.addEventListener(RESTORED, listen);

        return () => window.removeEventListener(RESTORED, listen);
    }, [kind]);
}
