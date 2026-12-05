import { cn } from '@/lib/utils';

/**
 * Знак GC ID — єдиного облікового запису GameCon: заокруглений квадрат індиго з «G»,
 * у який вписано замкову щілину (ключ до всіх застосунків GameCon). Той самий малюнок —
 * у застосунку, на годиннику й у ПК-програмі.
 */
export function GcIdMark({
    className,
    title,
}: {
    className?: string;
    title?: string;
}) {
    return (
        <svg
            viewBox="0 0 40 40"
            role={title ? 'img' : undefined}
            aria-hidden={title ? undefined : true}
            aria-label={title}
            className={cn('size-9 shrink-0', className)}
        >
            <defs>
                <linearGradient id="gcid-fill" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#7c95ff" />
                    <stop offset="1" stopColor="#4f63e0" />
                </linearGradient>
            </defs>
            <rect width="40" height="40" rx="11" fill="url(#gcid-fill)" />
            <rect
                x="0.5"
                y="0.5"
                width="39"
                height="39"
                rx="10.5"
                fill="none"
                stroke="#fff"
                strokeOpacity="0.22"
            />
            <path
                d="M28.5 13.2A10.2 10.2 0 1 0 30.2 21.4H21.2"
                fill="none"
                stroke="#fff"
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle cx="20" cy="18.6" r="2.1" fill="#fff" />
            <path
                d="M20 19.6v4.2"
                stroke="#fff"
                strokeWidth="2.1"
                strokeLinecap="round"
            />
        </svg>
    );
}

/** Значок «GC + відбиток» у кутку слова ID — як на референсі. */
function FingerprintBadge({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 30 18" aria-hidden className={className}>
            <rect
                x="0.75"
                y="0.75"
                width="28.5"
                height="16.5"
                rx="4"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.55"
                strokeWidth="1.2"
            />
            <text
                x="4"
                y="11.6"
                fontSize="7"
                fontWeight="700"
                fill="currentColor"
                fillOpacity="0.8"
                fontFamily="inherit"
            >
                GC
            </text>
            <g
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                strokeLinecap="round"
                strokeOpacity="0.75"
            >
                <path d="M18.5 13.5c-.6-1-.8-2.1-.8-3.2a3 3 0 0 1 6 0" />
                <path d="M20.6 14c-.4-.9-.6-1.9-.6-3a1.3 1.3 0 0 1 2.6 0c0 1 .3 2 .8 2.8" />
                <path d="M16.6 12.4c-.3-.7-.4-1.4-.4-2.2a4.8 4.8 0 0 1 8.9-2.5" />
            </g>
        </svg>
    );
}

/**
 * Лого GC ID без зайвого тексту: синє градієнтне «GC», жирне «ID» і значок «GC + відбиток».
 * Колір «ID» і значка — колір тексту теми (світла й темна).
 */
export function GcIdLogo({
    className,
    size = 'md',
}: {
    className?: string;
    size?: 'sm' | 'md' | 'lg';
}) {
    const word = { sm: 'text-[26px]', md: 'text-[34px]', lg: 'text-[52px]' }[
        size
    ];
    const badge = { sm: 'w-[18px]', md: 'w-[24px]', lg: 'w-[36px]' }[size];

    return (
        <span
            className={cn(
                'inline-flex flex-col leading-none text-foreground select-none',
                className,
            )}
            role="img"
            aria-label="GC ID"
        >
            <span
                className={cn(
                    'relative font-display font-extrabold tracking-[-0.04em]',
                    word,
                )}
            >
                <span className="bg-[linear-gradient(135deg,#3b82f6_0%,#4f63e8_55%,#6366f1_100%)] bg-clip-text text-transparent">
                    GC
                </span>
                <span className="ml-[0.18em]">ID</span>
                <FingerprintBadge
                    className={cn(
                        'absolute -top-[0.32em] -right-[0.5em] text-primary',
                        badge,
                    )}
                />
            </span>
        </span>
    );
}
