import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';

/**
 * Заглушки частин сторінки: список, записи, сітка, текст, бульбашки. Цілу сторінку показує
 * SkeletonFrame за зліпком справжньої (lib/skeleton-memory.ts).
 */

/** Один брусок-заглушка. */
export function Sk({ className }: { className?: string }) {
    return (
        <span aria-hidden className={cn('skeleton rounded-md', className)} />
    );
}

function times(count: number) {
    return Array.from({ length: count }, (_, i) => i);
}

/** Рядок «аватар + два рядки тексту» — люди, сповіщення, бесіди, учасники. */
export function RowSkeleton({
    avatar = 'circle',
    action = false,
}: {
    avatar?: 'circle' | 'square' | 'none';
    action?: boolean;
}) {
    return (
        <div className="flex items-center gap-3">
            {avatar !== 'none' && (
                <Sk
                    className={cn(
                        'size-11 shrink-0',
                        avatar === 'circle' ? 'rounded-full' : 'rounded-xl',
                    )}
                />
            )}
            <span className="min-w-0 flex-1 space-y-2">
                <Sk className="h-3.5 w-2/5" />
                <Sk className="h-3 w-3/5" />
            </span>
            {action && <Sk className="h-8 w-20 shrink-0 rounded-xl" />}
        </div>
    );
}

export function ListSkeleton({
    rows = 6,
    avatar = 'circle',
    action = false,
    card = true,
}: {
    rows?: number;
    avatar?: 'circle' | 'square' | 'none';
    action?: boolean;
    card?: boolean;
}) {
    return (
        <div
            role="status"
            aria-label={tr('Завантаження')}
            className={cn(
                'space-y-4',
                card && 'gc-solid rounded-2xl p-4 sm:p-5',
            )}
        >
            {times(rows).map((i) => (
                <RowSkeleton key={i} avatar={avatar} action={action} />
            ))}
        </div>
    );
}

/** Запис стрічки: автор, текст, медіа, дії. */
export function PostSkeleton({ card = false }: { card?: boolean }) {
    return (
        <div
            className={cn(
                'gc-post space-y-4 px-1 py-5 sm:px-2',
                card && 'gc-solid rounded-2xl px-4 sm:px-5',
            )}
        >
            <div className="flex items-center gap-3">
                <Sk className="size-11 rounded-full" />
                <span className="flex-1 space-y-2">
                    <Sk className="h-3.5 w-40 rounded" />
                    <Sk className="h-3 w-24 rounded" />
                </span>
            </div>
            <Sk className="h-3.5 w-full rounded" />
            <Sk className="h-3.5 w-4/5 rounded" />
            <Sk className="h-56 w-full rounded-[10px]" />
            <div className="flex gap-2">
                <Sk className="h-8 w-16 rounded-full" />
                <Sk className="h-8 w-16 rounded-full" />
                <Sk className="h-8 w-16 rounded-full" />
            </div>
        </div>
    );
}

export function FeedSkeleton({ count = 3 }: { count?: number }) {
    return (
        <div
            role="status"
            aria-label={tr('Завантаження')}
            className="space-y-4"
        >
            {times(count).map((i) => (
                <PostSkeleton key={i} card />
            ))}
        </div>
    );
}

/** Сітка карток з обкладинками: ігри, аніме й кіно (постер), альбоми й фото (квадрат), спільноти (широкі). */
export function GridSkeleton({
    count = 12,
    shape = 'poster',
}: {
    count?: number;
    shape?: 'poster' | 'square' | 'wide' | 'card';
}) {
    return (
        <div
            role="status"
            aria-label={tr('Завантаження')}
            className={cn(
                'grid gap-3 sm:gap-4',
                shape === 'wide'
                    ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
                    : shape === 'card'
                      ? 'grid-cols-2 lg:grid-cols-4'
                      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
            )}
        >
            {times(count).map((i) => (
                <div key={i} className="gc-solid space-y-3 rounded-2xl p-2.5">
                    <Sk
                        className={cn(
                            'w-full rounded-xl',
                            shape === 'poster' && 'aspect-[3/4]',
                            shape === 'square' && 'aspect-square',
                            shape === 'wide' && 'aspect-[16/7]',
                            shape === 'card' && 'aspect-[4/3]',
                        )}
                    />
                    <span className="block space-y-2 px-1 pb-1">
                        <Sk className="h-3.5 w-4/5" />
                        <Sk className="h-3 w-1/2" />
                    </span>
                </div>
            ))}
        </div>
    );
}

/** Кілька рядків тексту — підсумок, опис, вміст документа. */
export function TextSkeleton({
    lines = 4,
    className,
}: {
    lines?: number;
    className?: string;
}) {
    const widths = ['w-full', 'w-11/12', 'w-4/5', 'w-full', 'w-3/4', 'w-5/6'];

    return (
        <div
            role="status"
            aria-label={tr('Завантаження')}
            className={cn('space-y-2.5', className)}
        >
            {times(lines).map((i) => (
                <Sk
                    key={i}
                    className={cn(
                        'h-3.5',
                        i === lines - 1 ? 'w-1/2' : widths[i % widths.length],
                    )}
                />
            ))}
        </div>
    );
}

/** Бульбашки чату — коли догружаються старіші повідомлення. */
export function BubblesSkeleton({ count = 2 }: { count?: number }) {
    return (
        <div
            role="status"
            aria-label={tr('Завантаження')}
            className="space-y-3 px-4"
        >
            {times(count).map((i) => (
                <div
                    key={i}
                    className={cn(
                        'flex items-end gap-2',
                        i % 2 === 1 && 'justify-end',
                    )}
                >
                    {i % 2 === 0 && <Sk className="size-8 rounded-full" />}
                    <Sk
                        className={cn(
                            'h-11 rounded-2xl',
                            i % 2 ? 'w-1/3' : 'w-2/5',
                        )}
                    />
                </div>
            ))}
        </div>
    );
}
