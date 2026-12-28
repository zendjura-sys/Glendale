import { cn } from '@/lib/utils';

/**
 * Щит із «GC» та «ID» і напис PROTECT.
 * Синій градієнт напису адаптований до теми. Щит однаковий. Ті самі файли — у застосунку й ПК-програмі.
 */
export function GcIdLogo({
    className,
    size = 'md',
}: {
    className?: string;
    size?: 'sm' | 'md' | 'lg';
}) {
    const height = { sm: 'h-12', md: 'h-14', lg: 'h-24' }[size];

    return (
        <span
            role="img"
            aria-label="GC ID Protect"
            className={cn('inline-flex max-w-full select-none', className)}
        >
            <img
                src="/images/gcid/gcid-logo.svg"
                alt=""
                draggable={false}
                className={cn('gcid-for-light w-auto object-contain', height)}
            />
            <img
                src="/images/gcid/gcid-logo-dark.svg"
                alt=""
                draggable={false}
                className={cn('gcid-for-dark w-auto object-contain', height)}
            />
        </span>
    );
}

/** Лише щит GC ID — для тісних місць (футер, компактні кнопки). */
export function GcIdShield({ className }: { className?: string }) {
    return (
        <img
            src="/images/gcid/gcid-shield.svg"
            alt="GC ID"
            draggable={false}
            className={cn('h-9 w-auto shrink-0 select-none', className)}
        />
    );
}
