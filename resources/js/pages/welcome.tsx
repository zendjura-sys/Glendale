import { Head, Link } from '@inertiajs/react';
import {
    ArrowRight,
    BadgeCheck,
    CalendarDays,
    ChevronRight,
    Crown,
    Layers,
    Lock,
    Mic,
    Newspaper,
    Phone,
    Podcast,
    ShieldCheck,
    Smartphone,
    UsersRound,
    Wallet,
} from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { HeroAurora } from '@/components/backgrounds/hero-aurora';
import { SiteBackground } from '@/components/backgrounds/site-background';
import { Seasonal } from '@/components/gc/seasonal';
import { SiteFooter } from '@/components/gc/site-footer';
import { UserAvatar } from '@/components/gc/user-avatar';
import { GuestHeader } from '@/components/guest/guest-header';
import { compactNumber, plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { motionOr, RISE } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { login, register } from '@/routes';
import type { UserCard } from '@/types';

type Props = {
    stats: { users: number; online: number; posts: number };
    members: UserCard[];
    canRegister: boolean;
    tagline?: string;
};

/** Скільки учасників має бути, щоб показувати лічильник (менше виглядає порожньо). */
const PROOF_FROM = 50;

function Reveal({
    children,
    delay = 0,
    className,
}: {
    children: ReactNode;
    delay?: number;
    className?: string;
}) {
    const reduce = useReducedMotion();

    return (
        <m.div
            initial={reduce ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={motionOr(reduce, { ...RISE, delay })}
            className={className}
        >
            {children}
        </m.div>
    );
}

/** Основна кнопка: суцільний індиго, без анімованих ефектів. */
function PrimaryCta({
    href,
    children,
    className,
}: {
    href: string;
    children: ReactNode;
    className?: string;
}) {
    return (
        <Link href={href} className={cn('gc-home-cta', className)}>
            {children}
        </Link>
    );
}

function SecondaryCta({
    href,
    children,
}: {
    href: string;
    children: ReactNode;
}) {
    return (
        <Link href={href} className="gc-home-cta gc-home-cta--ghost">
            {children}
        </Link>
    );
}

/** Прев’ю продукту: чат, голосова кімната й подія — як у справжньому лобі. */
function Preview() {
    const people = [
        { n: 'СМ', c: '#6366f1' },
        { n: 'АК', c: '#0ea5e9' },
        { n: 'ОП', c: '#10b981' },
        { n: 'ДЛ', c: '#f59e0b' },
    ];

    return (
        <div className="relative mx-auto w-full max-w-[460px]" aria-hidden>
            <div className="gc-home-card rounded-3xl p-5 sm:pb-14">
                <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-full bg-[#6366f1] text-sm font-semibold text-white">
                        #
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="gc-home-title truncate text-[15px] font-semibold">
                            {tr('Вечірні розмови')}
                        </p>
                        <p className="gc-home-muted text-xs">
                            {tr('128 учасників · 12 онлайн')}
                        </p>
                    </div>
                </div>
                <div className="mt-5 space-y-3 text-[14px]">
                    <div className="flex items-end gap-2">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#0ea5e9] text-[10px] font-semibold text-white">
                            АК
                        </span>
                        <p className="gc-home-bubble rounded-2xl rounded-bl-md px-3.5 py-2">
                            {tr('Хто сьогодні на вечірню зустріч? 🔥')}
                        </p>
                    </div>
                    <div className="flex justify-end">
                        <p className="rounded-2xl rounded-br-md bg-[#6366f1] px-3.5 py-2 text-white">
                            {tr('Я! Буду о 20:00')}
                        </p>
                    </div>
                    <div className="flex items-end gap-2">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#10b981] text-[10px] font-semibold text-white">
                            ОП
                        </span>
                        <p className="gc-home-bubble rounded-2xl rounded-bl-md px-3.5 py-2">
                            {tr('Заходьте в голосову кімнату 🎧')}
                        </p>
                    </div>
                </div>
            </div>

            <div className="gc-home-card mt-3 flex items-center gap-3 rounded-2xl p-4 sm:absolute sm:-right-8 sm:-bottom-10 sm:mt-0 sm:w-[260px]">
                <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                    <Mic className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="gc-home-title truncate text-sm font-semibold">
                        {tr('Голосова кімната')}
                    </p>
                    <div className="mt-1.5 flex -space-x-1.5">
                        {people.map((p) => (
                            <span
                                key={p.n}
                                className="gc-home-ring flex size-7 items-center justify-center rounded-full text-[9px] font-semibold text-white"
                                style={{ background: p.c }}
                            >
                                {p.n}
                            </span>
                        ))}
                    </div>
                </div>
                <span className="size-2 rounded-full bg-emerald-500" />
            </div>

            <div className="gc-home-card mt-3 hidden items-center gap-3 rounded-2xl p-4 sm:absolute sm:-top-9 sm:-right-8 sm:mt-0 sm:flex sm:w-[220px]">
                <span className="flex size-9 items-center justify-center rounded-xl bg-[#6366f1]/15 text-[#6366f1]">
                    <CalendarDays className="size-4" />
                </span>
                <div className="min-w-0">
                    <p className="gc-home-title truncate text-sm font-semibold">
                        {tr('Турнір у суботу')}
                    </p>
                    <p className="gc-home-muted text-xs">
                        {tr('19:00 · 24 підуть')}
                    </p>
                </div>
            </div>
        </div>
    );
}

type Feature = { icon: LucideIcon; title: string; text: string };

export default function Welcome({
    stats,
    members,
    canRegister,
    tagline,
}: Props) {
    const reduce = useReducedMotion();
    const showProof = stats.users >= PROOF_FROM;
    const features: Feature[] = [
        {
            icon: Newspaper,
            title: tr('Стрічка й друзі'),
            text: tr(
                'Пости, фото й відео, реакції й живі обговорення. Хто з друзів поруч — видно одразу.',
            ),
        },
        {
            icon: Mic,
            title: tr('Чати й голос'),
            text: tr(
                'Особисті й групові чати, голосові кімнати й дзвінки — для двох або для всієї компанії.',
            ),
        },
        {
            icon: UsersRound,
            title: tr('Спільноти'),
            text: tr(
                'Свої сторінки з правилами, адмінами й подіями. Знайди однодумців або збери власне коло.',
            ),
        },
        {
            icon: Crown,
            title: tr('Сім’ї та команди'),
            text: tr(
                'Спільний банк, звіти, чергування й події — штаб для тих, хто тримається разом.',
            ),
        },
        {
            icon: Layers,
            title: tr('Твоє лобі'),
            text: tr(
                'Головна збирається з віджетів, які ти розставляєш сам, а живі кнопки підказують, що відбувається просто зараз.',
            ),
        },
        {
            icon: CalendarDays,
            title: tr('Події'),
            text: tr(
                'Зустрічі, ефіри й сезонні події з нагородами для профілю — нагадаємо вчасно.',
            ),
        },
        {
            icon: Podcast,
            title: 'GameCast',
            text: tr(
                'Живі розмовні ефіри: ведучі, гості й слухачі. Формати 1 на 1, 2 на 2 або свій, #теми й питання з залу.',
            ),
        },
        {
            icon: Phone,
            title: tr('Свій номер'),
            text: tr(
                'Внутрішній номер для дзвінків і повідомлень: випадковий — безкоштовно, красивий — на вибір.',
            ),
        },
    ];
    const promises: { icon: LucideIcon; text: string }[] = [
        { icon: Wallet, text: tr('Безкоштовно') },
        { icon: ShieldCheck, text: tr('Захищено GC ID Protect') },
        { icon: Lock, text: tr('Без реклами в стрічці друзів') },
        { icon: Smartphone, text: tr('Android, iPhone, ПК') },
    ];

    return (
        <>
            <Head title={tr('Соцмережа, де свої поруч')} />
            <SiteBackground />
            <Seasonal />
            <GuestHeader />

            <main id="main-content" className="gc-home relative">
                <section className="relative overflow-hidden px-5 pt-28 pb-20 sm:pt-36 lg:pb-28">
                    <HeroAurora focus={{ x: 0.68, y: 0.45, mobileX: 0.7 }} />
                    <div
                        aria-hidden
                        className="gc-hero-veil pointer-events-none absolute inset-0 z-0"
                    />
                    <div className="relative z-10 mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-16 lg:grid-cols-[1.1fr_1fr]">
                        <m.div
                            initial={reduce ? false : { y: 16 }}
                            animate={{ y: 0 }}
                            transition={motionOr(reduce, RISE)}
                        >
                            <span className="gc-home-chip inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px] font-medium">
                                <span className="size-1.5 rounded-full bg-emerald-500" />
                                {tr('Соцмережа для своїх')}
                            </span>
                            <h1 className="gc-hero-title mt-6 font-display text-[clamp(2.8rem,7vw,5.2rem)] leading-[0.98] font-semibold tracking-[-0.045em]">
                                {tr('Твої люди.')}
                                <br />
                                <span className="gc-hero-accent">
                                    {tr('Твоє місце.')}
                                </span>
                            </h1>
                            <p className="gc-hero-sub mt-6 max-w-[34rem] text-[17px] leading-relaxed">
                                {tagline ||
                                    tr(
                                        'Друзі, спільноти й сім’ї, живі чати й голосові кімнати, події та ефіри — усе, щоб завжди бути поруч зі своїми.',
                                    )}
                            </p>

                            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
                                {canRegister && (
                                    <PrimaryCta href={register.url()}>
                                        {tr('Створити акаунт')}
                                        <ArrowRight className="size-4" />
                                    </PrimaryCta>
                                )}
                                <SecondaryCta href={login.url()}>
                                    {tr('У мене вже є акаунт')}
                                </SecondaryCta>
                            </div>

                            <Link
                                href="/app"
                                className="gc-home-link group mt-6 inline-flex items-center gap-2.5 text-sm font-medium"
                            >
                                <img
                                    src="/images/app/logo.webp"
                                    alt=""
                                    width={24}
                                    height={24}
                                    className="size-6 rounded-[7px]"
                                />
                                {tr('Офіційний застосунок')}
                                <span className="gc-home-muted hidden sm:inline">
                                    · {tr('Android, iPhone, ПК')}
                                </span>
                                <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                            </Link>

                            {showProof && (
                                <div className="mt-10 flex items-center gap-3">
                                    <div className="flex -space-x-2">
                                        {members.slice(0, 5).map((mb) => (
                                            <UserAvatar
                                                key={mb.id}
                                                user={mb}
                                                size="sm"
                                                showOnline={false}
                                                className="gc-home-ring rounded-full"
                                            />
                                        ))}
                                    </div>
                                    <p className="gc-home-muted text-sm">
                                        <span className="gc-home-title font-semibold">
                                            {compactNumber(stats.users)}{' '}
                                            {plural(stats.users, [
                                                'учасник',
                                                'учасники',
                                                'учасників',
                                            ])}
                                        </span>
                                        {stats.online > 0 && (
                                            <>
                                                {' · '}
                                                {stats.online}{' '}
                                                {tr('зараз онлайн')}
                                            </>
                                        )}
                                    </p>
                                </div>
                            )}
                        </m.div>

                        <m.div
                            initial={reduce ? false : { opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={motionOr(reduce, {
                                ...RISE,
                                delay: 0.12,
                            })}
                            className="lg:pl-10"
                        >
                            <Preview />
                        </m.div>
                    </div>
                </section>

                <section className="mx-auto max-w-[1200px] px-5">
                    <Reveal className="gc-home-card grid grid-cols-2 gap-px overflow-hidden rounded-3xl lg:grid-cols-4">
                        {promises.map((p) => (
                            <div
                                key={p.text}
                                className="flex items-center gap-3 px-5 py-5"
                            >
                                <p.icon className="size-5 shrink-0 text-[#6366f1]" />
                                <span className="gc-home-title text-sm font-medium">
                                    {p.text}
                                </span>
                            </div>
                        ))}
                    </Reveal>
                </section>

                <section className="mx-auto max-w-[1200px] px-5 py-24">
                    <Reveal className="mx-auto max-w-2xl text-center">
                        <h2 className="gc-home-title font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-semibold tracking-[-0.04em]">
                            {tr('Усе для спілкування — в одному місці')}
                        </h2>
                        <p className="gc-home-muted mt-4 text-[17px]">
                            {tr(
                                'Від першого «привіт» до вечора з усією компанією: чати, голос, спільноти й події.',
                            )}
                        </p>
                    </Reveal>

                    <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {features.map((f, i) => (
                            <Reveal
                                key={f.title}
                                delay={Math.min(i, 6) * 0.04}
                                className="gc-home-card gc-home-card--hover rounded-3xl p-6"
                            >
                                <span className="flex size-11 items-center justify-center rounded-2xl bg-[#6366f1]/12 text-[#6366f1]">
                                    <f.icon className="size-5" aria-hidden />
                                </span>
                                <h3 className="gc-home-title mt-5 font-display text-lg font-semibold tracking-[-0.02em]">
                                    {f.title}
                                </h3>
                                <p className="gc-home-muted mt-2 text-sm leading-relaxed">
                                    {f.text}
                                </p>
                            </Reveal>
                        ))}
                    </div>
                </section>

                <section className="mx-auto max-w-[1200px] px-5 pb-20">
                    <Reveal className="gc-home-card grid items-center gap-10 rounded-[32px] p-8 sm:p-12 lg:grid-cols-[1.3fr_1fr]">
                        <div>
                            <h2 className="gc-home-title font-display text-[clamp(1.7rem,3vw,2.4rem)] font-semibold tracking-[-0.035em]">
                                {tr('Для лідерів спільнот і сімей')}
                            </h2>
                            <ul className="mt-6 space-y-3.5">
                                {[
                                    tr(
                                        'Сторінка спільноти з правилами, адмінами, подіями й власною стіною.',
                                    ),
                                    tr(
                                        'Значок перевіреної спільноти й публічний рейтинг сімей.',
                                    ),
                                    tr(
                                        'Штаб сім’ї: анкета новачка, чергування, спільний банк і підсумки сезону однією картинкою.',
                                    ),
                                ].map((line) => (
                                    <li
                                        key={line}
                                        className="gc-home-muted flex gap-3 text-[15px]"
                                    >
                                        <BadgeCheck className="mt-0.5 size-5 shrink-0 text-[#6366f1]" />
                                        {line}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="flex flex-col items-start gap-3 lg:items-end">
                            <span className="gc-home-muted text-sm">
                                {tr('Безкоштовно для спільнот і сімей')}
                            </span>
                            {canRegister && (
                                <PrimaryCta href={register.url()}>
                                    {tr('Створити спільноту')}
                                    <ArrowRight className="size-4" />
                                </PrimaryCta>
                            )}
                        </div>
                    </Reveal>
                </section>

                <section className="mx-auto max-w-[1200px] px-5 pb-24">
                    <Reveal className="gc-home-final relative overflow-hidden rounded-[32px] px-8 py-16 text-center sm:px-16 sm:py-20">
                        <h2 className="gc-home-title font-display text-[clamp(2rem,4vw,3rem)] font-semibold tracking-[-0.04em]">
                            {tr('Твої вже тут')}
                        </h2>
                        <p className="gc-home-muted mx-auto mt-4 max-w-md text-[17px]">
                            {tr(
                                'Реєстрація займає хвилину. Без реклами в стрічці друзів.',
                            )}
                        </p>
                        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                            {canRegister && (
                                <PrimaryCta href={register.url()}>
                                    {tr('Приєднатися безкоштовно')}
                                    <ArrowRight className="size-4" />
                                </PrimaryCta>
                            )}
                            <SecondaryCta href="/app">
                                <Smartphone className="size-4" />
                                {tr('Офіційний застосунок')}
                            </SecondaryCta>
                        </div>
                    </Reveal>
                </section>
            </main>

            <SiteFooter className="py-8" />
        </>
    );
}
