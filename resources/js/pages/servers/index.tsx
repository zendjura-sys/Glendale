import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    Clock3,
    Crown,
    Monitor,
    Plus,
    SearchX,
    Search,
    Server,
    Smartphone,
    Trophy,
    UsersRound,
    XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { selectClass } from '@/components/gc/admin';
import { EmptyState } from '@/components/gc/widget';
import { ServerIcon } from '@/components/servers/server-icon';
import { ServerRow } from '@/components/servers/server-card';
import { VoteTops } from '@/components/servers/server-votes';
import type { VoteTopRow } from '@/components/servers/server-votes';
import {
    emptyServer,
    ServerFormFields,
} from '@/components/servers/server-form';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { GtaServerCard } from '@/types';
import { shortNumber } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

type Props = {
    servers: GtaServerCard[];
    /** Платний банер над каталогом. */
    banner?: GtaServerCard | null;
    votes: {
        voted_today: number | null;
        day: VoteTopRow[];
        month: VoteTopRow[];
    } | null;
    filters: {
        platform: 'pc' | 'mobile' | null;
        q: string;
        sort: string;
        lang: string;
        saved: boolean;
        tag: string | null;
    };
    favorites: GtaServerCard[];
    heading: string | null;
    languages: { code: string; native: string; count: number }[];
    stats: {
        servers: number;
        pc: number;
        mobile: number;
        online: number;
        families: number;
    };
    my_suggestions: {
        id: number;
        name: string;
        status: 'pending' | 'rejected';
        review_note: string | null;
    }[];
    options: {
        platforms: Record<string, string>;
        multiplayers: Record<string, string>;
        languages: Record<string, string>;
    };
};

/** Рядки серверів із тонкими розділювачами; на широкому ПК — дві колонки, як каталог спільнот. */
const ROWS =
    'grid grid-cols-1 gap-x-8 divide-y divide-white/[0.07] xl:grid-cols-2 xl:divide-y-0 xl:[&>*]:border-b xl:[&>*]:border-white/[0.07]';

const SORTS = (votes: boolean) =>
    [
        ['online', tr('За онлайном')],
        ...(votes ? [['votes', tr('За голосами')] as const] : []),
        ['families', tr('За сім’ями')],
        ['name', tr('За назвою')],
        ['new', tr('Нові')],
    ] as const;

export default function Servers({
    servers,
    banner,
    votes,
    filters,
    heading,
    languages,
    stats,
    my_suggestions,
    options,
    favorites,
}: Props) {
    const pageModules = usePage().props.modules ?? [];
    const familiesOn =
        pageModules.length === 0 || pageModules.includes('families');
    const [q, setQ] = useState(filters.q);
    const tagsOn = usePlugin('server_tags');
    const favoritesOn = usePlugin('server_favorites');
    const tournamentsOn = usePlugin('server_tournaments');
    const seekOn = usePlugin('server_seek');
    const [suggesting, setSuggesting] = useState(false);
    const myLanguage = LOCALE.split('-')[0];
    const form = useForm({
        ...emptyServer,
        language: myLanguage in options.languages ? myLanguage : 'uk',
    });

    const visit = (patch: Partial<Props['filters']>) => {
        const next = { ...filters, q, ...patch };
        router.get(
            '/servers',
            {
                platform: next.platform || undefined,
                q: next.q || undefined,
                sort: next.sort === 'online' ? undefined : next.sort,
                lang: next.lang,
                saved: next.saved || undefined,
                tag: next.tag || undefined,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    useEffect(() => {
        if (q === filters.q) return;
        const timer = setTimeout(() => visit({ q }), 300);

        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [q]);

    const submit = () =>
        form.post('/servers/suggest', {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                setSuggesting(false);
            },
        });

    const tabs = [
        { value: null, label: tr('Усі'), icon: Server, count: stats.servers },
        {
            value: 'pc' as const,
            label: tr('ПК'),
            icon: Monitor,
            count: stats.pc,
        },
        {
            value: 'mobile' as const,
            label: tr('Мобільні'),
            icon: Smartphone,
            count: stats.mobile,
        },
    ];

    return (
        <>
            <Head title={tr('Сервери GTA')} />
            <div className="space-y-3.5">
                <section className="gc-solid relative overflow-hidden rounded-2xl p-3.5 sm:p-7">
                    <div className="pointer-events-none absolute -top-24 -right-16 size-96 rounded-full bg-[#facc15]/15 blur-3xl" />
                    <div className="pointer-events-none absolute -bottom-36 -left-10 size-96 rounded-full bg-[#2563eb]/25 blur-3xl" />
                    <div className="relative flex flex-wrap items-start justify-between gap-3.5">
                        <div className="max-w-xl">
                            <span className="inline-flex items-center gap-2 rounded-chip border-[#facc15]/25 bg-[#facc15]/10 px-3 py-1 text-xs font-semibold text-[#fde68a]">
                                {tr('🇺🇦 Зроблено в Україні')}
                            </span>
                            <h1 className="mt-3 font-display text-3xl font-bold text-white sm:text-4xl">
                                {heading ?? tr('Усі')}{' '}
                                <span className="text-gradient">
                                    {tr('GTA RP сервери')}
                                </span>
                            </h1>
                            <p className="mt-2 text-sm leading-relaxed text-white/55">
                                {tr(
                                    'ПК і мобільні проєкти з живим онлайном. Іконки, онлайн і Discord оновлюються автоматично. Не знайшли свій сервер — додайте його.',
                                )}
                            </p>
                            <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
                                {tournamentsOn && (
                                    <Link
                                        href="/tournaments"
                                        className="gc-solid-2 inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-medium text-white transition hover:bg-white/10"
                                    >
                                        <Trophy className="size-4" />
                                        {tr('Турніри й челенджі')}
                                    </Link>
                                )}
                                {seekOn && (
                                    <Link
                                        href="/servers/seek"
                                        className="gc-solid-2 inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-medium text-white transition hover:bg-white/10"
                                    >
                                        <Search className="size-4" />
                                        {tr('Шукаємо сервер / бізнес')}
                                    </Link>
                                )}
                            </div>
                        </div>
                        <div className="grid w-full grid-cols-3 gap-2 sm:w-auto">
                            {[
                                [
                                    tr('Гравців онлайн'),
                                    shortNumber(stats.online),
                                    'text-emerald-300',
                                ],
                                [
                                    tr('Серверів'),
                                    shortNumber(stats.servers),
                                    'text-white',
                                ],
                                [
                                    tr('Сімей'),
                                    shortNumber(stats.families),
                                    'text-[#c4b5fd]',
                                ],
                            ].map(([label, value, tone]) => (
                                <div
                                    key={label}
                                    className="gc-solid-2 rounded-2xl px-4 py-3"
                                >
                                    <div
                                        className={cn(
                                            'font-display text-xl font-bold sm:text-2xl',
                                            tone,
                                        )}
                                    >
                                        {value}
                                    </div>
                                    <div className="text-xs text-white/45">
                                        {label}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="relative mt-6 flex flex-col gap-3 lg:flex-row lg:items-center">
                        <div className="gc-solid-2 -mx-1 scrollbar-none flex min-w-0 snap-x snap-mandatory gap-1 overflow-x-auto overscroll-x-contain rounded-xl p-1 lg:shrink-0">
                            {tabs.map((tab) => (
                                <button
                                    key={tab.label}
                                    type="button"
                                    onClick={(event) => {
                                        event.currentTarget.scrollIntoView({
                                            behavior: 'smooth',
                                            block: 'nearest',
                                            inline: 'center',
                                        });
                                        visit({ platform: tab.value });
                                    }}
                                    className={cn(
                                        'inline-flex h-9 shrink-0 snap-start items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition',
                                        filters.platform === tab.value
                                            ? 'bg-white/10 text-white'
                                            : 'text-white/50 hover:text-white',
                                    )}
                                >
                                    <tab.icon className="size-4" />
                                    {tab.label}
                                    <span className="rounded-full bg-white/10 px-1.5 text-[11px] leading-5 text-white/70">
                                        {tab.count}
                                    </span>
                                </button>
                            ))}
                        </div>
                        {q && (
                            <button
                                type="button"
                                onClick={() => setQ('')}
                                className="gc-chip self-start"
                                title={tr('Скинути пошук')}
                            >
                                «{q}»{' '}
                                <span aria-hidden className="text-white/45">
                                    ×
                                </span>
                            </button>
                        )}
                        {languages.length > 1 && (
                            <select
                                value={filters.lang}
                                onChange={(e) =>
                                    visit({ lang: e.target.value })
                                }
                                className={cn(selectClass, 'h-11')}
                                aria-label={tr('Мова серверів')}
                            >
                                <option value="all">{tr('Усі мови')}</option>
                                {languages.map((l) => (
                                    <option key={l.code} value={l.code}>
                                        {l.native} · {l.count}
                                    </option>
                                ))}
                            </select>
                        )}
                        {tagsOn && (
                            <select
                                value={filters.tag ?? ''}
                                onChange={(e) =>
                                    visit({ tag: e.target.value || null })
                                }
                                className={cn(selectClass, 'h-11')}
                                aria-label={tr('Тег сервера')}
                            >
                                <option value="">{tr('Усі теги')}</option>
                                <option value="rp">{tr('RP')}</option>
                                <option value="pvp">{tr('PvP')}</option>
                                <option value="mixed">{tr('RP і PvP')}</option>
                            </select>
                        )}
                        <select
                            value={filters.sort}
                            onChange={(e) => visit({ sort: e.target.value })}
                            className={cn(selectClass, 'h-11')}
                            aria-label={tr('Сортування')}
                        >
                            {SORTS(votes !== null).map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                        {favoritesOn && (
                            <button
                                type="button"
                                onClick={() => visit({ saved: !filters.saved })}
                                className={cn(
                                    'inline-flex h-11 shrink-0 items-center rounded-xl px-4 text-sm font-semibold',
                                    filters.saved
                                        ? 'bg-white text-black'
                                        : 'bg-white/10 text-white',
                                )}
                            >
                                {tr('Обрані')}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setSuggesting(true)}
                            className="btn-glow inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold"
                        >
                            <Plus className="size-4" /> {tr('Додати сервер')}
                        </button>
                    </div>
                </section>

                {my_suggestions.length > 0 && (
                    <div className="gc-solid flex flex-wrap items-center gap-2 rounded-2xl px-4 py-3 text-xs">
                        <span className="text-white/50">
                            {tr('Ваші пропозиції:')}
                        </span>
                        {my_suggestions.map((s) => (
                            <span
                                key={s.id}
                                title={s.review_note ?? undefined}
                                className={cn(
                                    'inline-flex items-center gap-1.5 rounded-chip px-2.5 py-1 font-medium',
                                    s.status === 'pending'
                                        ? 'bg-amber-300/10 text-amber-200'
                                        : 'bg-red-400/10 text-red-400',
                                )}
                            >
                                {s.status === 'pending' ? (
                                    <Clock3 className="size-3" />
                                ) : (
                                    <XCircle className="size-3" />
                                )}
                                {s.name} ·{' '}
                                {s.status === 'pending'
                                    ? tr('на модерації')
                                    : tr('відхилено{v}', {
                                          v: s.review_note
                                              ? `: ${s.review_note}`
                                              : '',
                                      })}
                            </span>
                        ))}
                    </div>
                )}

                {banner && (
                    <Link
                        href={`/servers/${banner.slug}`}
                        className="gc-solid flex items-center gap-4 rounded-2xl border-indigo-400/40 p-4 transition hover:border-indigo-300/60 sm:p-5"
                    >
                        <ServerIcon
                            name={banner.name}
                            icon={banner.icon}
                            className="size-14 shrink-0"
                        />
                        <span className="min-w-0 flex-1">
                            <span className="block truncate font-display text-lg font-bold text-white">
                                {banner.name}
                            </span>
                            {banner.tagline && (
                                <span className="line-clamp-2 text-sm text-white/60">
                                    {banner.tagline}
                                </span>
                            )}
                        </span>
                        <span className="gc-solid-2 shrink-0 rounded-chip px-2 py-0.5 text-[10px] font-semibold text-white/55">
                            {tr('Реклама')}
                        </span>
                    </Link>
                )}

                {votes && (
                    <VoteTops
                        day={votes.day}
                        month={votes.month}
                        votedToday={votes.voted_today}
                    />
                )}

                {favoritesOn && favorites.length > 0 && !filters.saved && (
                    <section className="space-y-3">
                        <h2 className="font-display text-xl font-bold text-white">
                            {tr('Обрані')}
                        </h2>
                        <div className={ROWS}>
                            {favorites.map((server) => (
                                <ServerRow key={server.id} server={server} />
                            ))}
                        </div>
                    </section>
                )}

                {servers.length === 0 ? (
                    <EmptyState
                        icon={SearchX}
                        title={tr('Серверів не знайдено')}
                        text={tr(
                            'Спробуйте інший запит або запропонуйте сервер, якого бракує.',
                        )}
                        action={
                            <button
                                type="button"
                                onClick={() => setSuggesting(true)}
                                className="btn-glow rounded-xl px-5 py-2.5 text-sm font-semibold"
                            >
                                {tr('Додати сервер')}
                            </button>
                        }
                    />
                ) : (
                    <div className={ROWS}>
                        {servers.map((server) => (
                            <ServerRow key={server.id} server={server} />
                        ))}
                    </div>
                )}

                {familiesOn && (
                    <div className="gc-solid flex flex-col gap-4 rounded-2xl p-3.5 sm:flex-row sm:items-center">
                        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-sky-500">
                            <Crown className="size-6 text-white" />
                        </span>
                        <div className="min-w-0 sm:flex-1">
                            <div className="font-display text-lg font-semibold text-white">
                                {tr('Керуєте сім’єю на сервері?')}
                            </div>
                            <p className="text-sm text-white/50">
                                {tr(
                                    'Звіти, банк і виплати, склад, дисципліна й рейтинг — усе в одній панелі.',
                                )}
                            </p>
                        </div>
                        <a
                            href="/families/create"
                            className="gc-solid inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white hover:bg-white/10 sm:w-auto"
                        >
                            <UsersRound className="size-4" />{' '}
                            {tr('Створити сім’ю')}
                        </a>
                    </div>
                )}
            </div>

            <Dialog open={suggesting} onOpenChange={setSuggesting}>
                <DialogContent className="glass-strong max-h-[92dvh] gap-0 overflow-y-auto rounded-dialog p-6 text-white sm:max-w-2xl">
                    <DialogTitle className="font-display text-xl">
                        {tr('Додати відсутній сервер')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/50">
                        {tr(
                            'Після перевірки модератором сервер з’явиться в каталозі. Іконку підтягнемо з Discord або сайту автоматично.',
                        )}
                    </DialogDescription>
                    <div className="mt-3.5">
                        <ServerFormFields
                            data={form.data}
                            setData={form.setData}
                            errors={form.errors}
                            multiplayers={options.multiplayers}
                            languages={options.languages}
                            compact
                        />
                    </div>
                    <div className="mt-6 flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setSuggesting(false)}
                            className="h-11 rounded-xl px-4 text-sm font-medium text-white/60 hover:text-white"
                        >
                            {tr('Скасувати')}
                        </button>
                        <button
                            type="button"
                            disabled={form.processing || !form.data.name}
                            onClick={submit}
                            className="btn-glow h-11 rounded-xl px-6 text-sm font-semibold disabled:opacity-50"
                        >
                            {form.processing
                                ? tr('Надсилаємо…')
                                : tr('Надіслати на модерацію')}
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
