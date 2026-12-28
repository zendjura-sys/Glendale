import { memo } from 'react';
import { tr } from '@/lib/i18n';
import type { Shape } from '@/lib/skeleton-memory';
import { cn } from '@/lib/utils';
import { ListSkeleton } from '@/components/gc/skeletons';

/** Скелетон за зліпком справжньої сторінки: картки стоять, вміст тихо дихає. Без зліпка — звичайний список. */
export const SkeletonFrame = memo(function SkeletonFrame({
    shapes,
}: {
    shapes: Shape[] | null;
}) {
    if (!shapes) return <ListSkeleton rows={8} />;
    const layer = (content: boolean) =>
        shapes.map(([kind, x, y, width, height, radius], i) =>
            (kind === 2) === content ? (
                <span
                    key={i}
                    data-kind={kind}
                    style={{
                        left: `${x / 10}%`,
                        top: y,
                        width: `${width / 10}%`,
                        height,
                        borderRadius: radius,
                    }}
                />
            ) : null,
        );

    return (
        <div
            role="status"
            aria-label={tr('Завантаження')}
            className="gc-frame"
            style={{
                height: Math.max(...shapes.map(([, , y, , h]) => y + h)),
            }}
        >
            <div className="gc-frame__cards">{layer(false)}</div>
            <div className={cn('gc-frame__content')}>{layer(true)}</div>
        </div>
    );
});
