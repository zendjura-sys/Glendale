import { Check, CircleAlert, Info, LoaderCircle, X } from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { useFlashToast } from '@/hooks/use-flash-toast';
import { useHttpErrorToast } from '@/hooks/use-http-error-toast';
import { tr } from '@/lib/i18n';

/** Скільки тост лишається на екрані (стільки ж іде смужка внизу тосту). */
const DURATION = 4500;
/**
 * Статусні повідомлення «Лобі v2»: капсула вгорі по центру під шапкою з кольоровою крапкою стану
 * (індиго — інформація, смарагд — успіх, бурштин — увага, троянда — помилка). Вигляд — `.gc-toast`.
 */
function Toaster({ ...props }: ToasterProps) {
    useFlashToast();
    useHttpErrorToast();

    return (
        <Sonner
            className="toaster group"
            position="top-center"
            offset={{ top: 'calc(env(safe-area-inset-top) + 68px)' }}
            mobileOffset={{
                top: 'calc(env(safe-area-inset-top) + 64px)',
                left: 12,
                right: 12,
            }}
            visibleToasts={4}
            gap={10}
            duration={DURATION}
            closeButton
            containerAriaLabel={tr('Сповіщення')}
            style={
                {
                    '--gc-toast-duration': `${DURATION}ms`,
                } as React.CSSProperties
            }
            icons={{
                success: <Check />,
                error: <X />,
                warning: <CircleAlert data-mark />,
                info: <Info data-mark />,
                loading: <LoaderCircle className="animate-spin" />,
                close: <X />,
            }}
            toastOptions={{
                unstyled: true,
                classNames: {
                    toast: 'gc-toast',
                    icon: 'gc-toast__icon',
                    content: 'gc-toast__content',
                    title: 'gc-toast__title',
                    description: 'gc-toast__description',
                    closeButton: 'gc-toast__close',
                    actionButton: 'gc-toast__action',
                    cancelButton: 'gc-toast__cancel',
                },
            }}
            {...props}
        />
    );
}

export { Toaster };
