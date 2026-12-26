import { cn } from '@/lib/utils';
import type { ClanCard } from '@/types';

export function ClanLogo({
    clan,
    size = 'md',
}: {
    clan: Pick<ClanCard, 'logo_url' | 'tag'>;
    size?: 'sm' | 'md' | 'lg';
}) {
    const box = {
        sm: 'size-9 text-xs rounded-lg',
        md: 'size-12 text-xs rounded-xl',
        lg: 'size-20 text-lg rounded-2xl',
    }[size];

    return (
        <span
            className={cn(
                'flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br from-gc-blue/40 to-gc-violet-400/40 font-bold text-white',
                box,
            )}
        >
            {clan.logo_url ? (
                <img
                    loading="lazy"
                    decoding="async"
                    src={clan.logo_url}
                    alt=""
                    className="size-full object-cover"
                />
            ) : (
                clan.tag
            )}
        </span>
    );
}
