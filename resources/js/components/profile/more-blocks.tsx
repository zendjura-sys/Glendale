import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * Блоки сторінки: головні одразу, решта — за кнопкою. Скільки видно, рахує CSS (.gc-more у base.css):
 * частина блоків порожня й нічого не малює, тож наперед кількість невідома.
 */
export function MoreBlocks({ children }: { children: ReactNode }) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <div className="gc-more space-y-4" data-open={open || undefined}>
                {children}
            </div>
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="gc-more__toggle gc-solid min-h-11 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-medium text-white/75 hover:text-white"
            >
                {open ? tr('Згорнути') : tr('Показати більше про людину')}
                <ChevronDown
                    className={cn(
                        'size-4 transition-transform motion-reduce:transition-none',
                        open && 'rotate-180',
                    )}
                />
            </button>
        </>
    );
}
