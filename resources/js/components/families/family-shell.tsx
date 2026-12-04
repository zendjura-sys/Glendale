import { Head, Link, router } from '@inertiajs/react';
import {
    CalendarClock,
    AlertTriangle,
    BarChart3,
    BookOpen,
    CalendarDays,
    ClipboardCheck,
    FilePlus2,
    FileText,
    Gavel,
    Handshake,
    History,
    LayoutDashboard,
    Scale,
    MessagesSquare,
    Package,
    ScrollText,
    Settings,
    ShieldCheck,
    Users,
    Vote,
    KeyRound,
    LayoutGrid,
    Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { PlusBadge } from '@/components/gc/plus';
import { ServerIcon } from '@/components/servers/server-icon';
import { useRealtime } from '@/hooks/use-realtime';
import { uah } from '@/lib/money';
import { usePlayer } from '@/lib/player';
import { cn, floatingAboveNav } from '@/lib/utils';
import type { FamilySection, FamilyShellProps } from '@/types';
import { FamilyLogo } from './family-logo';
import { Modal, RankBadge } from './ui';
import { SectionTiles } from './section-tiles';
import { tr } from '@/lib/i18n';

type Tab = {
    section: FamilySection;
    label: string;
    href: string;
    icon: LucideIcon;
    badge?: number;
    visible: boolean;
};

export function FamilyShell({
    family,
    me,
    can,
    section,
    badges,
    pulse,
    title,
    hero,
    children,
}: FamilyShellProps & {
    title: string;
    /** Обкладинка над плитками розділів (огляд). */
    hero?: ReactNode;
    children: ReactNode;
}) {
    const base = `/f/${family.slug}`;
    const playing = usePlayer().current !== null;
    const reload = useRef<ReturnType<typeof setTimeout> | null>(null);
    useRealtime(`family.${family.id}`, {
        'family.updated': () => {
            if (reload.current) clearTimeout(reload.current);
            reload.current = setTimeout(() => router.reload(), 700);
        },
    });

    const tabs: Tab[] = [
        {
            section: 'overview',
            label: tr('Огляд'),
            href: base,
            icon: LayoutDashboard,
            visible: true,
        },
        {
            section: 'reports',
            label: tr('Звіти'),
            href: `${base}/reports`,
            icon: FileText,
            badge: badges?.my_pending,
            visible: true,
        },
        {
            section: 'queue',
            label: tr('Перевірка'),
            href: `${base}/queue`,
            icon: ClipboardCheck,
            badge: badges?.queue,
            visible: can['reports.review'] || can['treasury.manage'],
        },
        {
            section: 'bank',
            label: tr('Банк'),
            href: `${base}/bank`,
            icon: Wallet,
            visible: true,
        },
        {
            section: 'warehouse',
            label: tr('Склад'),
            href: `${base}/warehouse`,
            icon: Package,
            badge: badges?.alerts,
            visible: family.sections?.warehouse !== false,
        },
        {
            section: 'assets',
            label: tr('Майно'),
            href: `${base}/assets`,
            icon: KeyRound,
            visible: family.assets_enabled === true,
        },
        {
            section: 'members',
            label: tr('Учасники'),
            href: `${base}/members`,
            icon: Users,
            badge: badges?.applications,
            visible: true,
        },
        {
            section: 'discipline',
            label: tr('Дисципліна'),
            href: `${base}/discipline`,
            icon: Gavel,
            visible: true,
        },
        {
            section: 'events',
            label: tr('Події'),
            href: `${base}/events`,
            icon: CalendarDays,
            visible: family.sections?.events !== false,
        },
        {
            section: 'shifts',
            label: tr('Зміни'),
            href: `${base}/shifts`,
            icon: CalendarClock,
            visible: family.shifts_enabled !== false,
        },
        {
            section: 'rating',
            label: tr('Рейтинг'),
            href: `${base}/rating`,
            icon: BarChart3,
            visible: family.sections?.rating !== false,
        },
        {
            section: 'charter',
            label: tr('Статут'),
            href: `${base}/charter`,
            icon: Scale,
            visible: true,
        },
        {
            section: 'wiki',
            label: tr('Вікі'),
            href: `${base}/wiki`,
            icon: BookOpen,
            visible: true,
        },
        {
            section: 'relations',
            label: tr('Союзи й війни'),
            href: `${base}/relations`,
            icon: Handshake,
            visible: true,
        },
        {
            section: 'polls',
            label: tr('Голосування'),
            href: `${base}/polls`,
            icon: Vote,
            visible: true,
        },
        {
            section: 'history',
            label: tr('Історія'),
            href: `${base}/history`,
            icon: History,
            visible: true,
        },
        {
            section: 'audit',
            label: tr('Аудит'),
            href: `${base}/audit`,
            icon: ScrollText,
            visible: can['audit.view'],
        },
        {
            section: 'settings',
            label: tr('Налаштування'),
            href: `${base}/settings`,
            icon: Settings,
            visible: can['settings.manage'],
        },
    ];

    const visible = tabs.filter((t) => t.visible);
    // Телефон: чотири найчастіші розділи завжди під рукою (поточний — серед них), решта — у «Розділах».
    const PINNED: FamilySection[] = [
        'overview',
        'reports',
        'queue',
        'bank',
        'shifts',
        'members',
    ];
    const pinned = PINNED.map((key) => visible.find((t) => t.section === key))
        .filter((t): t is Tab => t !== undefined)
        .slice(0, 4);
    const current = visible.find((t) => t.section === section);
    if (current && !pinned.includes(current))
        pinned[pinned.length - 1] = current;
    const hiddenBadges = visible
        .filter((t) => !pinned.includes(t))
        .reduce((sum, t) => sum + (t.badge ?? 0), 0);
    const pinnedWide = PINNED.map((key) =>
        visible.find((t) => t.section === key),
    ).filter((t): t is Tab => t !== undefined);
    if (current && !pinnedWide.includes(current)) pinnedWide.push(current);
    const hiddenWide = visible
        .filter((t) => !pinnedWide.includes(t))
        .reduce((sum, t) => sum + (t.badge ?? 0), 0);
    const [sheet, setSheet] = useState(false);
    const overview = section === 'overview';

    return (
        <>
            <Head title={`${title} · [${family.tag}] ${family.name}`} />
            <div className="space-y-3 pb-20 sm:pb-0">
                <header className="gc-family-head" data-family-head>
                    {overview && family.cover_url && (
                        <div className="gc-family-head__cover">
                            <img
                                decoding="async"
                                src={family.cover_url}
                                alt=""
                                className="size-full object-cover"
                            />
                        </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-3 sm:p-4">
                        <Link href={base} className="shrink-0">
                            <FamilyLogo family={family} size="md" />
                        </Link>
                        <div className="min-w-0 flex-1">
                            <h1 className="flex min-w-0 items-center gap-1.5 text-lg leading-tight font-extrabold tracking-[-0.02em] sm:text-xl">
                                <span className="shrink-0 text-[var(--gc-accent)]">
                                    [{family.tag}]
                                </span>
                                <span className="truncate">{family.name}</span>
                                {family.status === 'verified' && (
                                    <ShieldCheck
                                        className="size-4 shrink-0 text-[var(--gc-live)]"
                                        aria-label={tr('Верифіковано')}
                                    />
                                )}
                                {family.plus && (
                                    <PlusBadge className="size-4 shrink-0 rounded-md" />
                                )}
                            </h1>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-[var(--gc-text-2)]">
                                {family.server && (
                                    <Link
                                        href={`/servers/${family.server.slug}`}
                                        className="flex items-center gap-1.5 hover:text-[var(--gc-text)]"
                                    >
                                        <ServerIcon
                                            name={family.server.name}
                                            icon={family.server.icon}
                                            className="size-4 rounded-md text-[7px]"
                                        />
                                        {family.server.name}
                                    </Link>
                                )}
                                <span className="flex items-center gap-1 tabular-nums">
                                    <Users className="size-3.5" />
                                    {tr('{n} учасників', {
                                        n: family.members_count,
                                    })}
                                </span>
                                {can['treasury.manage'] && (
                                    <span className="tabular-nums">
                                        {tr('Скарбниця:')}{' '}
                                        {uah(family.treasury)}
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="flex w-full items-center gap-2 sm:w-auto">
                            <div className="gc-family-me" data-family-me>
                                <div className="min-w-0">
                                    <div className="truncate text-[13px] font-semibold">
                                        {me.display}
                                    </div>
                                    <RankBadge
                                        rank={me.rank}
                                        title={me.rank_title}
                                        className="mt-0.5"
                                    />
                                </div>
                                <div className="ml-auto pl-3 text-right">
                                    <div className="text-[11px] text-[var(--gc-text-2)]">
                                        {tr('Баланс')}
                                    </div>
                                    <div
                                        className={cn(
                                            'text-[15px] font-bold whitespace-nowrap tabular-nums',
                                            me.balance < 0
                                                ? 'text-red-400'
                                                : 'text-[var(--gc-live)]',
                                        )}
                                    >
                                        {uah(me.balance)}
                                    </div>
                                </div>
                            </div>
                            {family.conversation_id && (
                                <a
                                    href={`${base}/chat`}
                                    className="gc-ghost-btn h-11 shrink-0 px-3.5"
                                    aria-label={tr('Чат')}
                                >
                                    <MessagesSquare className="size-4" />
                                    <span className="hidden md:inline">
                                        {tr('Чат')}
                                    </span>
                                </a>
                            )}
                            <Link
                                href={`${base}/reports?new=1`}
                                className="gc-primary-btn gc-family-head__report h-11 shrink-0 px-4"
                            >
                                <FilePlus2 className="size-4" />
                                {tr('Звіт')}
                            </Link>
                        </div>
                    </div>

                    {/* ПК: усі розділи видно одразу, групами, без прокрутки — будь-який за один клік. */}
                    {!overview && (
                        <>
                            {/* Комп’ютер: часті розділи в один рядок + «Усі розділи» — живі плитки. */}
                            <nav
                                aria-label={tr('Розділи сім’ї')}
                                className="gc-family-nav gc-family-nav--strip"
                            >
                                {pinnedWide.map((t) => (
                                    <SectionLink
                                        key={t.section}
                                        tab={t}
                                        active={section === t.section}
                                    />
                                ))}
                                <button
                                    type="button"
                                    onClick={() => setSheet(true)}
                                    className="gc-family-link ml-auto"
                                    data-family-sections
                                >
                                    <LayoutGrid className="size-4" />
                                    {tr('Усі розділи')}
                                    {hiddenWide > 0 && (
                                        <span className="gc-family-link__badge">
                                            {hiddenWide > 99
                                                ? '99+'
                                                : hiddenWide}
                                        </span>
                                    )}
                                </button>
                            </nav>

                            {/* Телефон: чотири частих розділи + «Розділи». */}
                            <nav
                                aria-label={tr('Розділи сім’ї')}
                                className="gc-family-nav gc-family-nav--phone"
                            >
                                {pinned.map((t) => (
                                    <SectionLink
                                        key={t.section}
                                        tab={t}
                                        active={section === t.section}
                                        compact
                                    />
                                ))}
                                <button
                                    type="button"
                                    onClick={() => setSheet(true)}
                                    className="gc-family-link gc-family-link--compact"
                                    data-family-sections
                                >
                                    <LayoutGrid className="size-[18px]" />
                                    <span>{tr('Розділи')}</span>
                                    {hiddenBadges > 0 && (
                                        <span
                                            className="gc-family-link__dot"
                                            aria-hidden
                                        />
                                    )}
                                </button>
                            </nav>
                        </>
                    )}
                </header>

                {family.status !== 'verified' && (
                    <div
                        className={cn(
                            'flex items-start gap-2.5 rounded-[16px] px-3.5 py-2.5 text-[13px]',
                            family.status === 'suspended'
                                ? 'bg-red-500/10 text-red-400'
                                : 'bg-amber-300/10 text-amber-500 dark:text-amber-300',
                        )}
                    >
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        <div className="min-w-0">
                            <span className="font-semibold">
                                {family.status === 'suspended'
                                    ? tr(
                                          'Сім’ю призупинено платформою — зміни недоступні',
                                      )
                                    : tr('Сім’я очікує верифікації')}
                            </span>{' '}
                            <span className="opacity-80">
                                {family.status === 'suspended'
                                    ? family.status_reason ||
                                      tr('Зверніться до адміністрації GameCon.')
                                    : tr(
                                          'Панель уже працює. Після перевірки адміністрацією з’являться публічна сторінка, набір учасників і чат сім’ї.',
                                      )}
                            </span>
                        </div>
                    </div>
                )}

                {hero}

                {/* Огляд: усі розділи — бенто з живих карток. */}
                {overview && (
                    <nav aria-label={tr('Розділи сім’ї')}>
                        <SectionTiles
                            tabs={visible.filter(
                                (t) => t.section !== 'overview',
                            )}
                            active={section}
                            props={{ family, badges, pulse }}
                        />
                    </nav>
                )}

                {children}
            </div>

            {/* Телефон: «Звіт» завжди під пальцем (у шапці кнопка лише з sm). */}
            {section !== 'reports' && (
                <Link
                    href={`${base}/reports?new=1`}
                    className={cn(
                        'gc-primary-btn gc-family-fab fixed right-4 z-30 h-12 px-5 shadow-[0_12px_28px_-12px_rgb(0_0_0/0.7)]',
                        floatingAboveNav(playing),
                    )}
                >
                    <FilePlus2 className="size-5" /> {tr('Звіт')}
                </Link>
            )}

            <Modal
                open={sheet}
                onClose={() => setSheet(false)}
                title={tr('Розділи сім’ї')}
            >
                <div data-family-sheet>
                    <SectionTiles
                        tabs={visible}
                        active={section}
                        props={{ family, badges, pulse }}
                        onNavigate={() => setSheet(false)}
                        compact
                    />
                </div>
            </Modal>
        </>
    );
}

function SectionLink({
    tab,
    active,
    compact,
}: {
    tab: Tab;
    active: boolean;
    compact?: boolean;
}) {
    return (
        <Link
            href={tab.href}
            preserveScroll
            preserveState
            prefetch={['hover']}
            cacheFor="1m"
            aria-current={active ? 'page' : undefined}
            data-family-tab={active ? 'active' : undefined}
            className={cn(
                'gc-family-link',
                compact && 'gc-family-link--compact',
                active && 'is-active',
            )}
        >
            <tab.icon className={compact ? 'size-[18px]' : 'size-4'} />
            <span className="truncate">{tab.label}</span>
            {!!tab.badge && (
                <span
                    className={cn(
                        'gc-family-link__badge',
                        compact && 'absolute top-1 right-2',
                    )}
                >
                    {tab.badge > 99 ? '99+' : tab.badge}
                </span>
            )}
        </Link>
    );
}
