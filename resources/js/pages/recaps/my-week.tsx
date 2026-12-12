import { Head, Link } from '@inertiajs/react';
import {
    CalendarHeart,
    Clapperboard,
    Film,
    Gamepad2,
    Music,
    PenLine,
    Sparkles,
    UserPlus,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { PlayBalanceCard } from '@/components/recaps/play-balance';
import type { Balance } from '@/components/recaps/play-balance';
import { tr } from '@/lib/i18n';

type Week = {
    from: string;
    to: string;
    games: { name: string; days: number }[];
    play_days: number;
    friends: number;
    moments: number;
    posts: number;
    xp: number;
    xp_gained: number | null;
    level: number;
    month?: Month | null;
    balance?: Balance | null;
};

type Genre = { name: string; count: number };
type Month = {
    month: string;
    cinema: { watched: number; hours: number; genres: Genre[] } | null;
    music: {
        plays: number;
        hours: number;
        genres: Genre[];
        top_artist: string | null;
    } | null;
};

/** Підсумок місяця в кіно й музиці: скільки, ≈ годин, улюблені жанри. */
function MonthCard({ month }: { month: Month }) {
    const title = new Date(`${month.month}-01`).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
    });
    const genres = (list: Genre[]) =>
        list.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
                {list.map((g) => (
                    <span
                        key={g.name}
                        className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-xs text-white/75"
                    >
                        {g.name}
                    </span>
                ))}
            </div>
        );

    return (
        <section className="gc-solid rounded-2xl p-5">
            <h2 className="mb-3 font-semibold text-white">
                {tr('Підсумок місяця · {month}', { month: title })}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
                {month.cinema && (
                    <div className="rounded-xl bg-white/[0.04] p-4">
                        <p className="flex items-center gap-2 text-sm text-white/60">
                            <Film className="size-4 text-primary" />
                            {tr('Кіно')}
                        </p>
                        <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                            {tr('{n} переглянуто', { n: month.cinema.watched })}
                        </p>
                        <p className="text-sm text-white/55">
                            {tr('≈ {h} год', { h: month.cinema.hours })}
                        </p>
                        {genres(month.cinema.genres)}
                    </div>
                )}
                {month.music && (
                    <div className="rounded-xl bg-white/[0.04] p-4">
                        <p className="flex items-center gap-2 text-sm text-white/60">
                            <Music className="size-4 text-primary" />
                            {tr('Музика')}
                        </p>
                        <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                            {tr('{n} прослуховувань', {
                                n: month.music.plays,
                            })}
                        </p>
                        <p className="text-sm text-white/55">
                            {tr('≈ {h} год', { h: month.music.hours })}
                            {month.music.top_artist &&
                                ` · ${tr('найчастіше — {artist}', { artist: month.music.top_artist })}`}
                        </p>
                        {genres(month.music.genres)}
                    </div>
                )}
            </div>
        </section>
    );
}

function Tile({
    icon,
    value,
    label,
}: {
    icon: ReactNode;
    value: ReactNode;
    label: string;
}) {
    return (
        <div className="gc-solid flex flex-col gap-1 rounded-2xl p-4">
            <span className="text-sky-300 [&_svg]:size-5">{icon}</span>
            <span className="font-display text-3xl font-bold text-white tabular-nums">
                {value}
            </span>
            <span className="text-sm text-white/55">{tr(label)}</span>
        </div>
    );
}

/** «Мій тиждень»: коротка історія останніх 7 днів — ігри, друзі, моменти, записи, XP. */
export default function MyWeekPage({ week }: { week: Week }) {
    const range = `${new Date(week.from).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })} — ${new Date(week.to).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`;

    return (
        <>
            <Head title={tr('Мій тиждень')} />
            <div className="mx-auto max-w-3xl space-y-3.5">
                <section className="gc-solid rounded-2xl p-5">
                    <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-white">
                        <CalendarHeart className="size-6 text-pink-300" />{' '}
                        {tr('Мій тиждень')}
                    </h1>
                    <p className="mt-1 text-sm text-white/55">{range}</p>
                </section>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Tile
                        icon={<Gamepad2 />}
                        value={week.play_days}
                        label="Днів у грі"
                    />
                    <Tile
                        icon={<UserPlus />}
                        value={week.friends}
                        label="Нових друзів"
                    />
                    <Tile
                        icon={<Clapperboard />}
                        value={week.moments}
                        label="Моментів"
                    />
                    <Tile
                        icon={<PenLine />}
                        value={week.posts}
                        label="Записів"
                    />
                </div>
                <section className="gc-solid rounded-2xl p-5">
                    <h2 className="mb-3 flex items-center gap-2 font-semibold text-white">
                        <Sparkles className="size-4 text-amber-300" />{' '}
                        {tr('Рівень {level}', { level: week.level })}
                    </h2>
                    <p className="text-sm text-white/70">
                        {week.xp_gained === null
                            ? tr(
                                  'Усього {xp} XP. Зріст за тиждень покажемо з наступної неділі.',
                                  { xp: week.xp },
                              )
                            : tr('+{gained} XP за тиждень · усього {xp} XP', {
                                  gained: week.xp_gained,
                                  xp: week.xp,
                              })}
                    </p>
                </section>
                <section className="gc-solid rounded-2xl p-5">
                    <h2 className="mb-3 font-semibold text-white">
                        {tr('Ігри тижня')}
                    </h2>
                    {week.games.length === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr(
                                'Цього тижня ігор не було. Увімкніть статус гри в ПК-програмі чи Steam — і вони з’являться тут.',
                            )}
                        </p>
                    ) : (
                        <ol className="space-y-2">
                            {week.games.map((g, i) => (
                                <li
                                    key={g.name}
                                    className="flex items-center gap-3 text-sm"
                                >
                                    <span className="w-5 text-right font-semibold text-white/40 tabular-nums">
                                        {i + 1}
                                    </span>
                                    <span className="flex-1 truncate text-white">
                                        {g.name}
                                    </span>
                                    <span className="text-white/50">
                                        {tr('{n} дн.', { n: g.days })}
                                    </span>
                                </li>
                            ))}
                        </ol>
                    )}
                </section>
                {week.balance && <PlayBalanceCard initial={week.balance} />}
                {week.month && <MonthCard month={week.month} />}
                <Link href="/notifications" className="gc-ghost-btn">
                    {tr('До сповіщень')}
                </Link>
            </div>
        </>
    );
}
