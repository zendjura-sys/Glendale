import { Head, Link, usePage } from '@inertiajs/react';
import { Crown, Medal, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import { ClanLogo } from '@/components/clans/clan-logo';
import { FamilyLogo } from '@/components/families/family-logo';
import { SpaceNavigation } from '@/components/gc/space-navigation';
import { EmptyState } from '@/components/gc/widget';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ClanCard, FamilyCard } from '@/types';

type FamilyRow = {
    place: number;
    id: number;
    score: number;
    name: string;
    tag: string;
    family: FamilyCard | null;
};
type Props = {
    families: {
        current: (FamilyCard & { score: number; place: number })[];
        months: { period: string; rows: FamilyRow[] }[];
    } | null;
    league:
        | {
              id: number;
              title: string;
              game: string | null;
              finished_at: string | null;
              top: {
                  place: number;
                  rating: number;
                  wins: number;
                  draws: number;
                  losses: number;
                  clan: ClanCard;
              }[];
          }[]
        | null;
    mine: {
        family: { name: string; tag: string; slug: string };
        number: number;
        ended_at: string;
        top: { place: number; name: string; points: number }[];
        image: string;
    }[];
};

const month = (period: string) => {
    const text = new Date(`${period}-15T12:00:00Z`).toLocaleDateString(LOCALE, {
        month: 'long',
        year: 'numeric',
    });
    return text.charAt(0).toUpperCase() + text.slice(1);
};
const date = (iso: string) =>
    new Date(iso).toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });

const METAL = ['text-amber-400', 'text-slate-400', 'text-orange-400'];

function Place({ n }: { n: number }) {
    return (
        <span
            className={cn(
                'w-7 shrink-0 text-center font-display text-lg font-semibold tabular-nums',
                METAL[n - 1] ?? 'text-[var(--gc-text-2)]',
            )}
        >
            {n}
        </span>
    );
}

function Row({
    place,
    href,
    logo,
    title,
    note,
    value,
}: {
    place: number;
    href: string | null;
    logo?: ReactNode;
    title: string;
    note?: string;
    value: string;
}) {
    const body = (
        <>
            <Place n={place} />
            {logo}
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-[var(--gc-text)]">
                    {title}
                </span>
                {note && (
                    <span className="block truncate text-xs text-[var(--gc-text-2)]">
                        {note}
                    </span>
                )}
            </span>
            <span className="text-sm font-semibold text-[var(--gc-text)] tabular-nums">
                {value}
            </span>
        </>
    );
    const cls = 'flex items-center gap-3 rounded-xl px-2 py-1.5';

    return (
        <li>
            {href ? (
                <Link
                    href={href}
                    className={cn(cls, 'transition hover:bg-[var(--gc-l2)]')}
                >
                    {body}
                </Link>
            ) : (
                <span className={cls}>{body}</span>
            )}
        </li>
    );
}

function Block({
    title,
    note,
    children,
}: {
    title: string;
    note?: string;
    children: ReactNode;
}) {
    return (
        <section className="gc-solid rounded-2xl p-3.5">
            <div className="mb-2 flex items-baseline justify-between gap-3 px-2">
                <h3 className="min-w-0 truncate font-display text-base font-semibold text-[var(--gc-text)]">
                    {title}
                </h3>
                {note && (
                    <span className="shrink-0 text-xs text-[var(--gc-text-2)]">
                        {note}
                    </span>
                )}
            </div>
            <ol>{children}</ol>
        </section>
    );
}

/** Зал слави: хто лідирує зараз, найкращі сім’ї минулих місяців, чемпіони ліги й сезони своїх сімей. */
export default function HallOfFame({ families, league, mine }: Props) {
    const { modules } = usePage().props;
    const empty =
        !families?.current.length &&
        !families?.months.length &&
        !league?.length &&
        mine.length === 0;

    return (
        <>
            <Head title={tr('Зал слави')} />
            <SpaceNavigation
                current={modules.includes('families') ? 'families' : 'clans'}
            />
            <div className="gc-lobby-wide space-y-8 pb-6">
                <header className="max-w-2xl px-1 pt-3">
                    <h1 className="gc-page-title">{tr('Зал слави')}</h1>
                    <p className="mt-3 text-[15px] leading-relaxed text-[var(--gc-text-2)]">
                        {tr(
                            'Тут лишаються імена переможців: рейтинг щомісяця починається з нуля, а перші місця — ні.',
                        )}
                    </p>
                </header>

                {empty && (
                    <EmptyState
                        icon={Trophy}
                        title={tr('Перші імена ще попереду')}
                        text={tr(
                            'Найкращі сім’ї з’являться тут наприкінці місяця, а чемпіони ліги — після завершення сезону.',
                        )}
                        link={{
                            href: '/families',
                            label: tr('Переглянути сім’ї'),
                        }}
                    />
                )}

                {families && families.current.length > 0 && (
                    <section className="space-y-3">
                        <h2 className="gc-lobby-label">
                            <Crown className="size-4 text-amber-400" />
                            {tr('Лідирують цього місяця')}
                        </h2>
                        <div className="grid gap-3 sm:grid-cols-3">
                            {families.current.map((f) => (
                                <Link
                                    key={f.id}
                                    href={`/f/${f.slug}`}
                                    className="gc-solid flex items-center gap-3 rounded-2xl p-3.5"
                                >
                                    <Place n={f.place} />
                                    <FamilyLogo family={f} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate font-semibold text-[var(--gc-text)]">
                                            {f.name}
                                        </span>
                                        <span className="block truncate text-xs text-[var(--gc-text-2)]">
                                            {tr('{n} балів', {
                                                n: f.score.toLocaleString(
                                                    LOCALE,
                                                ),
                                            })}
                                        </span>
                                    </span>
                                </Link>
                            ))}
                        </div>
                    </section>
                )}

                {families && families.months.length > 0 && (
                    <section className="space-y-3">
                        <h2 className="gc-lobby-label">
                            <Trophy className="size-4 text-amber-400" />
                            {tr('Сім’ї місяця')}
                        </h2>
                        <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {families.months.map((m) => (
                                <Block key={m.period} title={month(m.period)}>
                                    {m.rows.map((r) => (
                                        <Row
                                            key={r.id}
                                            place={r.place}
                                            href={
                                                r.family
                                                    ? `/f/${r.family.slug}`
                                                    : null
                                            }
                                            logo={
                                                r.place <= 3 && (
                                                    <FamilyLogo
                                                        size="sm"
                                                        family={
                                                            r.family ?? {
                                                                id: r.id,
                                                                tag: r.tag,
                                                                logo_url: null,
                                                            }
                                                        }
                                                    />
                                                )
                                            }
                                            title={r.family?.name ?? r.name}
                                            value={r.score.toLocaleString(
                                                LOCALE,
                                            )}
                                        />
                                    ))}
                                </Block>
                            ))}
                        </div>
                    </section>
                )}

                {league && league.length > 0 && (
                    <section className="space-y-3">
                        <h2 className="gc-lobby-label">
                            <Medal className="size-4 text-amber-400" />
                            {tr('Чемпіони ліги кланів')}
                        </h2>
                        <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {league.map((s) => (
                                <Block
                                    key={s.id}
                                    title={s.title}
                                    note={
                                        s.game ??
                                        (s.finished_at
                                            ? date(s.finished_at)
                                            : undefined)
                                    }
                                >
                                    {s.top.map((e) => (
                                        <Row
                                            key={e.clan.id}
                                            place={e.place}
                                            href={`/clans/${e.clan.slug}`}
                                            logo={
                                                <ClanLogo
                                                    clan={e.clan}
                                                    size="sm"
                                                />
                                            }
                                            title={e.clan.name}
                                            note={tr('В {w} · Н {d} · П {l}', {
                                                w: e.wins,
                                                d: e.draws,
                                                l: e.losses,
                                            })}
                                            value={String(e.rating)}
                                        />
                                    ))}
                                </Block>
                            ))}
                        </div>
                    </section>
                )}

                {mine.length > 0 && (
                    <section className="space-y-3">
                        <h2 className="gc-lobby-label">
                            {tr('Сезони моїх сімей')}
                        </h2>
                        <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {mine.map((s) => (
                                <Block
                                    key={`${s.family.slug}-${s.number}`}
                                    title={tr('{family}: сезон {n}', {
                                        family: s.family.name,
                                        n: s.number,
                                    })}
                                    note={date(s.ended_at)}
                                >
                                    {s.top.map((r) => (
                                        <Row
                                            key={r.place}
                                            place={r.place}
                                            href={null}
                                            title={r.name}
                                            value={r.points.toLocaleString(
                                                LOCALE,
                                            )}
                                        />
                                    ))}
                                    <li className="px-2 pt-2">
                                        <a
                                            href={s.image}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-xs font-semibold text-[var(--gc-accent)]"
                                        >
                                            {tr('Картинка підсумків')}
                                        </a>
                                    </li>
                                </Block>
                            ))}
                        </div>
                    </section>
                )}
            </div>
        </>
    );
}
