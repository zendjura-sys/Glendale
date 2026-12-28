import { Link, usePage } from '@inertiajs/react';
import { ChevronLeft, LifeBuoy } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { Fragment, useRef } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import { PageTransition } from '@/components/gc/page-transition';
import { CenterMark } from '@/components/settings/center-mark';
import { PageMap, useSettingsBlock } from '@/components/settings/page-map';
import {
    ResetSection,
    useSectionVersion,
} from '@/components/settings/reset-section';
import { SaveState } from '@/components/settings/save-state';
import { SUBPAGES, useSettingsGroups } from '@/components/settings/sections';
import { SettingsSearch } from '@/components/settings/settings-search';
import { tr } from '@/lib/i18n';
import { motionOr, SNAP } from '@/lib/motion';
import { useFound } from '@/lib/use-found';
import { cn } from '@/lib/utils';

export default function SettingsLayout({ children }: PropsWithChildren) {
    const { url } = usePage();
    const reduce = useReducedMotion();
    const groups = useSettingsGroups();
    const region = useRef<HTMLDivElement>(null);
    useFound(region, url);
    const [version, rebuild] = useSectionVersion();

    const pages = groups.flatMap((group) =>
        group.items.map((item) => ({
            ...item,
            words: `${group.title} ${group.brand} ${group.was}`,
        })),
    );
    // У бічному меню — лише окремі сторінки, без посилань на блоки всередині них.
    const menu = groups
        .map((group) => ({
            ...group,
            items: group.items.filter(
                (item) => !item.deep && item.href.startsWith('/settings/'),
            ),
        }))
        .filter((group) => group.items.length > 0);
    const path = url.split(/[?#]/)[0];
    const sub = SUBPAGES[path];
    const active = sub?.parent ?? path;
    const section = pages.find((item) => item.href === path);
    const title = sub?.title ?? section?.title ?? tr('Налаштування');
    const home = path === '/settings';
    const parent = sub && pages.find((item) => item.href === sub.parent);

    if (home)
        return (
            <div className="mx-auto max-w-[980px]">
                <h1 className="mb-4 font-display text-2xl font-bold text-white">
                    {title}
                </h1>
                <SettingsSearch pages={pages} className="mb-7" />
                {children}
            </div>
        );

    return (
        <div className="mx-auto flex max-w-[980px] flex-col gap-6 md:flex-row">
            <aside className="hidden w-[232px] shrink-0 md:block">
                <div className="sticky top-[var(--gc-stick)]">
                    <Link
                        href="/settings"
                        className="mb-3 block px-1 font-display text-xl font-bold text-white"
                    >
                        {tr('Налаштування')}
                    </Link>
                    <SettingsSearch pages={pages} className="mb-3" wide />
                    <nav
                        className="gc-group max-h-[calc(100dvh-var(--gc-stick)-7.5rem)] overflow-y-auto p-1.5"
                        aria-label={tr('Налаштування')}
                    >
                        {menu.map((group, gi) => (
                            <div
                                key={group.title}
                                role="group"
                                aria-label={group.title}
                            >
                                <p
                                    className={cn(
                                        'flex items-center gap-2 px-2 pb-1 text-xs font-semibold text-(--gc-text-2)',
                                        gi > 0 ? 'pt-3' : 'pt-1.5',
                                    )}
                                >
                                    <CenterMark
                                        center={group.key}
                                        className="size-5"
                                    />
                                    {group.title}
                                </p>
                                {group.items.map(
                                    ({ title: name, href, icon: Icon }) => (
                                        <Link
                                            key={href}
                                            href={href}
                                            aria-current={
                                                active === href
                                                    ? 'page'
                                                    : undefined
                                            }
                                            className={cn(
                                                'relative flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors',
                                                active === href
                                                    ? 'text-white'
                                                    : 'text-white/60 hover:bg-white/[0.045] hover:text-white',
                                            )}
                                        >
                                            {/* Підсвітка відкритого розділу «перетікає» між пунктами. */}
                                            {active === href && (
                                                <m.span
                                                    layoutId="settings-nav-active"
                                                    transition={motionOr(
                                                        reduce,
                                                        SNAP,
                                                    )}
                                                    className="absolute inset-0 rounded-lg bg-[var(--gc-own)]"
                                                />
                                            )}
                                            <Icon className="relative size-4 shrink-0" />
                                            <span className="relative min-w-0">
                                                {name}
                                            </span>
                                        </Link>
                                    ),
                                )}
                            </div>
                        ))}
                        <Link
                            href="/help"
                            className="mt-2 flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm font-medium text-white/60 hover:bg-white/[0.045] hover:text-white"
                        >
                            <LifeBuoy className="size-4 shrink-0" />
                            {tr('Довідка')}
                        </Link>
                    </nav>
                </div>
            </aside>

            <div ref={region} className="min-w-0 flex-1">
                <Link
                    href={parent?.href ?? '/settings'}
                    className={cn(
                        'mb-1 -ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-white/60 hover:text-white',
                        !parent && 'md:hidden',
                    )}
                >
                    <ChevronLeft className="size-5" />
                    {parent?.title ?? tr('Налаштування')}
                </Link>
                {/* Липне до верху: «Збережено» видно й тоді, коли сторінку прогорнули. */}
                <div className="pointer-events-none sticky top-[calc(var(--gc-stick)+0.25rem)] z-30 flex h-0 justify-end">
                    <SaveState />
                </div>
                <div className="mb-5 pr-28">
                    <h1 className="font-display text-2xl font-bold text-white">
                        {title}
                    </h1>
                    {section && (
                        <p className="mt-1 text-sm text-white/50">
                            {section.description}
                        </p>
                    )}
                </div>
                <PageMap key={path} page={title}>
                    <PageTransition nested className="space-y-7">
                        <Fragment key={version}>{children}</Fragment>
                    </PageTransition>
                </PageMap>
                <ResetSection path={path} onDone={rebuild} />
            </div>
        </div>
    );
}

/**
 * Група налаштувань у стилі iOS: заголовок і пояснення над нею, під ними — плоска підкладка з
 * радіусом 12px. Усередині — рядки (SettingsRow / SettingsSwitch), розділені тонкими лініями, або
 * довільний вміст (сітки тем, фонів тощо). `list` — група лише з рядків, без внутрішніх відступів.
 */
export function SettingsCard({
    title,
    description,
    children,
    tone = 'default',
    list = false,
    icon,
}: PropsWithChildren<{
    title: string;
    /** Значок перед заголовком (напр. щит GC ID Protect). */
    icon?: ReactNode;
    description?: string;
    tone?: 'default' | 'danger';
    list?: boolean;
}>) {
    const block = useRef<HTMLElement>(null);
    const same = useSettingsBlock(title, block);

    return (
        <section
            ref={block}
            className="scroll-mt-[calc(var(--gc-stick)+0.5rem)]"
        >
            <div className={cn('px-1', (!same || description) && 'mb-2')}>
                <h2
                    className={cn(
                        same && 'sr-only',
                        'flex items-center gap-2 text-[15px] font-semibold',
                        tone === 'danger' ? 'text-rose-300' : 'text-white',
                    )}
                >
                    {icon}
                    {title}
                </h2>
                {description && (
                    <p className="mt-0.5 text-[13px] leading-snug text-white/50">
                        {description}
                    </p>
                )}
            </div>
            <div
                className={cn(
                    'gc-group',
                    list ? 'px-4 sm:px-5' : 'p-4 sm:p-5',
                    tone === 'danger' && 'gc-group--danger',
                )}
            >
                {children}
            </div>
        </section>
    );
}

/** Список рядків усередині групи з довільним вмістом: тонка лінія зверху, рядки на всю ширину групи. */
export function SettingsRows({
    children,
    className,
}: PropsWithChildren<{ className?: string }>) {
    return (
        <div
            className={cn(
                'gc-rows -mx-4 mt-4 border-t px-4 sm:-mx-5 sm:px-5',
                className,
            )}
        >
            {children}
        </div>
    );
}

/**
 * Рядок налаштування: назва (і підказка) ліворуч, елемент керування праворуч. `stack` — на телефоні
 * поле переноситься під назву (довгі поля вводу), на ширших екранах стоїть праворуч.
 */
export function SettingsRow({
    label,
    hint,
    icon,
    htmlFor,
    stack = false,
    children,
    className,
}: PropsWithChildren<{
    label: ReactNode;
    hint?: ReactNode;
    icon?: ReactNode;
    htmlFor?: string;
    stack?: boolean;
    className?: string;
}>) {
    return (
        <div
            className={cn(
                'gc-row flex min-h-12 gap-x-4 gap-y-2 py-3',
                stack ? 'flex-col sm:flex-row sm:items-center' : 'items-center',
                className,
            )}
        >
            <div className="flex min-w-0 flex-1 items-center gap-3 sm:max-w-[45%]">
                {icon && (
                    <span className="flex shrink-0 text-white/50 [&_svg]:size-[18px]">
                        {icon}
                    </span>
                )}
                <div className="min-w-0">
                    <label
                        htmlFor={htmlFor}
                        className="block text-[15px] text-white"
                    >
                        {label}
                    </label>
                    {hint && (
                        <p className="mt-0.5 text-[13px] leading-snug text-white/50">
                            {hint}
                        </p>
                    )}
                </div>
            </div>
            <div
                className={cn(
                    'ml-auto flex min-w-0 shrink-0 items-center justify-end gap-2',
                    stack && 'w-full sm:w-auto sm:flex-1',
                )}
            >
                {children}
            </div>
        </div>
    );
}

/** Рядок-перемикач: увесь рядок — мітка, перемикач праворуч. */
export function SettingsSwitch({
    label,
    hint,
    icon,
    checked,
    onChange,
    disabled,
}: {
    label: ReactNode;
    hint?: ReactNode;
    icon?: ReactNode;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
}) {
    return (
        <label className="gc-row flex min-h-12 cursor-pointer items-center gap-4 py-3">
            {icon && (
                <span className="flex shrink-0 text-white/50 [&_svg]:size-[18px]">
                    {icon}
                </span>
            )}
            <span className="min-w-0 flex-1">
                <span className="block text-[15px] text-white">{label}</span>
                {hint && (
                    <span className="mt-0.5 block text-[13px] leading-snug text-pretty text-white/50 first-letter:uppercase">
                        {hint}
                    </span>
                )}
            </span>
            <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked)}
                className="gc-switch shrink-0"
            />
        </label>
    );
}
