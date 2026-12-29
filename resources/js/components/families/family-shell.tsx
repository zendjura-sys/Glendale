import { thumb } from '@/lib/thumb';
import { useChatHub } from '@/components/gc/space-navigation';
import { Head, Link, router } from '@inertiajs/react';
import {
    Headphones,
    Mic,
    CalendarClock,
    AlertTriangle,
    BarChart3,
    BookOpen,
    CalendarDays,
    ChevronsUp,
    ClipboardList,
    ClipboardCheck,
    FilePlus2,
    FileText,
    Gavel,
    Handshake,
    History,
    LayoutDashboard,
    Scale,
    Megaphone,
    MessagesSquare,
    Package,
    ScrollText,
    Settings,
    ShieldCheck,
    Users,
    Vote,
    KeyRound,
    Map,
    Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { PlusBadge } from '@/components/gc/plus';
import { ServerIcon } from '@/components/servers/server-icon';
import { useRealtime } from '@/hooks/use-realtime';
import { plural } from '@/lib/format';
import { uah } from '@/lib/money';
import { usePlayer } from '@/lib/player';
import { cn, floatingAboveNav } from '@/lib/utils';
import type { FamilySection, FamilyShellProps } from '@/types';
import { askRally, RallyBar } from '@/components/families/rally';
import { FamilyLogo } from './family-logo';
import { RankBadge } from './ui';
import { SectionTiles } from './section-tiles';
import { VoiceRooms } from '@/components/gc/voice-rooms';
import { ListenRoomButton } from '@/components/music/listen-room-button';
import { FamilyEmbedContext } from './section-embed';
import { tr } from '@/lib/i18n';

type Tab = {
    section: FamilySection;
    label: string;
    href: string;
    icon: LucideIcon;
    badge?: number;
    visible: boolean;
    content?: ReactNode;
    /** Група в списку розділів. */
    group?: string;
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
    chat,
    children,
}: FamilyShellProps & {
    title: string;
    /** Обкладинка над плитками розділів (огляд). */
    hero?: ReactNode;
    /** Останні повідомлення чату сім’ї — вміст картки «Чат». */
    chat?: ReactNode;
    children: ReactNode;
}) {
    const base = `/f/${family.slug}`;
    const chatHub = useChatHub();
    const playing = usePlayer().current !== null;
    const reload = useRef<ReturnType<typeof setTimeout> | null>(null);
    useRealtime(`family.${family.id}`, {
        'family.updated': (e: { section?: string }) => {
            // Збір оновлює сама його смужка.
            if (e.section === 'rally') return;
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
        // Спілкування — першими: чат, голос і музика разом завжди під рукою.
        {
            section: 'chat',
            group: 'talk',
            label: tr('Чат'),
            href: `${base}?open=chat`,
            icon: MessagesSquare,
            visible: !!family.conversation_id,
            content: (
                <div className="space-y-3">
                    {chat}
                    <a
                        href={
                            chatHub
                                ? `/hub/family-${family.id}`
                                : `${base}/chat`
                        }
                        className="gc-primary-btn h-11 w-full justify-center"
                    >
                        <MessagesSquare className="size-4" />
                        {tr('Відкрити чат')}
                    </a>
                </div>
            ),
        },
        {
            section: 'voice',
            group: 'talk',
            label: tr('Голос'),
            href: `${base}?open=voice`,
            icon: Mic,
            visible: true,
            content: (
                <VoiceRooms
                    owner={{ type: 'family', id: family.id }}
                    label={`[${family.tag}] ${family.name}`}
                    href={base}
                />
            ),
        },
        {
            section: 'listen',
            group: 'talk',
            label: tr('Слухати разом'),
            href: `${base}?open=listen`,
            icon: Headphones,
            visible: true,
            content: <ListenRoomButton group="family" id={family.id} />,
        },
        {
            section: 'reports',
            group: 'work',
            label: tr('Звіти'),
            href: `${base}/reports`,
            icon: FileText,
            badge: badges?.my_pending,
            visible: true,
        },
        {
            section: 'queue',
            group: 'work',
            label: tr('Перевірка'),
            href: `${base}/queue`,
            icon: ClipboardCheck,
            badge: badges?.queue,
            visible: can['reports.review'] || can['treasury.manage'],
        },
        {
            section: 'bank',
            group: 'work',
            label: tr('Банк'),
            href: `${base}/bank`,
            icon: Wallet,
            visible: true,
        },
        {
            section: 'warehouse',
            group: 'work',
            label: tr('Склад'),
            href: `${base}/warehouse`,
            icon: Package,
            badge: badges?.alerts,
            visible: family.sections?.warehouse !== false,
        },
        {
            section: 'assets',
            group: 'work',
            label: tr('Майно'),
            href: `${base}/assets`,
            icon: KeyRound,
            visible: family.assets_enabled === true,
        },
        {
            section: 'members',
            group: 'people',
            label: tr('Учасники'),
            href: `${base}/members`,
            icon: Users,
            badge: badges?.applications,
            visible: true,
        },
        {
            section: 'tasks',
            group: 'work',
            label: tr('Справи'),
            href: `${base}/tasks`,
            icon: ClipboardList,
            badge: pulse?.tasks,
            visible: family.sections?.tasks === true,
        },
        {
            section: 'promotions',
            group: 'people',
            label: tr('Підвищення'),
            href: `${base}/promotions`,
            icon: ChevronsUp,
            badge: pulse?.promotions,
            visible: family.sections?.promotions === true,
        },
        {
            section: 'discipline',
            group: 'people',
            label: tr('Дисципліна'),
            href: `${base}/discipline`,
            icon: Gavel,
            visible: true,
        },
        {
            section: 'events',
            group: 'plan',
            label: tr('Події'),
            href: `${base}/events`,
            icon: CalendarDays,
            visible: family.sections?.events !== false,
        },
        {
            section: 'shifts',
            group: 'plan',
            label: tr('Зміни'),
            href: `${base}/shifts`,
            icon: CalendarClock,
            visible: family.shifts_enabled !== false,
        },
        {
            section: 'rating',
            group: 'people',
            label: tr('Рейтинг'),
            href: `${base}/rating`,
            icon: BarChart3,
            visible: family.sections?.rating !== false,
        },
        {
            section: 'charter',
            group: 'order',
            label: tr('Статут'),
            href: `${base}/charter`,
            icon: Scale,
            visible: true,
        },
        {
            section: 'wiki',
            group: 'order',
            label: tr('Вікі'),
            href: `${base}/wiki`,
            icon: BookOpen,
            visible: true,
        },
        {
            section: 'relations',
            group: 'people',
            label: tr('Союзи й війни'),
            href: `${base}/relations`,
            icon: Handshake,
            visible: true,
        },
        {
            section: 'polls',
            group: 'talk',
            label: tr('Голосування'),
            href: `${base}/polls`,
            icon: Vote,
            visible: true,
        },
        {
            section: 'map',
            group: 'plan',
            label: tr('Мапа'),
            href: `${base}/map`,
            icon: Map,
            visible: family.sections?.map !== false,
        },
        {
            section: 'history',
            group: 'plan',
            label: tr('Історія'),
            href: `${base}/history`,
            icon: History,
            visible: true,
        },
        {
            section: 'audit',
            group: 'order',
            label: tr('Аудит'),
            href: `${base}/audit`,
            icon: ScrollText,
            visible: can['audit.view'],
        },
        {
            section: 'settings',
            group: 'order',
            label: tr('Налаштування'),
            href: `${base}/settings`,
            icon: Settings,
            visible: can['settings.manage'],
        },
    ];

    const visible = tabs.filter((t) => t.visible);
    const overview = section === 'overview';
    const embedded = useContext(FamilyEmbedContext);
    // Розділ відкривається в картці на огляді; решта параметрів адреси — фільтри розділу.
    const query =
        typeof window === 'undefined'
            ? new URLSearchParams()
            : new URLSearchParams(window.location.search);
    const [open, setOpen] = useState<FamilySection | null>(
        () => (query.get('open') as FamilySection | null) ?? null,
    );
    const openHref = (key: FamilySection) => {
        const rest = new URLSearchParams(query);
        rest.delete('open');
        const tail = rest.toString();
        return `${base}/${key}${tail ? `?${tail}` : ''}`;
    };
    const toggle = (key: FamilySection | null) => {
        setOpen(key);
        const url = key ? `${base}?open=${key}` : base;
        window.history.replaceState(window.history.state, '', url);
    };

    // Окремих сторінок розділів більше немає: стара адреса розділу відкриває його картку на огляді.
    useEffect(() => {
        if (embedded || overview) return;
        const params = new URLSearchParams(window.location.search);
        params.set('open', section);
        router.visit(`${base}?${params.toString()}`, { replace: true });
    }, [embedded, overview, section, base]);

    if (embedded) return <div className="space-y-3">{children}</div>;
    if (!overview)
        return <Head title={`${title} · [${family.tag}] ${family.name}`} />;

    return (
        <>
            <Head title={`${title} · [${family.tag}] ${family.name}`} />
            <div className="space-y-3 pb-20 sm:pb-0">
                <header className="gc-family-head" data-family-head>
                    {!hero && family.cover_url && (
                        <div className="gc-family-head__cover">
                            <img
                                decoding="async"
                                src={thumb(family.cover_url, 1280)}
                                alt=""
                                className="size-full object-cover"
                            />
                        </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-3 sm:p-4">
                        <Link
                            href={base}
                            className="shrink-0"
                            tabIndex={-1}
                            aria-hidden
                        >
                            <FamilyLogo
                                family={family}
                                size="md"
                                className="gc-art-landing"
                            />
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
                                    <PlusBadge className="size-4 shrink-0" />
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
                                    {family.members_count}{' '}
                                    {plural(family.members_count, [
                                        'учасник',
                                        'учасники',
                                        'учасників',
                                    ])}
                                </span>
                                {can['treasury.manage'] && open && (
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
                                    href={
                                        chatHub
                                            ? `/hub/family-${family.id}`
                                            : `${base}/chat`
                                    }
                                    className="gc-ghost-btn h-11 shrink-0 px-3.5"
                                    aria-label={tr('Чат')}
                                >
                                    <MessagesSquare className="size-4" />
                                    <span className="sr-only md:not-sr-only">
                                        {tr('Чат')}
                                    </span>
                                </a>
                            )}
                            {family.sections?.rally && can['rally.call'] && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        askRally({ slug: family.slug })
                                    }
                                    className="gc-ghost-btn h-11 shrink-0 px-3.5"
                                    title={tr('Терміновий збір')}
                                >
                                    <Megaphone className="size-4" />
                                    <span className="sr-only md:not-sr-only">
                                        {tr('Збір')}
                                    </span>
                                </button>
                            )}
                            <Link
                                href={`${base}?open=reports&new=1`}
                                className="gc-primary-btn gc-family-head__report h-11 shrink-0 px-4"
                            >
                                <FilePlus2 className="size-4" />
                                {tr('Звіт')}
                            </Link>
                        </div>
                    </div>
                </header>

                {family.sections?.rally && (
                    <RallyBar familyId={family.id} slug={family.slug} />
                )}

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

                {!open && hero}

                {/* Усі розділи групами; відкритий розділ заступає огляд. */}
                {overview && (
                    <nav aria-label={tr('Розділи сім’ї')}>
                        <SectionTiles
                            tabs={visible.filter(
                                (t) => t.section !== 'overview',
                            )}
                            active={section}
                            props={{ family, badges, pulse }}
                            groups={[
                                { key: 'talk', label: tr('Спілкування') },
                                { key: 'work', label: tr('Робота') },
                                { key: 'people', label: tr('Люди') },
                                { key: 'plan', label: tr('Разом') },
                                { key: 'order', label: tr('Порядок') },
                            ]}
                            open={open}
                            onToggle={toggle}
                            openHref={openHref}
                        />
                    </nav>
                )}

                {!open && children}
            </div>

            {/* Телефон: «Звіт» завжди під пальцем (у шапці кнопка лише з sm). */}
            {open !== 'reports' && (
                <Link
                    href={`${base}?open=reports&new=1`}
                    className={cn(
                        'gc-primary-btn gc-family-fab fixed right-4 z-30 h-12 px-5 shadow-[0_12px_28px_-12px_rgb(0_0_0/0.7)]',
                        floatingAboveNav(playing),
                    )}
                >
                    <FilePlus2 className="size-5" /> {tr('Звіт')}
                </Link>
            )}
        </>
    );
}
