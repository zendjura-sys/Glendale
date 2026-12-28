import { Link } from '@inertiajs/react';
import { Crown, Plus, UserPlus, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { FamilyLogo } from '@/components/families/family-logo';
import { Segmented } from '@/components/families/ui';
import { EmptyState } from '@/components/gc/widget';
import { tr } from '@/lib/i18n';
import type { FamilyCard } from '@/types';

/** «Сім’ї цього сервера»: рейтинг за місяць і сім’ї, що зараз набирають людей. */
export function ServerFamilies({
    slug,
    families,
}: {
    slug: string;
    families: (FamilyCard & { score: number })[];
}) {
    const open = families.filter((f) => f.is_recruiting);
    const [tab, setTab] = useState<'top' | 'open'>('top');
    const rows = tab === 'open' ? open : families;

    return (
        <section className="gc-solid rounded-[20px] p-3.5 sm:p-4">
            <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                    <Crown className="size-5 text-amber-400" />
                    {tr('Сім’ї цього сервера')}
                </h2>
                {families.length > 0 && (
                    <Link
                        href={`/servers/${slug}/families`}
                        className="text-sm font-semibold text-sky-400 hover:underline"
                    >
                        {tr('Увесь рейтинг')}
                    </Link>
                )}
                <Link
                    href={`/families/create?server=${slug}`}
                    className="gc-solid-2 inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold text-white transition hover:bg-white/10 sm:ml-auto"
                >
                    <Plus className="size-4" /> {tr('Зареєструвати сім’ю')}
                </Link>
            </header>
            {families.length === 0 ? (
                <EmptyState
                    icon={Crown}
                    title={tr('Тут ще немає сімей')}
                    text={tr(
                        'Станьте першими: створіть сім’ю й ведіть звіти, банк і склад на GameCon.',
                    )}
                />
            ) : (
                <>
                    <Segmented
                        className="mb-2 w-fit"
                        value={tab}
                        onChange={setTab}
                        options={[
                            { value: 'top', label: tr('Рейтинг місяця') },
                            {
                                value: 'open',
                                label: `${tr('Набір відкрито')} (${open.length})`,
                            },
                        ]}
                    />
                    {rows.length === 0 && (
                        <p className="py-4 text-sm text-white/50">
                            {tr('Зараз жодна сім’я не набирає людей.')}
                        </p>
                    )}
                    <ul className="divide-y divide-white/[0.06]">
                        {rows.slice(0, 10).map((family, i) => (
                            <li
                                key={family.id}
                                className="flex items-center gap-3 py-2.5"
                            >
                                {tab === 'top' && (
                                    <span className="w-6 shrink-0 text-center font-display font-bold text-white/45 tabular-nums">
                                        {i + 1}
                                    </span>
                                )}
                                <Link
                                    href={`/f/${family.slug}`}
                                    className="flex min-w-0 flex-1 items-center gap-3"
                                >
                                    <FamilyLogo family={family} />
                                    <span className="min-w-0">
                                        <span className="block font-semibold break-words text-white">
                                            <span className="text-sky-400">
                                                [{family.tag}]
                                            </span>{' '}
                                            {family.name}
                                        </span>
                                        <span className="flex flex-wrap items-center gap-x-2 text-xs text-white/50">
                                            <span className="inline-flex items-center gap-1">
                                                <UsersRound className="size-3" />
                                                {tr('{n} учасників', {
                                                    n: family.members_count,
                                                })}
                                            </span>
                                            <span className="tabular-nums">
                                                {tr('{n} балів', {
                                                    n: family.score,
                                                })}
                                            </span>
                                        </span>
                                    </span>
                                </Link>
                                {family.is_recruiting && (
                                    <Link
                                        href={`/f/${family.slug}`}
                                        aria-label={tr(
                                            'Вступити до сім’ї {name}',
                                            { name: family.name },
                                        )}
                                        className="gc-solid-2 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-sky-400 transition hover:bg-white/10"
                                    >
                                        <UserPlus className="size-4" />
                                        {tr('Вступити')}
                                    </Link>
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </section>
    );
}
