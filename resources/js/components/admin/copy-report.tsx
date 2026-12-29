import { Check, ClipboardCopy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useClipboard } from '@/hooks/use-clipboard';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Копіює текст помилки для розробника. Особисте з нього вже прибрав сервер. */
export function CopyReport({
    text,
    label,
    className,
}: {
    text: string | string[];
    label: string;
    className?: string;
}) {
    const [, copy] = useClipboard();
    const [done, setDone] = useState(false);
    useEffect(() => {
        if (!done) return;
        const timer = window.setTimeout(() => setDone(false), 2000);
        return () => window.clearTimeout(timer);
    }, [done]);
    const Icon = done ? Check : ClipboardCopy;

    return (
        <button
            type="button"
            onClick={async () => {
                const ok = await copy(
                    Array.isArray(text) ? text.join('\n\n———\n\n') : text,
                );
                setDone(ok);
                if (ok) toast.success(tr('Скопійовано. Вставте в чат.'));
                else toast.error(tr('Не вдалося скопіювати'));
            }}
            className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.08] px-3 text-sm text-white hover:bg-white/[0.12]',
                className,
            )}
        >
            <Icon className="size-4 shrink-0" />
            {label}
        </button>
    );
}
