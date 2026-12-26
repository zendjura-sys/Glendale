import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AdminSearch } from '@/components/admin/admin-search';
import { NavigationSkeleton } from '@/components/gc/navigation-skeleton';
import { Link, router, usePage } from '@inertiajs/react';
import {
    ClipboardList,
    FlaskConical,
    Split,
    ChartLine,
    Unlink,
    Bug,
    Gauge,
    MousePointerClick,
    HeartPulse,
    Activity,
    Filter,
    DatabaseBackup,
    CloudDownload,
    ArrowLeft,
    Send,
    Eye,
    ChevronLeft,
    ChevronDown,
    Smartphone,
    SwatchBook,
    Menu,
    Search,
    X,
    Blocks,
    Clapperboard,
    Crown,
    FileText,
    Gamepad2,
    Images,
    LayoutDashboard,
    Palette,
    Phone,
    ListMusic,
    Music2,
    PlugZap,
    Radio,
    Puzzle,
    Server,
    Settings2,
    SlidersHorizontal,
    Shield,
    ShieldAlert,
    ShieldBan,
    MessageSquareReply,
    MessagesSquare,
    Languages,
    Globe2,
    MapPinOff,
    ShieldCheck,
    Sparkles,
    Sticker,
    Layers,
    PartyPopper,
    Trophy,
    UsersRound,
    Wallet,
    BadgeCheck,
    TrendingUp,
    LifeBuoy,
    Swords,
    Siren,
    Code2,
    BellRing,
    Gift,
    KeyRound,
    Handshake,
    History,
    AudioLines,
    Users,
} from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { LogoMark } from '@/components/gc/logo';
import { UserAvatar } from '@/components/gc/user-avatar';
import { ConnectListener } from '@/components/music/connect-ui';
import { PlayerBar } from '@/components/music/player-bar';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { usePlayerShown } from '@/lib/connect';
import { motionOr, SNAP } from '@/lib/motion';
import { navPrefetch } from '@/lib/prefetch';
import { cn } from '@/lib/utils';
import { VkProvider } from '@/components/vk/vk-provider';
import { PageTransition } from '@/components/gc/page-transition';
import { useFound } from '@/lib/use-found';
import { tr } from '@/lib/i18n';
import { PaletteSync } from '@/components/gc/palette-sync';

type Item = {
    label: string;
    href: string;
    icon: typeof LayoutDashboard;
    exact?: boolean;
};

/** Розділи адмінки за змістом: від щоденного (огляд, люди, модерація) до рідкісного (налаштування, підключення). */
function groups(): { title: string; description: string; items: Item[] }[] {
    return [
        {
            title: tr('Головне'),
            description: tr(
                'Стежте за активністю, перевіряйте реєстрації та відповідайте на звернення.',
            ),
            items: [
                {
                    label: tr('Огляд'),
                    href: '/admin',
                    icon: LayoutDashboard,
                    exact: true,
                },
                {
                    label: tr('Зведення дня'),
                    href: '/admin/digest',
                    icon: ClipboardList,
                },
                {
                    label: tr('Метрики'),
                    href: '/admin/metrics',
                    icon: ChartLine,
                },
                {
                    label: tr('Воронка реєстрації'),
                    href: '/admin/funnel',
                    icon: Filter,
                },
                {
                    label: tr('Підтримка'),
                    href: '/admin/support',
                    icon: LifeBuoy,
                },
            ],
        },
        {
            title: tr('Люди'),
            description: tr(
                'Шукайте користувачів, призначайте ролі й керуйте правами команди.',
            ),
            items: [
                {
                    label: tr('Користувачі'),
                    href: '/admin/users',
                    icon: UsersRound,
                },
                {
                    label: tr('Команда'),
                    href: '/admin/team',
                    icon: ShieldCheck,
                },
                { label: tr('Ролі'), href: '/admin/roles', icon: KeyRound },
                {
                    label: tr('Сайт чужими очима'),
                    href: '/admin/view-as',
                    icon: Eye,
                },
            ],
        },
        {
            title: tr('Модерація'),
            description: tr(
                'Опрацьовуйте скарги, перевіряйте публікації та налаштовуйте антиспам.',
            ),
            items: [
                {
                    label: tr('Модерація'),
                    href: '/admin/moderation',
                    icon: ShieldAlert,
                },
                { label: tr('Записи'), href: '/admin/posts', icon: FileText },
                {
                    label: tr('Антиспам'),
                    href: '/admin/antispam',
                    icon: ShieldBan,
                },
                {
                    label: tr('Статистика чатів'),
                    href: '/admin/chats',
                    icon: MessagesSquare,
                },
            ],
        },
        {
            title: tr('Верифікація й партнери'),
            description: tr(
                'Перевіряйте заявки користувачів, спільнот і партнерів.',
            ),
            items: [
                {
                    label: tr('Верифікація'),
                    href: '/admin/verification',
                    icon: BadgeCheck,
                },
                {
                    label: tr('Верифікація спільнот'),
                    href: '/admin/community-verifications',
                    icon: Shield,
                },
                {
                    label: tr('Партнерські програми'),
                    href: '/admin/partners',
                    icon: Handshake,
                },
            ],
        },
        {
            title: tr('Спільноти й ігри'),
            description: tr(
                'Керуйте сім’ями, кланами, спільнотами, ігровими серверами та каталогами.',
            ),
            items: [
                {
                    label: tr('Спільноти'),
                    href: '/admin/communities',
                    icon: Users,
                },
                { label: tr('Сім’ї'), href: '/admin/families', icon: Crown },
                { label: tr('Клани'), href: '/admin/clans', icon: Swords },
                {
                    label: tr('Сервери GTA'),
                    href: '/admin/servers',
                    icon: Server,
                },
                {
                    label: tr('Сервери-партнери'),
                    href: '/admin/server-partners',
                    icon: Handshake,
                },
                { label: tr('Ігри'), href: '/admin/games', icon: Gamepad2 },
                { label: tr('Фото'), href: '/admin/photos', icon: Images },
            ],
        },
        {
            title: tr('Медіа'),
            description: tr(
                'Редагуйте медіакаталоги, радіостанції й тематичні добірки.',
            ),
            items: [
                {
                    label: tr('Музика'),
                    href: '/admin/music',
                    icon: Music2,
                    exact: true,
                },
                {
                    label: tr('Радіостанції'),
                    href: '/admin/music/radio',
                    icon: Radio,
                },
                {
                    label: tr('Підбірки'),
                    href: '/admin/music/featured',
                    icon: ListMusic,
                },
                {
                    label: tr('Кіно'),
                    href: '/admin/cinema',
                    icon: Clapperboard,
                },
            ],
        },
        {
            title: tr('Сезони й оформлення'),
            description: tr(
                'Плануйте сезонні події та керуйте оформленням, картками й стікерами.',
            ),
            items: [
                { label: tr('Сезони'), href: '/admin/seasons', icon: Trophy },
                {
                    label: tr('Події сезону'),
                    href: '/admin/site-events',
                    icon: PartyPopper,
                },
                {
                    label: tr('Картки персонажів'),
                    href: '/admin/card-characters',
                    icon: Layers,
                },
                {
                    label: tr('Музика скінів'),
                    href: '/admin/profile-skins',
                    icon: AudioLines,
                },
                {
                    label: tr('Стікери'),
                    href: '/admin/stickers',
                    icon: Sticker,
                },
                {
                    label: tr('Паки GameCast'),
                    href: '/admin/gift-packs',
                    icon: Gift,
                },
            ],
        },
        {
            title: tr('Гроші'),
            description: tr(
                'Переглядайте платежі й доходи, керуйте платними номерами.',
            ),
            items: [
                { label: tr('Білінг'), href: '/admin/billing', icon: Wallet },
                { label: 'GameCon+', href: '/admin/plus', icon: Sparkles },
                {
                    label: tr('Доходи'),
                    href: '/admin/revenue',
                    icon: TrendingUp,
                },
                { label: tr('Номери'), href: '/admin/phones', icon: Phone },
            ],
        },
        {
            title: tr('Маркетинг'),
            description: tr(
                'Плануйте розсилки та порівнюйте результати банерів і експериментів.',
            ),
            items: [
                {
                    label: tr('Розсилки'),
                    href: '/admin/broadcasts',
                    icon: Send,
                },
                {
                    label: tr('Банери й A/B'),
                    href: '/admin/banners',
                    icon: FlaskConical,
                },
                {
                    label: tr('A/B-тести новачків'),
                    href: '/admin/experiments',
                    icon: Split,
                },
            ],
        },
        {
            title: tr('Стан сайту'),
            description: tr(
                'Перевіряйте доступність, швидкість і доставку сповіщень. Тут також є журнали та резервні копії.',
            ),
            items: [
                { label: tr('Статус'), href: '/admin/status', icon: Activity },
                { label: tr('Тривоги'), href: '/admin/alerts', icon: Siren },
                {
                    label: tr('Здоров’я сайту'),
                    href: '/admin/health',
                    icon: HeartPulse,
                },
                { label: tr('Швидкість'), href: '/admin/vitals', icon: Gauge },
                {
                    label: tr('Що відкривають'),
                    href: '/admin/usage',
                    icon: MousePointerClick,
                },
                {
                    label: tr('Помилки застосунку'),
                    href: '/admin/app-errors',
                    icon: Bug,
                },
                {
                    label: tr('Відгуки Google Play'),
                    href: '/admin/play-reviews',
                    icon: MessageSquareReply,
                },
                {
                    label: tr('Доставка пушів'),
                    href: '/admin/push-stats',
                    icon: BellRing,
                },
                {
                    label: tr('Биті посилання'),
                    href: '/admin/links',
                    icon: Unlink,
                },
                {
                    label: tr('Журнал змін'),
                    href: '/admin/changes',
                    icon: History,
                },
                {
                    label: tr('Журнали й копії'),
                    href: '/admin/system',
                    icon: DatabaseBackup,
                },
                {
                    label: tr('Оновлення сайту'),
                    href: '/admin/update',
                    icon: CloudDownload,
                },
            ],
        },
        {
            title: tr('Сайт і функції'),
            description: tr(
                'Обирайте модулі, плагіни й картки Android. Налаштовуйте режими, вигляд та мови.',
            ),
            items: [
                {
                    label: tr('Налаштування'),
                    href: '/admin/settings',
                    icon: Settings2,
                },
                {
                    label: tr('Режими'),
                    href: '/admin/modes',
                    icon: SlidersHorizontal,
                },
                { label: 'Android', href: '/admin/android', icon: Smartphone },
                { label: tr('Модулі'), href: '/admin/modules', icon: Blocks },
                { label: tr('Плагіни'), href: '/admin/plugins', icon: Puzzle },
                { label: tr('Дизайн'), href: '/admin/design', icon: Palette },
                {
                    label: tr('Зразок вигляду'),
                    href: '/admin/ui',
                    icon: SwatchBook,
                },
                {
                    label: tr('Мови'),
                    href: '/admin/languages',
                    icon: Languages,
                },
            ],
        },
        {
            title: tr('Підключення'),
            description: tr(
                'Налаштовуйте інтеграції та перевіряйте застосунки розробників.',
            ),
            items: [
                {
                    label: tr('Інтеграції'),
                    href: '/admin/integrations',
                    icon: PlugZap,
                },
                {
                    label: tr('Розробники'),
                    href: '/admin/developer-apps',
                    icon: Code2,
                },
                {
                    label: 'GC ID Protect Certification',
                    href: '/admin/gcid-protect',
                    icon: ShieldCheck,
                },
            ],
        },
        {
            title: tr('Країни'),
            description: tr(
                'Керуйте довідником країн і регіональними обмеженнями.',
            ),
            items: [
                {
                    label: tr('Країни'),
                    href: '/admin/geo',
                    icon: Globe2,
                    exact: true,
                },
                {
                    label: tr('Обмеження за країнами'),
                    href: '/admin/geo/restrictions',
                    icon: MapPinOff,
                },
            ],
        },
    ];
}

const RAIL_KEY = 'gc.admin-nav';

function readRail(): boolean {
    try {
        return localStorage.getItem(RAIL_KEY) === 'rail';
    } catch {
        return false;
    }
}

export function visibleGroups(
    admin?: boolean,
    sections?: string[] | null,
    query = '',
) {
    const words = query.toLocaleLowerCase().split(/\s+/);
    return groups()
        .map((group) => ({
            ...group,
            items: group.items.filter((item) => {
                if (
                    !admin &&
                    !(sections ?? []).includes(item.href.split('/')[2] ?? '')
                )
                    return false;
                const text = [
                    group.title,
                    group.description,
                    item.label,
                    item.href,
                ]
                    .join(' ')
                    .toLocaleLowerCase();
                return words.every((word) => text.includes(word));
            }),
        }))
        .filter((group) => group.items.length > 0);
}

function useActive() {
    const { currentUrl } = useCurrentUrl();

    return (href: string, exact?: boolean) =>
        exact
            ? currentUrl === href || currentUrl.startsWith(`${href}?`)
            : currentUrl === href ||
              currentUrl.startsWith(`${href}/`) ||
              currentUrl.startsWith(`${href}?`);
}

/** Вміст меню: однаковий для бічного острова на ПК і висувної панелі на планшеті й телефоні. */
function NavPanel({
    rail,
    onToggle,
    onNavigate,
    onSearch,
    layoutKey,
}: {
    rail: boolean;
    onSearch: () => void;
    onToggle?: () => void;
    onNavigate?: () => void;
    layoutKey: string;
}) {
    const { auth, staffSections } = usePage().props;
    const isActive = useActive();
    const reduce = useReducedMotion();
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const list = visibleGroups(auth.user?.is_admin, staffSections);

    return (
        <div className="flex h-full min-h-0 flex-col">
            <div
                className={cn(
                    'flex items-center gap-3 pt-1',
                    rail ? 'justify-center' : 'px-2',
                )}
            >
                <Link
                    href="/admin"
                    className="flex min-w-0 items-center gap-3"
                    onClick={onNavigate}
                >
                    <LogoMark />
                    {!rail && (
                        <span className="min-w-0 leading-tight">
                            <span className="block font-display text-[15px] font-bold text-(--gc-text)">
                                Game<span className="text-primary">Con</span>
                            </span>
                            <span className="flex items-center gap-1 text-xs font-medium text-(--gc-text-2)">
                                <ShieldCheck className="size-3" />{' '}
                                {tr('Адмін-панель')}
                            </span>
                        </span>
                    )}
                </Link>
            </div>
            {onToggle && (
                <button
                    type="button"
                    onClick={onToggle}
                    aria-label={
                        rail ? tr('Розгорнути меню') : tr('Згорнути меню')
                    }
                    title={rail ? tr('Розгорнути меню') : tr('Згорнути меню')}
                    className="absolute top-4 -right-3 z-10 flex size-6 items-center justify-center rounded-full bg-(--gc-l2) text-(--gc-text-2) ring-1 ring-white/15 transition-colors hover:text-(--gc-text)"
                >
                    <ChevronLeft
                        className={cn(
                            'size-3.5 transition-transform duration-300',
                            rail && 'rotate-180',
                        )}
                    />
                </button>
            )}

            <button
                type="button"
                onClick={onSearch}
                aria-label={tr('Пошук по адмінці')}
                title={rail ? tr('Пошук по адмінці') : undefined}
                className={cn(
                    'gc-admin-field mt-5 flex h-10 shrink-0 items-center gap-2 rounded-xl text-sm text-(--gc-text-2) hover:text-(--gc-text)',
                    rail ? 'mx-auto w-10 justify-center' : 'px-3',
                )}
            >
                <Search className="size-4 shrink-0" />
                {!rail && (
                    <>
                        <span className="flex-1 truncate text-left">
                            {tr('Пошук')}
                        </span>
                        <kbd className="hidden rounded-md px-1.5 text-xs ring-1 ring-(--gc-hairline-strong) lg:block">
                            Ctrl K
                        </kbd>
                    </>
                )}
            </button>

            <nav
                data-lenis-prevent
                className="-mx-1 mt-3 min-h-0 flex-1 [scrollbar-width:none] overflow-y-auto overscroll-contain px-1"
            >
                {list.map((group) => {
                    const activeGroup = group.items.some((item) =>
                        isActive(item.href, item.exact),
                    );
                    const open =
                        rail ||
                        (expanded[group.title] ??
                            (activeGroup || group.items[0]?.href === '/admin'));
                    return (
                        <div key={group.title} className="mt-3 first:mt-0">
                            {rail ? (
                                <span className="mx-auto my-2 block h-px w-6 bg-white/10" />
                            ) : (
                                <button
                                    type="button"
                                    aria-expanded={open}
                                    onClick={() =>
                                        setExpanded((prev) => ({
                                            ...prev,
                                            [group.title]: !open,
                                        }))
                                    }
                                    className={cn(
                                        'mb-1 flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-semibold hover:bg-(--gc-l2)',
                                        activeGroup
                                            ? 'text-sky-300'
                                            : 'text-(--gc-text-2)',
                                    )}
                                >
                                    <span className="flex-1">
                                        {group.title}
                                    </span>
                                    <span className="text-(--gc-text-2) tabular-nums">
                                        {group.items.length}
                                    </span>
                                    <ChevronDown
                                        className={cn(
                                            'size-4 motion-safe:transition-transform',
                                            open && 'rotate-180',
                                        )}
                                    />
                                </button>
                            )}
                            <div
                                hidden={!open}
                                className={
                                    open ? 'flex flex-col gap-0.5' : 'hidden'
                                }
                            >
                                {group.items.map(
                                    ({ label, href, icon: Icon, exact }) => {
                                        const active = isActive(href, exact);

                                        return (
                                            <Link
                                                key={href}
                                                href={href}
                                                prefetch={
                                                    open && navPrefetch()
                                                        ? 'hover'
                                                        : false
                                                }
                                                cacheFor="2m"
                                                onClick={onNavigate}
                                                aria-current={
                                                    active ? 'page' : undefined
                                                }
                                                title={rail ? label : undefined}
                                                aria-label={
                                                    rail ? label : undefined
                                                }
                                                className={cn(
                                                    'group relative flex h-10 items-center gap-3 rounded-xl text-[14px] font-medium transition-colors',
                                                    rail
                                                        ? 'justify-center'
                                                        : 'px-3',
                                                    active
                                                        ? 'text-(--gc-text)'
                                                        : 'text-(--gc-text-2) hover:bg-(--gc-l2) hover:text-(--gc-text)',
                                                )}
                                            >
                                                {active && (
                                                    <m.span
                                                        layoutId={`admin-nav-${layoutKey}`}
                                                        transition={motionOr(
                                                            reduce,
                                                            SNAP,
                                                        )}
                                                        className="absolute inset-0 rounded-xl bg-[var(--gc-own)]"
                                                    />
                                                )}
                                                <Icon
                                                    className={cn(
                                                        'relative size-[18px] shrink-0',
                                                        active
                                                            ? 'text-primary'
                                                            : 'text-(--gc-text-2) group-hover:text-(--gc-text-2)',
                                                    )}
                                                />
                                                {!rail && (
                                                    <span className="relative truncate">
                                                        {label}
                                                    </span>
                                                )}
                                            </Link>
                                        );
                                    },
                                )}
                            </div>
                        </div>
                    );
                })}
            </nav>

            <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-3">
                <Link
                    href="/feed"
                    onClick={onNavigate}
                    title={rail ? tr('Повернутися на сайт') : undefined}
                    aria-label={rail ? tr('Повернутися на сайт') : undefined}
                    className={cn(
                        'flex h-10 items-center gap-2 rounded-xl text-sm font-medium text-(--gc-text-2) transition-colors hover:bg-(--gc-l2) hover:text-(--gc-text)',
                        rail ? 'justify-center' : 'px-3',
                    )}
                >
                    <ArrowLeft className="size-4 shrink-0" />
                    {!rail && tr('Повернутися на сайт')}
                </Link>
                <div
                    className={cn(
                        'flex items-center gap-3',
                        rail ? 'justify-center' : 'px-2',
                    )}
                >
                    <UserAvatar user={auth.user} size="sm" showOnline={false} />
                    {!rail && (
                        <span className="min-w-0 leading-tight">
                            <span className="block truncate text-sm font-semibold text-(--gc-text)">
                                {auth.user.name}
                            </span>
                            <span className="block text-xs text-(--gc-text-2)">
                                {tr('Адміністратор')}
                            </span>
                        </span>
                    )}
                </div>
            </div>
        </div>
    );
}

/** Вибрана вкладка видна одразу, навіть коли рядок довший за екран. */
const showTab = (el: HTMLElement | null) => {
    const row = el?.closest('nav');
    if (el && row && row.scrollWidth > row.clientWidth)
        row.scrollLeft = el.offsetLeft - 16;
};

function AdminContent({ children }: PropsWithChildren) {
    const { auth, staffSections } = usePage().props;
    const active = useActive();
    const group = visibleGroups(auth.user?.is_admin, staffSections).find((g) =>
        g.items.some((item) => active(item.href, item.exact)),
    );
    const region = useRef<HTMLDivElement>(null);
    const [headings, setHeadings] = useState<HTMLElement[]>([]);
    const reduce = useReducedMotion();
    useFound(region, usePage().url);
    useEffect(() => {
        const node = region.current;
        if (!node) return;
        // Тільки видимі заголовки поточної сторінки, без полів форм і діалогів.
        const collect = () => {
            const next = Array.from(
                node.querySelectorAll<HTMLElement>('h2'),
            ).filter(
                (el) =>
                    el.offsetParent !== null &&
                    el.textContent?.trim() &&
                    !el.closest('[role="dialog"]'),
            );
            setHeadings((previous) =>
                previous.length === next.length &&
                previous.every((el, i) => el === next[i])
                    ? previous
                    : next,
            );
        };
        const observer = new MutationObserver(collect);
        observer.observe(node, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['hidden', 'open'],
        });
        collect();
        return () => observer.disconnect();
    }, []);
    return (
        <>
            {group && !active('/admin', true) && (
                <div className="mb-5 flex min-w-0 flex-col gap-3 text-(--gc-text) sm:flex-row sm:items-start">
                    {
                        <nav
                            aria-label={tr('Розділи групи')}
                            className="-mx-4 min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto px-4 sm:mx-0 sm:px-0"
                        >
                            {/* На телефоні — один рядок, що гортається: дві колонки кнопок займали пів екрана. */}
                            <div className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap">
                                {group.items.map(
                                    ({ href, icon: Icon, label, exact }) => {
                                        const selected = active(href, exact);
                                        return (
                                            <Link
                                                key={href}
                                                href={href}
                                                ref={
                                                    selected
                                                        ? showTab
                                                        : undefined
                                                }
                                                aria-current={
                                                    selected
                                                        ? 'page'
                                                        : undefined
                                                }
                                                className={cn(
                                                    'inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm whitespace-nowrap',
                                                    selected
                                                        ? 'gc-on font-semibold'
                                                        : 'gc-solid-2 hover:underline',
                                                )}
                                            >
                                                <Icon className="size-4 shrink-0" />
                                                {label}
                                            </Link>
                                        );
                                    },
                                )}
                            </div>
                        </nav>
                    }
                    {headings.length > 1 && (
                        <select
                            aria-label={tr('Перейти до підрозділу')}
                            className="gc-solid-2 h-10 w-full max-w-full min-w-0 rounded-xl px-3 text-sm font-medium sm:w-52"
                            value=""
                            onChange={(event) => {
                                const heading =
                                    headings[Number(event.target.value)];
                                if (!heading) return;
                                heading.tabIndex = -1;
                                heading.focus({ preventScroll: true });
                                heading.scrollIntoView({
                                    block: 'start',
                                    behavior: reduce ? 'instant' : 'smooth',
                                });
                            }}
                        >
                            <option value="" disabled>
                                {tr('На цій сторінці')} ({headings.length})
                            </option>
                            {headings.map((el, i) => (
                                <option key={i} value={i}>
                                    {el.textContent?.trim()}
                                </option>
                            ))}
                        </select>
                    )}
                </div>
            )}
            <div
                ref={region}
                className="min-w-0 [overflow-wrap:anywhere] [&_code]:[overflow-wrap:normal] [&_fieldset]:min-w-0 [&_h2]:scroll-mt-24 [&_h2]:focus-visible:outline-sky-400 [&_section]:min-w-0 [&_select]:max-w-full [&_textarea]:max-w-full [&_th]:whitespace-nowrap"
            >
                {children}
            </div>
        </>
    );
}

/** Термінова проблема сервера: видно на кожній сторінці адмінки, поки її не вирішено. */
function ServerAlert({
    problem,
}: {
    problem: { title: string; text: string };
}) {
    return (
        <section
            role="alert"
            className="mx-auto mb-5 flex max-w-[1280px] flex-wrap items-start gap-x-4 gap-y-3 rounded-2xl bg-[#b3261e] p-4 text-[#fff]"
        >
            <ShieldAlert className="mt-0.5 size-5 shrink-0" />
            <div className="min-w-0 flex-1 basis-64">
                <h2 className="text-[15px] font-semibold">
                    {tr(problem.title)}
                </h2>
                <p className="mt-1 text-sm leading-relaxed wrap-anywhere whitespace-pre-line">
                    {problem.text}
                </p>
            </div>
            <button
                type="button"
                onClick={() =>
                    router.post(
                        '/admin/health/snooze',
                        {},
                        { preserveScroll: true, preserveState: true },
                    )
                }
                className="h-10 rounded-xl bg-[#7d1711] px-4 text-sm font-medium hover:bg-[#65110c]"
            >
                {tr('Нагадати завтра')}
            </button>
        </section>
    );
}

export default function AdminLayout({ children }: PropsWithChildren) {
    const { modules, auth, staffSections, siteWatch } = usePage().props;
    const current = usePlayerShown();
    const { currentUrl } = useCurrentUrl();
    const reduce = useReducedMotion();
    const [rail, setRail] = useState(readRail);
    const [drawer, setDrawer] = useState(false);
    const [search, setSearch] = useState(false);
    const groupsForMe = visibleGroups(auth.user?.is_admin, staffSections);

    const toggleRail = () =>
        setRail((value) => {
            try {
                localStorage.setItem(RAIL_KEY, value ? 'wide' : 'rail');
            } catch {
                // Приватний режим — вибір діє до перезавантаження.
            }

            return !value;
        });

    // Перейшли в інший розділ — висувне меню закривається.
    useEffect(() => setDrawer(false), [currentUrl]);

    // Ctrl+K / ⌘K — пошук по всій адмінці.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (
                !(event.ctrlKey || event.metaKey) ||
                event.key.toLowerCase() !== 'k'
            )
                return;
            event.preventDefault();
            setDrawer(false);
            setSearch((value) => !value);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    const openSearch = () => {
        setDrawer(false);
        setSearch(true);
    };

    return (
        <VkProvider>
            <div className="gc-admin relative min-h-dvh bg-(--gc-page) text-(--gc-text)">
                <PaletteSync />
                <div aria-hidden className="gc-admin__mesh" />

                {/* ПК: бічний острів; згортається в смугу з іконками й назад. */}
                <m.aside
                    initial={false}
                    animate={{ width: rail ? 76 : 260 }}
                    transition={motionOr(reduce, SNAP)}
                    className="gc-solid fixed top-3 bottom-3 left-3 z-40 hidden flex-col rounded-2xl p-3 [view-transition-name:gc-sidebar] lg:flex"
                >
                    <NavPanel
                        rail={rail}
                        onToggle={toggleRail}
                        onSearch={openSearch}
                        layoutKey="side"
                    />
                </m.aside>

                <header className="gc-phone-top sticky top-0 z-30 px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] lg:hidden">
                    {/* Ім'я переходу — на самій капсулі: на обгортці воно ізолює підкладку й ламає розмиття. */}
                    <div className="gc-solid relative flex h-14 items-center rounded-2xl px-2 [view-transition-name:gc-topbar]">
                        <button
                            type="button"
                            onClick={() => setDrawer(true)}
                            aria-label={tr('Меню адмінки')}
                            aria-expanded={drawer}
                            className="mr-3 flex size-10 items-center justify-center rounded-xl bg-(--gc-l2)"
                        >
                            <Menu className="size-5" />
                        </button>
                        <Link
                            href="/admin"
                            className="flex items-center gap-2.5"
                        >
                            <LogoMark className="size-9" />
                            <span className="leading-tight">
                                <span className="block font-display text-[15px] font-bold text-(--gc-text)">
                                    Game
                                    <span className="text-primary">Con</span>
                                </span>
                                <span className="flex items-center gap-1 text-[11px] font-medium text-(--gc-text-2)">
                                    <ShieldCheck className="size-3" />{' '}
                                    {tr('Адмін-панель')}
                                </span>
                            </span>
                        </Link>
                        <button
                            type="button"
                            onClick={openSearch}
                            aria-label={tr('Пошук по адмінці')}
                            className="mr-2 ml-auto flex size-10 items-center justify-center rounded-full bg-(--gc-l2) text-(--gc-text)"
                        >
                            <Search className="size-4" />
                        </button>
                        <Link
                            href="/feed"
                            aria-label={tr('Повернутися на сайт')}
                            className="flex size-10 items-center justify-center rounded-full bg-(--gc-l2) text-(--gc-text)"
                        >
                            <ArrowLeft className="size-4" />
                        </Link>
                    </div>
                </header>

                <AdminSearch
                    open={search}
                    onOpenChange={setSearch}
                    sections={groupsForMe.flatMap((g) =>
                        g.items.map((item) => ({
                            label: item.label,
                            href: item.href,
                            icon: item.icon,
                            group: g.title,
                            words: [g.title, item.label, item.href].join(' '),
                        })),
                    )}
                />

                <DialogPrimitive.Root open={drawer} onOpenChange={setDrawer}>
                    <AnimatePresence>
                        {drawer && (
                            <DialogPrimitive.Portal forceMount>
                                <DialogPrimitive.Overlay forceMount asChild>
                                    <m.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        className="fixed inset-0 z-50 bg-black/50 lg:hidden"
                                    />
                                </DialogPrimitive.Overlay>
                                <DialogPrimitive.Content
                                    forceMount
                                    asChild
                                    aria-describedby={undefined}
                                >
                                    <m.div
                                        initial={
                                            reduce
                                                ? { opacity: 0 }
                                                : { x: '-105%' }
                                        }
                                        animate={
                                            reduce ? { opacity: 1 } : { x: 0 }
                                        }
                                        exit={
                                            reduce
                                                ? { opacity: 0 }
                                                : { x: '-105%' }
                                        }
                                        transition={motionOr(reduce, SNAP)}
                                        className="gc-admin gc-solid fixed top-2 bottom-2 left-2 z-50 flex w-[min(300px,calc(100vw-1rem))] flex-col rounded-2xl p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-(--gc-text) focus:outline-none lg:hidden"
                                    >
                                        <DialogPrimitive.Title className="sr-only">
                                            {tr('Меню адмінки')}
                                        </DialogPrimitive.Title>
                                        <DialogPrimitive.Close
                                            aria-label={tr('Закрити')}
                                            className="absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-xl bg-(--gc-l2) text-(--gc-text-2) hover:text-(--gc-text)"
                                        >
                                            <X className="size-4" />
                                        </DialogPrimitive.Close>
                                        <NavPanel
                                            rail={false}
                                            onNavigate={() => setDrawer(false)}
                                            onSearch={openSearch}
                                            layoutKey="drawer"
                                        />
                                    </m.div>
                                </DialogPrimitive.Content>
                            </DialogPrimitive.Portal>
                        )}
                    </AnimatePresence>
                </DialogPrimitive.Root>

                <main
                    id="main-content"
                    tabIndex={-1}
                    className={cn(
                        'relative px-4 py-6 transition-[margin] duration-300 outline-none sm:px-6 lg:px-8 lg:py-8',
                        rail ? 'lg:ml-[92px]' : 'lg:ml-[276px]',
                        current &&
                            'pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-28',
                    )}
                >
                    {siteWatch && <ServerAlert problem={siteWatch} />}
                    <NavigationSkeleton>
                        <PageTransition className="gc-vt-main mx-auto max-w-[1280px]">
                            <AdminContent>{children}</AdminContent>
                        </PageTransition>
                    </NavigationSkeleton>
                </main>
                {modules.includes('music') && (
                    <>
                        <PlayerBar standalone />
                        <ConnectListener />
                    </>
                )}
            </div>
        </VkProvider>
    );
}
