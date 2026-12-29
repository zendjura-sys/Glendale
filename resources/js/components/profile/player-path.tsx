import { Link } from '@inertiajs/react';
import { Lock, Shield, Swords } from 'lucide-react';
import { useState } from 'react';
import { pathPeriod } from '@/lib/player-path';
import type { PathRow } from '@/lib/player-path';
import { tr } from '@/lib/i18n';

export function PathMark({ row }: { row: PathRow }) {
    const Icon = row.closed ? Lock : row.kind === 'family' ? Shield : Swords;
    return row.logo ? (
        <img
            src={row.logo}
            alt=""
            loading="lazy"
            className="size-10 shrink-0 rounded-xl object-cover"
        />
    ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--gc-l3)] text-white/60">
            <Icon className="size-4.5" aria-hidden />
        </span>
    );
}

export const pathTitle = (row: PathRow) =>
    row.closed ? tr('Закрита сім’я') : (row.name ?? '');

export function PathAbout({ row }: { row: PathRow }) {
    return (
        <p className="text-[13px] text-white/60">
            {[row.rank, pathPeriod(row)].filter(Boolean).join(' · ')}
        </p>
    );
}

/** «Шлях гравця» в профілі: сім’ї й клани, період і останній ранг. */
export function PlayerPathCard({ rows }: { rows: PathRow[] }) {
    const [all, setAll] = useState(false);
    return (
        <section className="gc-solid rounded-2xl p-4 ring-1 ring-white/[0.05]">
            <h2 className="mb-3 text-sm font-semibold text-white">
                {tr('Шлях гравця')}
            </h2>
            <ol className="space-y-3">
                {rows.slice(0, all ? undefined : 5).map((row) => (
                    <li key={row.id} className="flex items-center gap-3">
                        <PathMark row={row} />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-white">
                                {row.url ? (
                                    <Link
                                        href={row.url}
                                        className="hover:underline"
                                    >
                                        {pathTitle(row)}
                                    </Link>
                                ) : (
                                    pathTitle(row)
                                )}
                            </p>
                            <PathAbout row={row} />
                        </div>
                    </li>
                ))}
            </ol>
            {rows.length > 5 && !all && (
                <button
                    type="button"
                    onClick={() => setAll(true)}
                    className="mt-3 text-[13px] text-[var(--gc-accent)]"
                >
                    {tr('Показати всі ({n})', { n: rows.length })}
                </button>
            )}
        </section>
    );
}
