import { Link, usePage } from '@inertiajs/react';
import { Compass, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { thumb } from '@/lib/thumb';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';
type Kind = 'family' | 'clan' | 'guild' | 'community';

export type RailItem = {
    key: string;
    kind: Kind;
    id: number;
    slug: string;
    name: string;
    avatar_url: string | null;
    unread: number;
    href: string;
};

export const KIND_LABEL: Record<Kind, string> = {
    family: 'Сім’я',
    clan: 'Клан',
    guild: 'Гільдія',
    community: 'Спільнота',
};

function RailButton({
    href,
    label,
    active,
    unread,
    children,
}: {
    href: string;
    label: string;
    active: boolean;
    unread: number;
    children: React.ReactNode;
}) {
    return (
        <Link
            href={href}
            title={label}
            aria-current={active ? 'page' : undefined}
            className="group relative flex w-full justify-center"
        >
            <span
                className={cn(
                    'absolute top-1/2 left-0 w-1 -translate-y-1/2 rounded-r-full bg-[var(--gc-text)] transition-all',
                    active ? 'h-9' : unread > 0 ? 'h-2' : 'h-0 group-hover:h-4',
                )}
            />
            <span
                className={cn(
                    'relative flex size-12 items-center justify-center overflow-visible transition-all duration-200',
                    active
                        ? 'rounded-2xl'
                        : 'rounded-[24px] group-hover:rounded-2xl',
                )}
            >
                <span aria-hidden className="contents">
                    {children}
                </span>
                <span className="sr-only">{label}</span>
                {unread > 0 && (
                    <span className="absolute -right-1 -bottom-1 min-w-5 rounded-full border-[3px] border-[var(--gc-l1,#131313)] bg-red-500 px-1 text-center text-[10px] leading-[14px] font-bold text-white">
                        {unread > 99 ? '99+' : unread}
                    </span>
                )}
            </span>
        </Link>
    );
}

function SpaceIcon({ item, active }: { item: RailItem; active: boolean }) {
    const [broken, setBroken] = useState(false);
    const initials = item.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase();

    return item.avatar_url && !broken ? (
        <img
            src={thumb(item.avatar_url, 160)}
            alt=""
            onError={(e) => {
                // Немає лише легкої копії — installThumbFallback поставить оригінал; немає й його — літери.
                if (!e.currentTarget.src.includes('/storage/thumb/'))
                    setBroken(true);
            }}
            className={cn(
                'size-12 object-cover transition-all',
                active
                    ? 'rounded-2xl'
                    : 'rounded-[24px] group-hover:rounded-2xl',
            )}
        />
    ) : (
        <span
            className={cn(
                'flex size-12 items-center justify-center text-sm font-bold transition-all',
                active
                    ? 'rounded-2xl bg-[var(--gc-accent-strong)] text-[#fff]'
                    : 'rounded-[24px] bg-white/[0.06] text-[var(--gc-text)] group-hover:rounded-2xl group-hover:bg-[var(--gc-accent)] group-hover:text-white',
            )}
        >
            {initials}
        </span>
    );
}

export function SpaceRail({
    rail,
    space,
    showList,
    dmUnread,
}: {
    rail: RailItem[];
    space?: RailItem | null;
    showList: boolean;
    dmUnread: number;
}) {
    const { modules } = usePage().props;
    return (
        <nav
            aria-label={tr('Простори')}
            className={cn(
                'flex w-[72px] shrink-0 flex-col items-center gap-2 overflow-y-auto border-r border-[var(--gc-hairline)] bg-(--gc-l2) py-3',
                !showList && 'max-md:hidden',
            )}
        >
            <RailButton
                href="/hub"
                label={tr('Особисті повідомлення')}
                active={!space}
                unread={dmUnread}
            >
                <span
                    className={cn(
                        'flex size-12 items-center justify-center transition-all',
                        !space
                            ? 'rounded-2xl bg-[var(--gc-accent-strong)] text-[#fff]'
                            : 'rounded-[24px] bg-white/[0.06] text-[var(--gc-text)] group-hover:rounded-2xl group-hover:bg-[var(--gc-accent)] group-hover:text-white',
                    )}
                >
                    <MessageCircle className="size-6" />
                </span>
            </RailButton>
            <span className="h-px w-8 bg-[var(--gc-hairline)]" />
            {rail.map((item) => (
                <RailButton
                    key={item.key}
                    href={`/hub/${item.key}`}
                    label={`${item.name} · ${tr(KIND_LABEL[item.kind])}`}
                    active={space?.key === item.key}
                    unread={item.unread}
                >
                    <SpaceIcon item={item} active={space?.key === item.key} />
                </RailButton>
            ))}
            {modules.includes('communities') && (
                <RailButton
                    href="/communities"
                    label={tr('Знайти спільноту')}
                    active={false}
                    unread={0}
                >
                    <span className="flex size-12 items-center justify-center rounded-[24px] bg-white/[0.06] text-emerald-400 transition-all group-hover:rounded-2xl group-hover:bg-emerald-500 group-hover:text-white">
                        <Compass className="size-6" />
                    </span>
                </RailButton>
            )}
        </nav>
    );
}
