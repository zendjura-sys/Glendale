import { thumb } from '@/lib/thumb';
import { Head, Link } from '@inertiajs/react';
import { Clapperboard, Gamepad2, Hourglass, Users } from 'lucide-react';
import { CinemaNav } from '@/components/cinema/cinema-nav';
import { LOCALE, tr } from '@/lib/i18n';

type Item = {
    kind: 'movie' | 'game';
    id: number;
    title: string;
    label: string | null;
    cover: string | null;
    href: string;
    type: string;
    release_on: string | null;
    days: number | null;
    friends: number;
    total: number;
};

function countdown(item: Item): string {
    if (item.days === null) return tr('Дата ще невідома');
    if (item.days === 0) return tr('Виходить сьогодні');
    if (item.days === 1) return tr('Завтра');

    return tr('Через {n} дн.', { n: item.days });
}

/** «Чекаю»: фільми, сезони й ігри, яких чекає людина, — найближчі виходи першими. */
export default function Waiting({ items }: { items: Item[] }) {
    return (
        <>
            <Head title={tr('Чекаю')} />
            <div className="mx-auto max-w-3xl space-y-3.5">
                <CinemaNav active="waiting" />
                <section className="gc-solid space-y-2 rounded-2xl p-3.5">
                    <h1 className="flex items-center gap-2 font-display text-xl font-bold text-white sm:text-2xl">
                        <Hourglass className="size-6 text-amber-300" />
                        {tr('Чекаю')}
                    </h1>
                    <p className="text-sm text-white/60">
                        {tr(
                            'Фільми, сезони й ігри, на які ви чекаєте. У день виходу надішлемо нагадування; поруч — скільки друзів теж чекають.',
                        )}
                    </p>
                </section>
                {items.length === 0 ? (
                    <section className="gc-solid rounded-2xl p-6 text-center text-sm text-white/60">
                        {tr(
                            'Поки порожньо. Натисніть «Чекати» на сторінці фільму чи серіалу або додайте гру в бажане.',
                        )}
                    </section>
                ) : (
                    <ul className="space-y-2">
                        {items.map((item) => (
                            <li key={`${item.kind}-${item.id}`}>
                                <Link
                                    href={item.href}
                                    className="gc-solid flex items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/[0.06]"
                                >
                                    {item.cover ? (
                                        <img
                                            src={thumb(item.cover, 640)}
                                            alt=""
                                            loading="lazy"
                                            className="h-16 w-12 shrink-0 rounded-lg object-cover"
                                        />
                                    ) : (
                                        <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg bg-white/5 text-white/40">
                                            {item.kind === 'game' ? (
                                                <Gamepad2 className="size-5" />
                                            ) : (
                                                <Clapperboard className="size-5" />
                                            )}
                                        </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-semibold text-white">
                                            {item.title}
                                            {item.label && (
                                                <span className="text-white/60">
                                                    {' · '}
                                                    {item.label}
                                                </span>
                                            )}
                                        </p>
                                        <p className="text-xs text-white/50">
                                            {item.type}
                                            {item.release_on &&
                                                ` · ${new Date(item.release_on).toLocaleDateString(LOCALE)}`}
                                        </p>
                                        {item.friends > 0 && (
                                            <p className="mt-0.5 flex items-center gap-1 text-xs text-sky-300">
                                                <Users className="size-3.5" />
                                                {tr('Друзів теж чекають: {n}', {
                                                    n: item.friends,
                                                })}
                                            </p>
                                        )}
                                    </div>
                                    <span className="shrink-0 rounded-full bg-amber-300/10 px-2.5 py-1 text-xs font-semibold text-amber-200">
                                        {countdown(item)}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </>
    );
}
