import { LeaveFamily, LeaveReasonsCard } from '@/components/families/leave';
import type { LeaveSummary } from '@/components/families/leave';
import { LeadershipCard } from '@/components/leader/leadership-card';
import type { LeadershipState } from '@/components/leader/leadership-card';
import { thumb } from '@/lib/thumb';
import { Discussions } from '@/components/discussions/discussions';
import { OnboardingCard } from '@/components/families/onboarding-card';
import type { OnboardingCardData } from '@/components/families/onboarding-card';
import { FamilyWelcomeCard } from '@/components/families/welcome-card';
import type { FamilyWelcome } from '@/components/families/welcome-card';
import { MonthCard } from '@/components/families/month-card';
import type { FamilyMonth } from '@/components/families/month-card';
import { PromotionCard } from '@/components/families/promotion-card';
import type { MyPromotion } from '@/components/families/promotion-card';
import { NewbieCard } from '@/components/families/newbie-card';
import type { NewbieProgress } from '@/components/families/newbie-card';
import { Link } from '@inertiajs/react';
import {
    BarChart3,
    CalendarDays,
    ChevronRight,
    ClipboardCheck,
    ClipboardList,
    Clock3,
    Package,
    ScrollText,
    Trophy,
    UserPlus,
    Wallet,
    BookOpen,
    CalendarClock,
    Gavel,
    Handshake,
    Map,
    History,
    KeyRound,
    Scale,
    Users,
    Vote,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { DonationJarCard } from '@/components/gc/donation-jar';
import type { DonationJar } from '@/components/gc/donation-jar';
import { FamilyChatCard } from '@/components/families/family-chat-card';
import type { FamilyChatData } from '@/components/families/family-chat-card';
import { FamilyShell } from '@/components/families/family-shell';
import { InviteLinkButton } from '@/components/gc/invite-link';
import { Amount, Panel, kyivDateTime } from '@/components/families/ui';
import { timeAgo } from '@/lib/format';
import { uah, uahShort } from '@/lib/money';
import { cn } from '@/lib/utils';
import type {
    AuditEntry,
    FamilyShellProps,
    LeaderboardRow,
    LedgerEntry,
} from '@/types';
import { tr } from '@/lib/i18n';
import { DailyTasksCard } from '@/components/families/daily-tasks';
import type { FamilyDaily } from '@/components/families/daily-tasks';
import { ProbationCard } from '@/components/families/probation';
import type { ProbationState } from '@/components/families/probation';
import { GroupPlaylists } from '@/components/music/group-playlists';
import { WeeklyGoalsCard } from '@/components/families/weekly-goals';
import { BentoFill, LiveBlock } from '@/components/lobby/bento-feed';
import { SharedCollectionsPanel } from '@/components/profile/shared-collections';
import { TaskRow } from '@/components/families/task-row';
import type { FamilyTask } from '@/components/families/task-row';
import type { WeeklyGoal } from '@/components/families/weekly-goals';

type Props = FamilyShellProps & {
    /** Чому йдуть: варіанти під час виходу й підсумок лідерові. */
    leave_options: Record<string, string>;
    leave_reasons: LeaveSummary | null;
    leadership?: LeadershipState | null;
    tasks?: FamilyTask[];
    onboarding?: OnboardingCardData | null;
    welcome?: FamilyWelcome | null;
    newbie?: NewbieProgress | null;
    promotion?: MyPromotion | null;
    month?: FamilyMonth;
    /** Власний випробувальний термін (поки триває). */
    probation?: (ProbationState & { mentor: string | null }) | null;
    daily?: FamilyDaily | null;
    stats: {
        week_earned: number;
        week_total: number;
        pending_reports: number;
        warns: number;
        warn_limit: number;
    };
    leaders: LeaderboardRow[];
    goals?: WeeklyGoal[];
    events: {
        id: number;
        title: string;
        type: string;
        type_label: string;
        starts_at: string;
    }[];
    transactions: LedgerEntry[];
    low_stock: {
        id: number;
        name: string;
        quantity: number;
        min_stock: number | null;
        unit: string | null;
    }[];
    activity: AuditEntry[];
    /** Чат сім’ї: сьогодні, останні повідомлення, ШІ-підсумок. */
    chat?: FamilyChatData | null;
    /** Обкладинка: цифри сім’ї за тиждень. */
    hero?: HeroStats;
    /** Банка Monobank сім’ї (відкладений проп). */
    donation?: DonationJar | null;
};

type HeroStats = {
    week_reports: number;
    week_reward: number;
    active: number;
    days: number[];
    score: number;
    place: number | null;
    age_days: number;
};

/**
 * Обкладинка огляду: картинка сім’ї (своя або тематична), а на матовому склі —
 * головне: скарбниця, тиждень сім’ї, активні люди, місце в сезоні й графік звітів за 7 днів.
 */
function FamilyHero({ family, hero }: Props & { hero: HeroStats }) {
    const max = Math.max(1, ...hero.days);
    const weekdays = hero.days.map((_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - (6 - i));
        return d.toLocaleDateString('uk-UA', { weekday: 'narrow' });
    });
    const cells = [
        { label: tr('Скарбниця'), value: uahShort(family.treasury ?? 0) },
        {
            label: tr('Виплачено за тиждень'),
            value: uahShort(hero.week_reward),
        },
        { label: tr('Звітів схвалено'), value: String(hero.week_reports) },
        {
            label: tr('Активні'),
            value: `${hero.active}/${family.members_count}`,
        },
    ];

    return (
        <section
            className={cn('gc-family-hero', family.cover_url && 'has-cover')}
            aria-label={tr('Сім’я за тиждень')}
        >
            {family.cover_url && (
                <img
                    src={thumb(family.cover_url, 1280)}
                    alt=""
                    className="gc-family-hero__art"
                />
            )}
            <div className="gc-family-hero__top">
                <span className="gc-family-hero__chip">
                    <Trophy className="size-3.5" aria-hidden />
                    {hero.place
                        ? tr('{place} місце в сезоні', { place: hero.place })
                        : tr('Поза рейтингом сезону')}
                </span>
                <span className="gc-family-hero__chip">
                    {tr('{score} очок', { score: hero.score })}
                </span>
                <span className="gc-family-hero__chip max-sm:hidden">
                    {tr('Разом {days} дн.', { days: hero.age_days })}
                </span>
            </div>
            <div className="gc-family-hero__glass">
                <dl className="gc-family-hero__stats">
                    {cells.map((c) => (
                        <div key={c.label}>
                            <dt>{c.label}</dt>
                            <dd>{c.value}</dd>
                        </div>
                    ))}
                </dl>
                <figure className="gc-family-hero__chart">
                    <figcaption>{tr('Звіти за 7 днів')}</figcaption>
                    <div className="gc-family-hero__bars">
                        {hero.days.map((n, i) => (
                            <div key={i} title={String(n)}>
                                <span
                                    style={{
                                        height: `${Math.max(6, (n / max) * 100)}%`,
                                    }}
                                    className={cn(n > 0 && 'is-on')}
                                />
                                <small>{weekdays[i]}</small>
                            </div>
                        ))}
                    </div>
                </figure>
            </div>
        </section>
    );
}

export default function FamilyOverview(props: Props) {
    const { family, stats, events, transactions, low_stock, activity } = props;
    const leaders = props.leaders.filter((row) => row.points > 0);
    const base = `/f/${family.slug}`;
    // Що чекає на мене зараз — один дотик до потрібного розділу.
    const b: Partial<Record<string, number>> = props.badges ?? {};
    const attention = [
        {
            count: b.queue ?? 0,
            label: tr('Звіти й виплати на перевірку'),
            href: `${base}/queue`,
            icon: ClipboardCheck,
        },
        {
            count: b.applications ?? 0,
            label: tr('Заявки до сім’ї'),
            href: `${base}/members`,
            icon: UserPlus,
        },
        {
            count: b.alerts ?? 0,
            label: tr('Підозрілі рухи на складі'),
            href: `${base}/warehouse`,
            icon: Package,
        },
        {
            count: b.my_pending ?? 0,
            label: tr('Мої звіти чекають перевірки'),
            href: `${base}/reports`,
            icon: Clock3,
        },
    ].filter((a) => a.count > 0);

    return (
        <FamilyShell
            {...props}
            title={tr('Огляд')}
            hero={props.hero && <FamilyHero {...props} hero={props.hero} />}
            chat={
                props.chat && (
                    <FamilyChatCard chat={props.chat} tag={family.tag} />
                )
            }
        >
            {/* Огляд сім’ї — мозаїка живих блоків, як лобі: мітка у вирізі, порожнє не показуємо. */}
            <div className="gc-bento gc-lobby-bento gc-family-bento">
                {props.welcome && (
                    <LiveBlock wide badge={tr('Запросіть склад')} tone="accent">
                        <FamilyWelcomeCard data={props.welcome} />
                    </LiveBlock>
                )}
                <LiveBlock wide badge={tr('Мій тиждень')}>
                    <dl className="grid grid-cols-2 gap-y-3 p-4 sm:grid-cols-4 sm:divide-x sm:divide-[var(--gc-hairline)]">
                        {[
                            {
                                label: tr('Заробив'),
                                value: uahShort(stats.week_earned),
                                tone: 'text-[var(--gc-live)]',
                            },
                            {
                                label: tr('Виплати сім’ї'),
                                value: uahShort(stats.week_total),
                            },
                            {
                                label: tr('Звіти на перевірці'),
                                value: stats.pending_reports,
                            },
                            {
                                label: tr('Попередження'),
                                value: `${stats.warns}/${stats.warn_limit}`,
                                tone:
                                    stats.warns > 0
                                        ? 'text-red-400'
                                        : undefined,
                            },
                        ].map((m) => (
                            <div
                                key={m.label}
                                className="min-w-0 sm:px-4 sm:first:pl-0"
                            >
                                <dt className="truncate text-[12px] text-[var(--gc-text-2)]">
                                    {m.label}
                                </dt>
                                <dd
                                    className={cn(
                                        'mt-0.5 text-[22px] leading-tight font-extrabold tabular-nums',
                                        m.tone,
                                    )}
                                >
                                    {m.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </LiveBlock>

                {attention.length > 0 && (
                    <LiveBlock badge={tr('Потрібна увага')} tone="alert">
                        <ul className="space-y-1 p-3" data-family-attention>
                            {attention.map((a) => (
                                <li key={a.href}>
                                    <Link
                                        href={a.href}
                                        className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-[var(--gc-l2)]"
                                    >
                                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--gc-l2)] text-[var(--gc-accent)]">
                                            <a.icon className="size-[18px]" />
                                        </span>
                                        <span className="min-w-0 flex-1 text-sm font-medium">
                                            {a.label}
                                        </span>
                                        <span className="gc-family-link__badge">
                                            {a.count}
                                        </span>
                                        <ChevronRight className="size-4 text-[var(--gc-text-2)]" />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </LiveBlock>
                )}

                <LeadershipCard state={props.leadership} className="" />
                {props.onboarding && (
                    <LiveBlock wide badge={tr('Перші кроки')} tone="accent">
                        <OnboardingCard base={base} data={props.onboarding} />
                    </LiveBlock>
                )}

                {props.probation && (
                    <LiveBlock badge={tr('Випробування')} tone="accent">
                        <ProbationCard data={props.probation} />
                    </LiveBlock>
                )}

                {props.daily && props.daily.tasks.length > 0 && (
                    <LiveBlock
                        badge={
                            props.daily.done ? tr('Виконано') : tr('Сьогодні')
                        }
                        tone={props.daily.done ? undefined : 'accent'}
                    >
                        <DailyTasksCard data={props.daily} />
                    </LiveBlock>
                )}

                {props.newbie && (
                    <LiveBlock badge={tr('Новачок')} tone="accent">
                        <NewbieCard data={props.newbie} />
                    </LiveBlock>
                )}

                {(props.tasks?.length ?? 0) > 0 && (
                    <LiveBlock badge={tr('Справи')} tone="accent">
                        <Panel
                            flat
                            title={tr('Мої й вільні справи')}
                            icon={ClipboardList}
                            actions={
                                <Link
                                    href={`${base}/tasks`}
                                    className="text-xs font-semibold text-[var(--gc-accent)]"
                                >
                                    {tr('Усі')}
                                </Link>
                            }
                        >
                            <ul className="divide-y divide-[var(--gc-hairline)]">
                                {props.tasks?.map((t) => (
                                    <TaskRow
                                        key={t.id}
                                        task={t}
                                        url={`${base}/tasks`}
                                    />
                                ))}
                            </ul>
                        </Panel>
                    </LiveBlock>
                )}

                {props.promotion && (
                    <LiveBlock badge={tr('Мій ранг')} tone="accent">
                        <PromotionCard
                            data={props.promotion}
                            href={`/f/${props.family.slug}/promotions`}
                        />
                    </LiveBlock>
                )}

                {events.length > 0 && (
                    <LiveBlock badge={tr('Події')} tone="accent">
                        <Panel
                            flat
                            title={tr('Найближчі події')}
                            icon={CalendarDays}
                            actions={
                                family.sections?.events !== false && (
                                    <Link
                                        href={`${base}/events`}
                                        className="text-xs font-semibold text-[var(--gc-accent)]"
                                    >
                                        {tr('Усі')}
                                    </Link>
                                )
                            }
                        >
                            <ul className="space-y-2">
                                {events.map((e) => (
                                    <li
                                        key={e.id}
                                        className="gc-solid-2 flex items-center gap-3 rounded-xl px-3 py-2.5"
                                    >
                                        <CalendarDays className="size-4 text-[var(--gc-accent)]" />
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-medium">
                                                {e.title}
                                            </div>
                                            <div className="text-xs text-[var(--gc-text-2)]">
                                                {e.type_label} ·{' '}
                                                {kyivDateTime(e.starts_at)}
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    </LiveBlock>
                )}

                {(props.goals?.length ?? 0) > 0 && (
                    <LiveBlock badge={tr('Цілі')}>
                        <WeeklyGoalsCard
                            goals={props.goals ?? []}
                            settingsHref={
                                props.can['settings.manage']
                                    ? `${base}/settings`
                                    : null
                            }
                        />
                    </LiveBlock>
                )}

                {props.month && (
                    <LiveBlock badge={tr('Місяць до місяця')}>
                        <MonthCard data={props.month} />
                    </LiveBlock>
                )}

                {leaders.length > 0 && (
                    <LiveBlock badge={tr('Рейтинг')}>
                        <Panel
                            flat
                            title={tr('Лідери тижня')}
                            icon={BarChart3}
                            actions={
                                family.sections?.rating !== false && (
                                    <Link
                                        href={`${base}/rating`}
                                        className="text-xs font-semibold text-[var(--gc-accent)]"
                                    >
                                        {tr('Усі')}
                                    </Link>
                                )
                            }
                        >
                            <ol className="space-y-1.5">
                                {leaders.map((row) => (
                                    <li
                                        key={row.id}
                                        className="gc-solid-2 flex items-center gap-3 rounded-xl px-3 py-2"
                                    >
                                        <span
                                            className={cn(
                                                'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
                                                row.place === 1
                                                    ? 'bg-[var(--gc-accent-strong)] text-white'
                                                    : 'bg-[var(--gc-l3)] text-[var(--gc-text-2)]',
                                            )}
                                        >
                                            {row.place}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                                            {row.display}
                                        </span>
                                        <span className="text-xs text-[var(--gc-text-2)]">
                                            {uah(row.earned)}
                                        </span>
                                        <span className="w-12 text-right font-bold text-[var(--gc-accent)] tabular-nums">
                                            {row.points}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </Panel>
                    </LiveBlock>
                )}

                {low_stock.length > 0 && (
                    <LiveBlock badge={tr('Склад')} tone="alert">
                        <Panel
                            flat
                            title={tr('Закінчується на складі')}
                            icon={Package}
                        >
                            <ul className="space-y-1.5">
                                {low_stock.map((i) => (
                                    <li
                                        key={i.id}
                                        className="flex items-center justify-between rounded-xl bg-red-500/[0.07] px-3 py-2 text-sm"
                                    >
                                        <span>{i.name}</span>
                                        <span className="text-red-400 tabular-nums">
                                            {i.quantity}
                                            {i.unit ? ` ${i.unit}` : ''}{' '}
                                            {tr('/ мін.')} {i.min_stock}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    </LiveBlock>
                )}

                {transactions.length > 0 && (
                    <LiveBlock badge={tr('Банк')}>
                        <Panel
                            flat
                            title={tr('Мої операції')}
                            icon={Wallet}
                            actions={
                                <Link
                                    href={`${base}/bank`}
                                    className="text-xs font-semibold text-[var(--gc-accent)]"
                                >
                                    {tr('Усі')}
                                </Link>
                            }
                        >
                            <ul className="divide-y divide-[var(--gc-hairline)]">
                                {transactions.map((t) => (
                                    <li
                                        key={t.id}
                                        className="flex items-center gap-3 py-2"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="text-sm">
                                                {t.type_label}
                                            </div>
                                            <div className="truncate text-xs text-[var(--gc-text-2)]">
                                                {t.comment ??
                                                    timeAgo(t.created_at)}
                                            </div>
                                        </div>
                                        <Amount value={t.amount} />
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    </LiveBlock>
                )}

                {activity.length > 0 && (
                    <LiveBlock badge={tr('Журнал')}>
                        <Panel
                            flat
                            title={tr('Остання активність')}
                            icon={ScrollText}
                            actions={
                                <Link
                                    href={`${base}/audit`}
                                    className="text-xs font-semibold text-[var(--gc-accent)]"
                                >
                                    {tr('Усі')}
                                </Link>
                            }
                        >
                            <ul className="space-y-2.5">
                                {activity.map((a) => (
                                    <li key={a.id} className="flex gap-2.5">
                                        <span
                                            className={cn(
                                                'mt-1.5 size-1.5 shrink-0 rounded-full',
                                                a.action.includes('REJECT') ||
                                                    a.action.includes('KICK') ||
                                                    a.action.includes('PUNISH')
                                                    ? 'bg-red-400'
                                                    : 'bg-emerald-400',
                                            )}
                                        />
                                        <div className="min-w-0 text-xs">
                                            <div>
                                                <span className="font-semibold">
                                                    {a.action_label}
                                                </span>
                                                {a.target && (
                                                    <span> · {a.target}</span>
                                                )}
                                            </div>
                                            <div className="text-[var(--gc-text-2)]">
                                                {a.actor ?? '—'} ·{' '}
                                                {timeAgo(a.created_at)}
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    </LiveBlock>
                )}

                {props.donation && (
                    <LiveBlock badge={tr('Банка')}>
                        <DonationJarCard
                            jar={props.donation}
                            title={tr('Підтримати сім’ю')}
                        />
                    </LiveBlock>
                )}

                {/* Порожні місця мозаїки — випадкові швидкі переходи в розділи. */}
                <BentoFill pool={fillers(props)} />
            </div>

            <div className="flex flex-wrap items-center gap-3">
                {props.can['members.manage'] && (
                    <InviteLinkButton
                        url={`${base}/invite-link`}
                        className="gc-ghost-btn"
                    />
                )}
                {!props.can.owner && (
                    <LeaveFamily base={base} options={props.leave_options} />
                )}
            </div>
            <div className="mx-auto mt-4 w-full max-w-5xl space-y-4">
                {props.leave_reasons && (
                    <LeaveReasonsCard data={props.leave_reasons} />
                )}
                <GroupPlaylists scope="family" id={family.id} />
                <SharedCollectionsPanel scope="family" id={family.id} />
                <Discussions subject={{ type: 'family', id: family.id }} />
            </div>
        </FamilyShell>
    );
}

/** Розділи для заповнення порожніх місць мозаїки: лише ті, що людина бачить. */
function fillers(props: Props) {
    const { family, can } = props;
    const base = `/f/${family.slug}`;
    const items: {
        key: string;
        title: string;
        hint: string;
        href: string;
        icon: LucideIcon;
        on: boolean;
    }[] = [
        {
            key: 'charter',
            title: tr('Статут'),
            hint: tr('Правила сім’ї й чинна редакція'),
            href: `${base}/charter`,
            icon: Scale,
            on: true,
        },
        {
            key: 'wiki',
            title: tr('Вікі'),
            hint: tr('Інструкції та корисні сторінки'),
            href: `${base}/wiki`,
            icon: BookOpen,
            on: true,
        },
        {
            key: 'polls',
            title: tr('Голосування'),
            hint: tr('Рішення, які приймаємо разом'),
            href: `${base}/polls`,
            icon: Vote,
            on: true,
        },
        {
            key: 'map',
            title: tr('Мапа'),
            hint: tr('Збір, майно, небезпека'),
            href: `${base}/map`,
            icon: Map,
            on: props.family.sections?.map !== false,
        },
        {
            key: 'history',
            title: tr('Історія'),
            hint: tr('Важливі моменти сім’ї'),
            href: `${base}/history`,
            icon: History,
            on: true,
        },
        {
            key: 'relations',
            title: tr('Союзи й війни'),
            hint: tr('З ким дружимо, з ким воюємо'),
            href: `${base}/relations`,
            icon: Handshake,
            on: true,
        },
        {
            key: 'discipline',
            title: tr('Дисципліна'),
            hint: tr('Попередження та їхній строк'),
            href: `${base}/discipline`,
            icon: Gavel,
            on: true,
        },
        {
            key: 'shifts',
            title: tr('Зміни'),
            hint: tr('Графік чергувань і заміни'),
            href: `${base}/shifts`,
            icon: CalendarClock,
            on: family.shifts_enabled !== false,
        },
        {
            key: 'assets',
            title: tr('Майно'),
            hint: tr('Авто, нерухомість і бізнеси'),
            href: `${base}/assets`,
            icon: KeyRound,
            on: family.assets_enabled === true,
        },
        {
            key: 'rating',
            title: tr('Рейтинг'),
            hint: tr('Хто найбільше вклався'),
            href: `${base}/rating`,
            icon: BarChart3,
            on:
                family.sections?.rating !== false &&
                props.leaders.every((r) => r.points <= 0),
        },
        {
            key: 'events',
            title: tr('Події'),
            hint: tr('Збори, рейди й зустрічі'),
            href: `${base}/events`,
            icon: CalendarDays,
            on: family.sections?.events !== false && props.events.length === 0,
        },
        {
            key: 'members',
            title: tr('Учасники'),
            hint: can['members.manage']
                ? tr('Запросіть нових людей')
                : tr('Склад сім’ї й ранги'),
            href: `${base}/members`,
            icon: Users,
            on: true,
        },
    ];

    return items
        .filter((i) => i.on)
        .map((i) => ({
            key: i.key,
            badge: i.title,
            node: (
                <Link
                    href={i.href}
                    className="group flex h-full flex-col justify-end gap-2 p-4 pt-10 text-[var(--gc-text)]"
                >
                    <i.icon
                        className="size-6 text-[var(--gc-accent)]"
                        aria-hidden
                    />
                    <span className="text-sm text-[var(--gc-text-2)]">
                        {i.hint}
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm font-medium group-hover:text-[var(--gc-accent)]">
                        {tr('Відкрити')}
                        <ChevronRight className="size-4" aria-hidden />
                    </span>
                </Link>
            ),
        }));
}
