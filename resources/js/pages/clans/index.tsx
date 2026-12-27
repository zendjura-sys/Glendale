import {
    CatalogHeader,
    catalogLink,
    catalogPrimary,
} from '@/components/gc/catalog-header';
import { plural } from '@/lib/format';
import { SubscriptionMark } from '@/components/gc/subscription-mark';
import { ClanLogo } from '@/components/clans/clan-logo';
import { SpaceNavigation } from '@/components/gc/space-navigation';
import { Head, Link, router } from '@inertiajs/react';
import { Bell, Plus, Swords, Trophy, X, Medal } from 'lucide-react';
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
                    <span className="truncate">{clan.name}</span>
                    {clan.plus && <SubscriptionMark kind={clan.type} />}
                </span>
                <span className="block truncate text-xs text-white/50">
                    {[clan.type_label, clan.game?.name]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
                <span className="mt-0.5 flex items-center gap-2 text-xs text-white/45">
                    <span>
                        {clan.members_count}{' '}
                        {plural(clan.members_count, [
                            'учасник',
                            'учасники',
                            'учасників',
                        ])}
                    </span>
                    {clan.pending ? (
                        <span className="text-amber-300">
                            {tr('Заявка на розгляді')}
                        </span>
                    ) : (
                        clan.is_recruiting && (
                            <span className="text-emerald-300">
                                {tr('Набір відкрито')}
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
}: Props) {
    const mine = memberships.filter(
        (c) => !filters.type || c.type === filters.type,
    );
    const [q, setQ] = useState(filters.q);
    // Свої вже показано вище — у загальному списку їх не повторюємо (під час пошуку показуємо все).
    const rest = q
        ? clans.data
        : clans.data.filter((c) => !mine.some((m) => m.id === c.id));
    const title =
        filters.type === 'guild'
            ? tr('Гільдії')
            : filters.type === 'clan'
              ? tr('Клани')
              : tr('Клани й гільдії');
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
            <Head title={title} />
            <SpaceNavigation
                current={filters.type === 'guild' ? 'guild' : 'clans'}
            />
            <div className="mb-5">
                <CatalogHeader
                    title={title}
                    text={
                        filters.type === 'guild'
                            ? tr(
                                  'Гільдії для MMO: рейди, склад і внески в одному місці.',
                              )
                            : tr(
                                  'Команди під вашу гру: заходи, скріми, ліга й склад в одному місці.',
                              )
                    }
                    actions={
                        <>
                            {following && (
                                <Link
                                    href="/clans/following"
                                    className={catalogLink}
                                >
                                    <Bell className="size-4" /> {tr('Стежу')}
                                </Link>
                            )}
                            {league && (
                                <Link
                                    href="/clans/league"
                                    className={catalogLink}
                                >
                                    <Medal className="size-4" />{' '}
                                    {tr('Ліга кланів')}
                                </Link>
                            )}
                            {hall && (
                                <Link
                                    href="/hall-of-fame"
                                    className={catalogLink}
                                >
                                    <Trophy className="size-4" />{' '}
                                    {tr('Зал слави')}
                                </Link>
                            )}
                            <Link
                                href="/clans/create"
                                className={catalogPrimary}
                            >
                                <Plus className="size-4" />{' '}
                                {filters.type === 'guild'
                                    ? tr('Створити гільдію')
                                    : tr('Створити клан')}
                            </Link>
                        </>
                    }
                />
            </div>

            {mine.length > 0 && (
                <section className="mb-3.5">
                    <h2 className="mb-2.5 px-1 text-base font-semibold text-white">
                        {tr('Мої')}
                    </h2>
                    <div className="gc-compact-grid-2 max-[479px]:!grid-cols-1 lg:!grid-cols-3">
                        {mine.map((c) => (
                            <ClanRow key={c.id} clan={c} />
                        ))}
                    </div>
                </section>
            )}

            <div className="mb-3 flex flex-wrap items-center gap-2">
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
                <div className="gc-segment">
                    {([null, 'clan', 'guild'] as const).map((t) => (
                        <button
                            key={t ?? 'all'}
                            type="button"
                            onClick={() => visit({ type: t })}
                            className={cn(
                                'gc-segment__item',
                                filters.type === t && 'is-active',
                            )}
                        >
                            {t === 'clan'
                                ? tr('Клани')
                                : t === 'guild'
                                  ? tr('Гільдії')
                                  : tr('Усі')}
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

            {rest.length === 0 && mine.length > 0 && !q ? (
                <p className="px-1 text-sm text-white/55">
                    {tr('Інших поки немає. Запросіть друзів створити свій.')}
                </p>
            ) : clans.data.length === 0 ? (
                <EmptyState
                    icon={Swords}
                    title={tr('Кланів не знайдено')}
                    text={tr('Створіть свій — оберіть гру й потрібні розділи.')}
                />
            ) : (
                <div className="gc-compact-grid-2 max-[479px]:!grid-cols-1 lg:!grid-cols-3">
                    {rest.map((c) => (
                        <ClanRow key={c.id} clan={c} />
                    ))}
                </div>
            )}
            <Pagination data={clans} />
        </>
    );
}
