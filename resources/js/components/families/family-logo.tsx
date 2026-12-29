import { cn } from '@/lib/utils';

const sizes = {
    sm: 'size-9 rounded-xl text-xs',
    md: 'size-12 rounded-2xl text-sm',
    lg: 'size-16 rounded-xl text-base',
    xl: 'size-24 rounded-2xl text-2xl',
} as const;

const tones = ['bg-primary', 'bg-[#6d28d9]', 'bg-[#0e7490]', 'bg-[#a3216b]'];

export function FamilyLogo({
    family,
    size = 'md',
    className,
}: {
    family: { id?: number; tag: string; logo_url: string | null };
    size?: keyof typeof sizes;
    className?: string;
}) {
    const tone = tones[(family.id ?? family.tag.length) % tones.length];

    return (
        <span
            className={cn(
                'relative inline-flex shrink-0 overflow-hidden',
                sizes[size],
                className,
            )}
        >
            {family.logo_url ? (
                <img
                    src={family.logo_url}
                    alt={family.tag}
                    loading="lazy"
                    className="size-full object-cover"
                />
            ) : (
                <span
                    className={cn(
                        'flex size-full items-center justify-center font-display font-bold tracking-wide text-primary-foreground',
                        tone,
                    )}
                >
                    {family.tag.slice(0, 4)}
                </span>
            )}
        </span>
    );
}
