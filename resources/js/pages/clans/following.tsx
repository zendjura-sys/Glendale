import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Bell, CalendarClock, Trophy } from 'lucide-react';
import { MatchRow } from '@/components/clans/league';
import type { LeagueMatch } from '@/components/clans/league';
import { MatchDiscussion } from '@/components/clans/match-discussion';
import { EmptyState } from '@/components/gc/widget';
import { tr } from '@/lib/i18n';
import type { ClanCard } from '@/types';
import { ClanLogo } from '@/components/clans/clan-logo';

type FollowMatch = LeagueMatch & { comments: number };

type Props = {
    clans: ClanCard[];
    upcoming: FollowMatch[];
    results: FollowMatch[];
};

/** Команди, за якими стежу: розклад матчів ліги, результати й обговорення. */
export default function ClansFollowing({ clans, upcoming, results }: Props) {
    const section = (
        title: string,
        icon: typeof Bell,
        list: FollowMatch[],
        empty: string,
    ) => {
        const Icon = icon;
        return (
            <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-white">
                    <Icon className="size-4 text-sky-400" />
                    {title}
                </h2>
                {list.length === 0 ? (
                    <p className="text-sm text-white/50">{empty}</p>
                ) : (
                    <div className="space-y-2">
                        {list.map((m) => (
                            <MatchRow
                                key={m.id}
                                match={m}
                                footer={
                                    <MatchDiscussion
                                        matchId={m.id}
                                        count={m.comments}
                                    />
                                }
                            />
                        ))}
                    </div>
                )}
            </section>
        );
    };

    return (
        <>
            <Head title={tr('Команди, за якими стежу')} />
            <div className="mx-auto max-w-3xl space-y-3.5">
                <Link
                    href="/clans"
                    className="inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white"
                >
                    <ArrowLeft className="size-4" />
                    {tr('Клани й гільдії')}
                </Link>
                <h1 className="flex items-center gap-2 font-display text-xl font-semibold text-white sm:text-2xl">
                    <Bell className="size-6 text-sky-400" />
                    {tr('Команди, за якими стежу')}
                </h1>
                {clans.length === 0 ? (
                    <EmptyState
                        icon={Bell}
                        title={tr('Ви ще ні за ким не стежите')}
                        text={tr(
                            'Відкрийте клан і натисніть «Стежити» — тут з’являться його матчі, результати й нагадування перед грою.',
                        )}
                        link={{
                            href: '/clans',
                            label: tr('Переглянути клани'),
                        }}
                    />
                ) : (
                    <>
                        <div className="flex flex-wrap gap-2">
                            {clans.map((c) => (
                                <Link
                                    key={c.id}
                                    href={`/clans/${c.slug}`}
                                    className="gc-solid-2 inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm text-white/80 hover:text-white"
                                >
                                    <ClanLogo clan={c} size="sm" />
                                    {c.display_name}
                                </Link>
                            ))}
                        </div>
                        {section(
                            tr('Розклад'),
                            CalendarClock,
                            upcoming,
                            tr('Найближчих матчів немає.'),
                        )}
                        {section(
                            tr('Результати за 30 днів'),
                            Trophy,
                            results,
                            tr('Зіграних матчів ще немає.'),
                        )}
                    </>
                )}
            </div>
        </>
    );
}
