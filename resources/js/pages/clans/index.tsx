import { SubscriptionMark } from '@/components/gc/subscription-mark';
import { ClanLogo } from '@/components/clans/clan-logo';
import { SpaceNavigation } from '@/components/gc/space-navigation';
import { Head, Link, router } from '@inertiajs/react';
import { Bell, Plus, Swords, Trophy, Users, X, Medal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Pagination } from '@/components/gc/admin';
import { EmptyState } from '@/components/gc/widget';
import { cn } from '@/lib/utils';
import type { ClanCard, GameCard, Paginated } from '@/types';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

type Props = {
    mine: ClanCard[];
    clans: Paginated<ClanCard>;
    filters: {
        q: string;
        type: 'clan' | 'guild' | null;
        game: GameCard | null;
    };
    types: Record<'clan' | 'guild', string>;
};

export function ClanRow({ clan }: { clan: ClanCard }) {
    return (
        <Link
            href={`/clans/${clan.slug}`}
            className="gc-solid flex items-center gap-3 rounded-2xl p-3 transition hover:border-white/15"
        >
            <ClanLogo clan={clan} />
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <span className="truncate">{clan.display_name}</span>
                    {clan.plus && <SubscriptionMark kind={clan.type} />}
                </span>
                <span className="block truncate text-xs text-white/50">
                    {clan.game?.name ?? '—'}
                </span>
                <span className="mt-0.5 flex items-center gap-2 text-xs text-white/45">
                    <span className="inline-flex items-center gap-1">
                        <Users className="size-3.5" /> {clan.members_count}
                    </span>
                    {clan.pending ? (
                        <span className="text-amber-300">
                            {tr('заявка на розгляді')}
                        </span>
                    ) : (
                        clan.is_recruiting && (
                            <span className="text-emerald-300">
                                {tr('набір відкрито')}
                            </span>
                        )
                    )}
                </span>
            </span>
        </Link>
    );
}

/** Клани й гільдії: мої, пошук за назвою, типом і грою. */
export default function ClansIndex({
    mine: memberships,
    clans,
    filters,
    types,
}: Props) {
    const mine = memberships.filter(
        (c) => !filters.type || c.type === filters.type,
    );
    const [q, setQ] = useState(filters.q);
    const league = usePlugin('clan_league');
    const hall = usePlugin('hall_of_fame');
    const following = usePlugin('clan_follow');

    const visit = (patch: Record<string, string | null>) =>
        router.get(
            '/clans',
            Object.fromEntries(
                Object.entries({
                    q,
                    type: filters.type,
                    game: filters.game?.slug ?? null,
                    ...patch,
                }).filter(([, v]) => v !== null && v !== ''),
            ),
            { preserveState: true, preserveScroll: true, replace: true },
        );

    useEffect(() => {
        if (q === filters.q) return;
        const timer = setTimeout(() => visit({ q }), 300);

        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [q]);

    return (
        <>
            <Head
                title={
                    filters.type ? types[filters.type] : tr('Клани й гільдії')
                }
            />
            <SpaceNavigation
                current={filters.type === 'guild' ? 'guild' : 'clans'}
            />
            <div className="mb-4 flex flex-wrap items-center gap-2 sm:gap-3">
                <h1 className="flex min-w-0 flex-1 items-center gap-2 font-display text-xl font-semibold text-white sm:text-2xl">
                    <Swords className="size-6 text-sky-400" />{' '}
                    {filters.type ? types[filters.type] : tr('Клани й гільдії')}
                </h1>
                {/* На телефоні «Створити» — поруч із назвою, решта — рядком нижче. */}
                <div className="order-1 flex w-full flex-wrap gap-2 empty:hidden sm:order-none sm:w-auto sm:gap-3">
                    {following && (
                        <Link
                            href="/clans/following"
                            className="gc-solid inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm text-white/75 hover:text-white"
                        >
                            <Bell className="size-4 text-sky-300" />{' '}
                            {tr('Стежу')}
                        </Link>
                    )}
                    {league && (
                        <Link
                            href="/clans/league"
                            className="gc-solid inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm text-white/75 hover:text-white"
                        >
                            <Trophy className="size-4 text-amber-300" />{' '}
                            {tr('Ліга кланів')}
                        </Link>
                    )}
                    {hall && (
                        <Link
                            href="/hall-of-fame"
                            className="gc-solid inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm text-white/75 hover:text-white"
                        >
                            <Medal className="size-4 text-amber-300" />{' '}
                            {tr('Зал слави')}
                        </Link>
                    )}
                </div>
                <Link
                    href="/clans/create"
                    className="btn-glow inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
                >
                    <Plus className="size-4" /> {tr('Створити')}
                </Link>
            </div>

            {mine.length > 0 && (
                <section className="mb-3.5">
                    <h2 className="mb-2 text-sm font-semibold text-white/70">
                        {tr('Мої')}
                    </h2>
                    <div className="gc-compact-grid-2 max-[479px]:!grid-cols-1 lg:!grid-cols-3">
                        {mine.map((c) => (
                            <ClanRow key={c.id} clan={c} />
                        ))}
                    </div>
                </section>
            )}

            <div className="gc-solid mb-4 flex flex-wrap items-center gap-2 rounded-2xl p-2.5">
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
                <div className="gc-solid-2 flex rounded-xl p-1 text-sm">
                    {([null, 'clan', 'guild'] as const).map((t) => (
                        <button
                            key={t ?? 'all'}
                            type="button"
                            onClick={() => visit({ type: t })}
                            className={cn(
                                'rounded-lg px-3 py-1.5 transition',
                                filters.type === t
                                    ? 'bg-sky-500 text-white'
                                    : 'text-white/55 hover:text-white',
                            )}
                        >
                            {t ? types[t] : tr('Усі')}
                        </button>
                    ))}
                </div>
                {filters.game && (
                    <button
                        type="button"
                        onClick={() => visit({ game: null })}
                        className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/80"
                    >
                        {filters.game.name} <X className="size-4" />
                    </button>
                )}
            </div>

            {clans.data.length === 0 ? (
                <EmptyState
                    icon={Swords}
                    title={tr('Кланів не знайдено')}
                    text={tr('Створіть свій — оберіть гру й потрібні розділи.')}
                />
            ) : (
                <div className="gc-compact-grid-2 max-[479px]:!grid-cols-1 lg:!grid-cols-3">
                    {clans.data.map((c) => (
                        <ClanRow key={c.id} clan={c} />
                    ))}
                </div>
            )}
            <Pagination data={clans} />
        </>
    );
}
