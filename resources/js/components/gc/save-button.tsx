import { Bookmark } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';
import { toastUndo } from '@/lib/undo';

type Kind = 'post' | 'movie' | 'game' | 'server';

export function SaveButton({
    kind,
    id,
    saved,
    compact = false,
    className,
}: {
    kind: Kind;
    id: number;
    saved: boolean;
    compact?: boolean;
    className?: string;
}) {
    const [on, setOn] = useState(saved);

    const send = async () => {
        const response = await api<{ saved: boolean }>('POST', '/saved', {
            kind,
            id,
        });
        setOn(response.saved);

        return response.saved;
    };

    const toggle = async () => {
        const previous = on;
        setOn(!previous);
        try {
            if (!(await send()))
                toastUndo(tr('Прибрано зі збереженого.'), send);
        } catch {
            setOn(previous);
        }
    };

    return (
        <button
            type="button"
            onClick={toggle}
            aria-pressed={on}
            aria-label={on ? tr('Збережено') : tr('Зберегти')}
            className={cn(
                compact
                    ? 'gc-vk-pill'
                    : 'inline-flex h-11 items-center gap-2 rounded-xl bg-white/[0.08] px-4 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/15',
                on && 'text-sky-400',
                className,
            )}
        >
            <Bookmark className={cn('size-4', on && 'fill-current')} />
            {!compact && (on ? tr('Збережено') : tr('Зберегти'))}
        </button>
    );
}
