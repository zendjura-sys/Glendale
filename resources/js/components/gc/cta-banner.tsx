import type { ReactNode } from 'react';
import type { Line } from '@/lib/lines';
import { cn } from '@/lib/utils';

/**
 * Банер із закликом: одна думка й одна-дві дії. `tone="solid"` — головний на сторінці (суцільний синій),
 * `tone="quiet"` — всередині розділу. Картинка праворуч виходить за нижній край банера.
 */
export function CtaBanner({
    title,
    text,
    actions,
    image,
    tone = 'quiet',
    line,
    className,
}: {
    title: string;
    text?: ReactNode;
    actions: ReactNode;
    image?: ReactNode;
    tone?: 'solid' | 'quiet';
    line?: Line;
    className?: string;
}) {
    return (
        <section
            className={cn('gc-cta', className)}
            data-tone={tone}
            data-line={line}
        >
            <div className="gc-cta__body">
                <h2>{title}</h2>
                {text && <p>{text}</p>}
                <div className="gc-cta__actions">{actions}</div>
            </div>
            {image && <div className="gc-cta__image">{image}</div>}
        </section>
    );
}
