import { formatText } from '@/components/gc/inline-format';
import { SiteTour } from '@/components/onboarding/site-tour';
import {
    CreateButton,
    ComposeSheet,
    LiveDock,
} from '@/components/gc/live-dock';
import { CreateMenu } from '@/components/shell/create-menu';
import { DownloadApp } from '@/components/shell/download-app';
import { useIsActive, useNavItems } from '@/components/shell/nav-items';
import { QuickLinks } from '@/components/shell/quick-links';
import { SideRail } from '@/components/shell/side-rail';
import { AlertBanner } from '@/components/alerts/alert-banner';
import { Link, router, usePage } from '@inertiajs/react';
import {
    Bookmark,
    CloudDownload,
    Keyboard,
    LayoutDashboard,
    LifeBuoy,
    LogOut,
    Megaphone,
    TriangleAlert,
    Eye,
    MessageSquareHeart,
    Headset,
    Snowflake,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { SiteBackground } from '@/components/backgrounds/site-background';
import { Seasonal } from '@/components/gc/seasonal';
import { Konami } from '@/components/gc/konami';
import { AccountSwitcher } from '@/components/gc/account-switcher';
import { useStreamerMode } from '@/components/settings/streamer-mode-switch';
import { SoundCheckHost } from '@/components/gc/sound-check-host';
import { CallElsewhere } from '@/components/gc/call-elsewhere';
import { IncomingCall } from '@/components/gc/incoming-call';
import { forgetOfflinePages } from '@/lib/offline';
import { InboxListener } from '@/components/gc/inbox-listener';
import { NotificationsMenu } from '@/components/gc/notifications-menu';
import { QuickSearch } from '@/components/gc/quick-search';
import { StatusDialog } from '@/components/gc/status-dialog';
import { UserAvatar } from '@/components/gc/user-avatar';
import { CallStage } from '@/components/gc/call-stage';
import { VoiceBar } from '@/components/gc/voice-bar';
import { BillingHost } from '@/components/billing/billing-host';
import { PhonePrompt } from '@/components/phone/phone-prompt';
import { ConnectListener } from '@/components/music/connect-ui';
import { PlayerBar } from '@/components/music/player-bar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { usePlayerShown } from '@/lib/connect';
import { usePlugin } from '@/lib/plugins';
import { useSnow } from '@/lib/snow';
import { cn } from '@/lib/utils';
import { NavigationSkeleton } from '@/components/gc/navigation-skeleton';
import { PageTransition } from '@/components/gc/page-transition';
import { LanguageMenu } from '@/components/gc/language-switcher';
import { clockTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { updateNotice } from '@/lib/update-notice';
import { lineOfUrl } from '@/lib/lines';
import { CommandPalette } from '@/components/gc/command-palette';
import { isPanelView, SplitPanel } from '@/components/gc/split-panel';
import { PaletteSync } from '@/components/gc/palette-sync';
import { ThemeMenuItem } from '@/components/gc/theme-toggle';
import {
    FeedbackDialog,
    KeyboardShortcuts,
    openFeedback,
    openShortcuts,
    WhatsNewDialog,
} from '@/components/gc/site-extras';
import { SiteFooter } from '@/components/gc/site-footer';
import { VkProvider } from '@/components/vk/vk-provider';

/** Меню облікового запису (аватар): спільне для шапки сайту й розділу «Музика». */
export function UserMenu({ rail = false }: { rail?: boolean } = {}) {
    const { auth } = usePage().props;
    const user = auth.user;
    const statusOn = usePlugin('status_emoji');
    const supportOn = usePlugin('support_tickets');
    const [statusOpen, setStatusOpen] = useState(false);
    const snow = useSnow();

    return (
        <>
            <StatusDialog
                user={user}
                open={statusOpen}
                onOpenChange={setStatusOpen}
            />
            <DropdownMenu>
                <DropdownMenuTrigger
                    className={
                        rail
                            ? 'gc-rail__item gc-rail__item--me'
                            : 'gc-profile-capsule'
                    }
                >
                    <span
                        aria-hidden
                        className={rail ? 'gc-rail__icon' : 'contents'}
                    >
                        <UserAvatar user={user} size="sm" showOnline={rail} />
                    </span>
                    <span className={rail ? 'gc-rail__label' : 'sr-only'}>
                        {user.first_name}
                    </span>
                    <span className="sr-only">
                        {tr('меню облікового запису')}
                    </span>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                    side={rail ? 'right' : 'bottom'}
                    sideOffset={rail ? 16 : 8}
                    align="end"
                    className="gc-web-pop w-64 rounded-2xl p-1.5"
                >
                    <DropdownMenuItem
                        asChild
                        className="rounded-xl p-2.5 focus:bg-white/[0.06]"
                    >
                        <Link
                            href={`/${user.username}`}
                            className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-white/5"
                        >
                            <UserAvatar
                                user={user}
                                size="md"
                                showOnline={false}
                            />
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold">
                                    {user.name}
                                </span>
                                <span className="block truncate text-xs text-white/45">
                                    {tr('Відкрити профіль')}
                                </span>
                            </span>
                        </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-white/5" />
                    {statusOn && (
                        <DropdownMenuItem
                            onSelect={() => setStatusOpen(true)}
                            className="rounded-lg focus:bg-white/[0.06]"
                        >
                            <span className="flex size-4 items-center justify-center text-sm leading-none">
                                {user.status_emoji ?? '🙂'}
                            </span>
                            <span className="min-w-0 flex-1 truncate">
                                {user.status || user.status_emoji
                                    ? (user.status ?? tr('Статус'))
                                    : tr('Встановити статус')}
                            </span>
                        </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                        asChild
                        className="hidden rounded-lg focus:bg-white/[0.06] md:flex"
                    >
                        <Link href="/saved">
                            <Bookmark /> {tr('Збережене')}
                        </Link>
                    </DropdownMenuItem>
                    {user.is_admin && (
                        <DropdownMenuItem
                            asChild
                            className="rounded-lg focus:bg-white/[0.06]"
                        >
                            <Link href="/admin">
                                <LayoutDashboard /> {tr('Адмін-панель')}
                            </Link>
                        </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                        className="hidden rounded-lg focus:bg-white/[0.06] md:flex"
                        onSelect={openFeedback}
                    >
                        <MessageSquareHeart /> {tr('Відгук адмінам')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                        asChild
                        className="hidden rounded-lg focus:bg-white/[0.06] md:flex"
                    >
                        <Link href="/help">
                            <LifeBuoy /> {tr('Довідка')}
                        </Link>
                    </DropdownMenuItem>
                    {supportOn && (
                        <DropdownMenuItem
                            asChild
                            className="rounded-lg focus:bg-white/[0.06]"
                        >
                            <Link href="/support">
                                <Headset /> {tr('Підтримка')}
                            </Link>
                        </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                        className="hidden rounded-lg focus:bg-white/[0.06] md:flex"
                        onSelect={openShortcuts}
                    >
                        <Keyboard /> {tr('Гарячі клавіші')}
                    </DropdownMenuItem>
                    <ThemeMenuItem />
                    {snow.available && (
                        <DropdownMenuItem
                            className="rounded-lg focus:bg-white/[0.06]"
                            onSelect={() => snow.set(!snow.on)}
                        >
                            <Snowflake />{' '}
                            {snow.on
                                ? tr('Вимкнути сніг')
                                : tr('Увімкнути сніг')}
                        </DropdownMenuItem>
                    )}
                    <LanguageMenu />
                    <DropdownMenuSeparator className="bg-white/5" />
                    <AccountSwitcher variant="menu" />
                    <DropdownMenuItem
                        className="rounded-lg text-rose-300 focus:bg-rose-500/10 focus:text-rose-200"
                        onSelect={() => {
                            forgetOfflinePages();
                            router.post('/logout');
                        }}
                    >
                        <LogOut className="text-rose-300" /> {tr('Вийти')}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </>
    );
}

/**
 * Шапка. ПК і планшет: плаваюча скляна панель із назвою, пошуком, завантаженням додатка,
 * трьома кнопками швидкого переходу, сповіщеннями й «Створити». Телефон: логотип, пошук, «+», сповіщення й аватар.
 */
function Topbar() {
    const { modules } = usePage().props;

    return (
        <header className="gc-lobby-top">
            <div className="gc-lobby-top__bar">
                <Link
                    href="/feed"
                    className="gc-wordmark"
                    aria-label={`GameCon ${tr('де свої поруч')}`}
                >
                    <img
                        className="size-8"
                        src="/images/brand/logo-mark.webp"
                        alt=""
                    />
                    <span className="gc-wordmark__text">
                        GameCon{' '}
                        <span className="gc-wordmark__line">
                            {tr('де свої поруч')}
                        </span>
                    </span>
                </Link>
                <QuickSearch className="gc-lobby-search min-w-0" />
                <div className="gc-lobby-top__end">
                    <DownloadApp />
                    <QuickLinks />
                    {modules.includes('feed') && (
                        <CreateButton className="gc-header-create" />
                    )}
                    <NotificationsMenu />
                    <CreateMenu />
                    <span className="md:hidden">
                        <UserMenu />
                    </span>
                </div>
            </div>
        </header>
    );
}

/** Живий док: розділи з меню + бейджі непрочитаного. */
function DockHost() {
    const isActive = useIsActive();
    const items = useNavItems();

    return <LiveDock items={items} isActive={isActive} />;
}

function Announcement() {
    const { site } = usePage().props;

    if (!site.announcement) {
        return null;
    }

    return (
        <div className="glass mb-4 flex items-start gap-3 rounded-2xl px-4 py-3 text-sm text-white/80">
            <Megaphone
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-[var(--gc-accent)]"
            />
            <p className="leading-relaxed whitespace-pre-line">
                {formatText(site.announcement)}
            </p>
        </div>
    );
}

/** Активний збій зі сторінки статусу: тонкий рядок з посиланням на подробиці. */
/** Адміністратор дивиться сайт очима людини — нагадування й вихід. */
function ViewAsBanner() {
    const { viewAs } = usePage().props;

    if (!viewAs) return null;

    return (
        <div className="mb-4 flex items-center gap-3 rounded-2xl bg-amber-400/15 px-4 py-3 text-sm text-amber-100">
            <Eye className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
                {tr(
                    'Ви бачите сайт очима {name} (@{username}). Лише перегляд.',
                    {
                        name: viewAs.name,
                        username: viewAs.username,
                    },
                )}
            </span>
            <a
                href="/view-as/stop"
                className="shrink-0 font-semibold text-white hover:underline"
            >
                {tr('Вийти')}
            </a>
        </div>
    );
}

/** «Сайт оновиться о 4:00»: за 15 хвилин до оновлення, а за хвилину до нього зникає саме. */
function UpdateBanner() {
    const page = usePage().props.updateAt;
    const [updateAt, setUpdateAt] = useState(page);
    const [, tick] = useState(0);
    useEffect(() => setUpdateAt(page), [page]);
    // Вкладка могла бути відкрита ще до того, як оновлення запланували чи скасували.
    useEffect(() => {
        const timer = window.setInterval(async () => {
            if (document.hidden) return;
            const answer = await fetch('/api/v1/site-update').catch(() => null);
            if (answer?.ok) setUpdateAt((await answer.json()).at);
        }, 120_000);
        return () => window.clearInterval(timer);
    }, []);
    const { on, next } = updateNotice(updateAt, Date.now());

    useEffect(() => {
        if (next === null) return;
        // Довші таймери браузер спрацьовує одразу, тож перевіряємо щонайрідше раз на годину.
        const timer = window.setTimeout(
            () => tick((n) => n + 1),
            Math.min(next, 3_600_000) + 200,
        );
        return () => window.clearTimeout(timer);
    });

    if (!on || !updateAt) return null;

    return (
        <div
            role="status"
            className="gc-solid mb-4 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm"
        >
            <CloudDownload
                aria-hidden
                className="size-4 shrink-0 text-[var(--gc-accent)]"
            />
            <p>
                <span className="font-semibold">
                    {tr('О {time} сайт оновиться.', {
                        time: clockTime(
                            new Date(updateAt * 1000).toISOString(),
                        ),
                    })}
                </span>{' '}
                {tr('Перерва — кілька секунд. Збережіть, що пишете.')}
            </p>
        </div>
    );
}

function IncidentBanner() {
    const { incident } = usePage().props;

    if (!incident) {
        return null;
    }

    return (
        <Link
            href="/status"
            className="glass mb-4 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm text-white/80 transition hover:text-white"
        >
            <TriangleAlert
                aria-hidden
                className={cn(
                    'size-4 shrink-0',
                    incident.severity === 'major'
                        ? 'text-red-400'
                        : 'text-amber-300',
                )}
            />
            <span className="min-w-0 flex-1 truncate">{incident.title}</span>
            <span className="shrink-0 text-xs text-white/45">
                {tr('Подробиці')}
            </span>
        </Link>
    );
}

/** Остання сторінка сайту поза «Музикою» — куди веде «‹ Назад» у розділі (layouts/music-layout.tsx). */
export const LAST_PAGE_KEY = 'gc:last-page';

/** Відкритий діалог / канал: без футера й нижньої капсули — композер біля низу екрана. */
function isChatImmersive(url: string): boolean {
    return (
        /^\/messages\/\d+/.test(url) ||
        url.startsWith('/messages/with/') ||
        url.startsWith('/messages/saved') ||
        url.startsWith('/hub') ||
        /^\/c\/[^/]+\/channels(\/|$)/.test(url)
    );
}

export default function SocialLayout({ children }: PropsWithChildren) {
    const { auth, modules } = usePage().props;
    const { url } = usePage();
    const current = usePlayerShown();
    useStreamerMode();
    const paletteOn = usePlugin('command_palette');
    const chatImmersive = isChatImmersive(url);
    const [phone, setPhone] = useState(false);
    useEffect(() => {
        const media = window.matchMedia('(max-width: 767px)');
        const update = () => setPhone(media.matches);
        update();
        media.addEventListener('change', update);
        return () => media.removeEventListener('change', update);
    }, []);
    const hubList =
        phone &&
        url.startsWith('/hub') &&
        !new URLSearchParams(url.split('?')[1]).has('room');
    // Лінія розділу: колір рейки в шапці, станції й активного пункту (resources/css/lines.css).
    const line = lineOfUrl(url);
    useEffect(() => {
        document.documentElement.dataset.line = line;
        return () => {
            delete document.documentElement.dataset.line;
        };
    }, [line]);
    // Компактна стрічка (№297) — клас на <html>, діє на всі стрічки й картки.
    useEffect(() => {
        document.documentElement.classList.toggle(
            'gc-compact',
            !!auth.user.feed_compact,
        );
    }, [auth.user.feed_compact]);
    // Режим «Простий» (№280): крупніше, з підписами, без анімацій.
    useEffect(() => {
        document.documentElement.classList.toggle(
            'gc-simple',
            !!auth.user.simple_ui,
        );
    }, [auth.user.simple_ui]);

    useEffect(() => {
        if (url.startsWith('/music')) {
            return;
        }

        try {
            sessionStorage.setItem(LAST_PAGE_KEY, url);
        } catch {
            // Приватний режим без сховища — «Назад» поведе в стрічку.
        }
    }, [url]);

    // Сторінка в панелі «поруч» (розділений екран) — лише вміст, без шапки, меню й плеєра.
    if (isPanelView()) {
        return (
            <div className="relative min-h-dvh">
                <PaletteSync />
                <SiteBackground />
                <main className="min-w-0 p-3">{children}</main>
            </div>
        );
    }

    return (
        <VkProvider>
            <div className="gc-vk-page relative min-h-dvh">
                <PaletteSync />
                {modules.includes('messages') && (
                    <>
                        <InboxListener userId={auth.user.id} />
                        <IncomingCall userId={auth.user.id} />
                        <CallElsewhere userId={auth.user.id} />
                    </>
                )}
                <SiteBackground />
                <Seasonal />
                <Konami />
                <Topbar />
                <SideRail account={<UserMenu rail />} />
                <div
                    className={cn(
                        'gc-lobby-shell mx-auto w-full max-w-[var(--gc-shell-max)] px-3 pt-[calc(92px+env(safe-area-inset-top))] sm:px-6',
                        chatImmersive
                            ? 'pb-2'
                            : current
                              ? 'pb-[calc(12rem+env(safe-area-inset-bottom))] md:pb-32'
                              : 'pb-[calc(8rem+env(safe-area-inset-bottom))] md:pb-4',
                    )}
                >
                    <main
                        id="main-content"
                        tabIndex={-1}
                        className="gc-vt-main min-w-0 outline-none"
                    >
                        <ViewAsBanner />
                        <UpdateBanner />
                        <IncidentBanner />
                        <AlertBanner />
                        <Announcement />
                        <NavigationSkeleton>
                            <PageTransition>{children}</PageTransition>
                        </NavigationSkeleton>
                        {!chatImmersive && <SiteFooter className="mb-4" />}
                    </main>
                </div>
                {/* Є нижнє меню — панель розмови живе в його ряду (LiveDock). */}
                {chatImmersive && !hubList && <VoiceBar />}
                <CallStage />
                <SoundCheckHost />
                {modules.includes('music') && (
                    <>
                        <PlayerBar />
                        <ConnectListener />
                    </>
                )}
                <BillingHost />
                <PhonePrompt />
                {(!chatImmersive || hubList) && <DockHost />}
                <ComposeSheet />
                <SiteTour />
                <FeedbackDialog />
                <WhatsNewDialog />
                <KeyboardShortcuts username={auth.user.username} />
                {paletteOn && (
                    <>
                        <CommandPalette />
                        <SplitPanel />
                    </>
                )}
            </div>
        </VkProvider>
    );
}
