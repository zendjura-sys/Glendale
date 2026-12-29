import { router } from '@inertiajs/react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { tr } from '@/lib/i18n';

/** Сирі відповіді nginx/сервера (504, 502, 503…) не показуємо вікном з HTML — лише зрозумілий тост. */
export function useHttpErrorToast(): void {
    useEffect(() => {
        return router.on('httpException', (event) => {
            const status = event.detail.response.status;

            // Сесія застаріла (CSRF) — просто оновлюємо сторінку.
            if (status === 419) {
                event.preventDefault();
                window.location.reload();
                return;
            }

            // Під час розробки лишаємо вікно Laravel з трасою помилки.
            if (import.meta.env.DEV && status < 502) {
                return;
            }

            event.preventDefault();
            const busy = status === 502 || status === 503 || status === 504;
            toast.error(
                status === 503
                    ? tr('Сайт оновлюється')
                    : busy
                      ? tr('Сервер не відповів вчасно')
                      : tr('Щось пішло не так. Спробуйте ще раз.'),
                {
                    id: 'http-exception',
                    description:
                        status === 503
                            ? tr(
                                  'Це кілька секунд. Набране лишається на сторінці.',
                              )
                            : tr('Спробуйте ще раз за мить.'),
                    action: {
                        label: tr('Повторити'),
                        onClick: () => router.reload(),
                    },
                },
            );
        });
    }, []);
}
