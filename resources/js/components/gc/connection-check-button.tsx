import { Activity } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { toast } from 'sonner';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const loadDialog = () =>
    import('@/components/gc/connection-check').then((m) => m.default);

/** «Перевірити зв’язок». Вікно довантажуємо заздалегідь: коли інтернет зникне, буде пізно. */
export function ConnectionCheckButton({ className }: { className?: string }) {
    const [Dialog, setDialog] = useState<ComponentType<{
        onClose: () => void;
    }> | null>(null);
    useEffect(() => {
        const timer = setTimeout(
            () => void loadDialog().catch(() => null),
            1_000,
        );

        return () => clearTimeout(timer);
    }, []);
    const open = () =>
        void loadDialog().then(
            (Loaded) => setDialog(() => Loaded),
            () =>
                toast.error(
                    tr('Немає зв’язку. Перевірте Wi-Fi чи мобільний інтернет.'),
                ),
        );

    return (
        <>
            <button
                type="button"
                onClick={open}
                className={cn('gc-ghost-btn inline-flex', className)}
            >
                <Activity className="size-4" />
                {tr('Перевірити зв’язок')}
            </button>
            {Dialog && <Dialog onClose={() => setDialog(null)} />}
        </>
    );
}
