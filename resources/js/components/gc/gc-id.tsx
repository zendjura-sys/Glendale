import { cn } from '@/lib/utils';

/**
 * Лого GC ID — готовий значок (щит із «GC» і доріжками плати) і напис «GC ID».
 * Світла тема — темно-синій напис, темна — білий; щит однаковий. Ті самі файли — у застосунку й ПК-програмі.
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
            aria-label="GC ID"
            className={cn('inline-flex shrink-0 select-none', className)}
        >
            <img
                src="/images/gcid/gcid-logo.png"
                alt=""
                draggable={false}
                className={cn('gcid-for-light w-auto', height)}
            />
            <img
                src="/images/gcid/gcid-logo-dark.png"
                alt=""
                draggable={false}
                className={cn('gcid-for-dark w-auto', height)}
            />
        </span>
    );
}

/** Лише щит GC ID — для тісних місць (картка входу на смартфоні, футер). */
export function GcIdShield({ className }: { className?: string }) {
    return (
        <img
            src="/images/gcid/gcid-shield.png"
            alt="GC ID"
            draggable={false}
            className={cn('h-9 w-auto shrink-0 select-none', className)}
        />
    );
}
