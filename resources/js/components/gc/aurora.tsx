import { cn } from '@/lib/utils';

/**
 * Спокійне полотно сайту: рівний тон і ледь помітне світло кольору поточної лінії вгорі
 * (resources/css/lines.css, .gc-aurora). Без розмиття й руху, тож нічого не коштує відеокарті.
 */
export function Aurora({
    className,
    intense = false,
}: {
    className?: string;
    intense?: boolean;
}) {
    return (
        <div
            aria-hidden
            className={cn(
                'gc-aurora pointer-events-none fixed inset-0 -z-10',
                intense && 'gc-aurora--intense',
                className,
            )}
        />
    );
}
