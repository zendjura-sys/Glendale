import { cn } from '@/lib/utils';

/** Знак центру налаштувань: одна родина зі щитом GC ID, у кожного центру — своя форма. */
export function CenterMark({
    center,
    className,
}: {
    center: string;
    className?: string;
}) {
    return (
        <img
            src={`/images/gcid/centers/${center}.svg`}
            alt=""
            draggable={false}
            className={cn('size-9 shrink-0 select-none', className)}
        />
    );
}
