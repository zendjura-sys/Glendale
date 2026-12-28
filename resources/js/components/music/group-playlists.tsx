import { Link } from '@inertiajs/react';
import { ListMusic, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PlaylistCover } from '@/components/music/playlist-card';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import type { PlaylistCard } from '@/types';

type Row = PlaylistCard & {
    share_id: number;
    href: string;
    can_remove: boolean;
    owner: { name: string };
};

/** Спільні плейлисти сім’ї чи клану: слухають і поповнюють усі учасники. */
export function GroupPlaylists({
    scope,
    id,
}: {
    scope: 'family' | 'clan' | 'chat';
    id: number;
}) {
    const on = usePlugin('shared_playlist');
    const [rows, setRows] = useState<Row[] | null>(null);

    useEffect(() => {
        if (!on) return;
        api<{ playlists: Row[] }>(
            'GET',
            `/music/playlists/of/${scope}/${id}`,
        ).then(
            (r) => setRows(r.playlists),
            // Музику вимкнено або людина не учасник — блока просто немає.
            () => setRows(null),
        );
    }, [on, scope, id]);

    if (!on || rows === null) return null;

    const remove = async (row: Row) => {
        if (
            !window.confirm(
                tr('Закрити спільний доступ до «{title}»?', {
                    title: row.title,
                }),
            )
        )
            return;
        await api('DELETE', `/music/playlists/groups/${row.share_id}`);
        setRows((all) =>
            (all ?? []).filter((r) => r.share_id !== row.share_id),
        );
    };

    return (
        <section className="gc-solid rounded-2xl p-3.5" data-group-playlists>
            <h2 className="mb-2.5 flex items-center gap-2 font-display text-sm font-semibold text-[var(--gc-text)]">
                <ListMusic className="size-4 text-[var(--gc-accent)]" />
                {tr('Спільні плейлисти')}
            </h2>
            {rows.length === 0 ? (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr(
                        'Відкрийте свій плейлист у розділі «Музика» → «⋯» → «Відкрити групі», і всі тут зможуть додавати пісні.',
                    )}
                </p>
            ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                    {rows.map((row) => (
                        <li
                            key={row.share_id}
                            className="gc-solid-2 flex items-center gap-3 rounded-xl p-2"
                        >
                            <Link
                                href={row.href}
                                className="flex min-w-0 flex-1 items-center gap-3"
                            >
                                <PlaylistCover
                                    playlist={row}
                                    className="size-12 shrink-0 rounded-lg"
                                />
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-semibold text-[var(--gc-text)]">
                                        {row.title}
                                    </span>
                                    <span className="block truncate text-xs text-[var(--gc-text-2)]">
                                        {tr('Пісень: {n}', {
                                            n: row.tracks_count,
                                        })}{' '}
                                        · {row.owner.name}
                                    </span>
                                </span>
                            </Link>
                            {row.can_remove && (
                                <button
                                    type="button"
                                    onClick={() => void remove(row)}
                                    aria-label={tr('Закрити доступ')}
                                    className="flex size-9 shrink-0 items-center justify-center rounded-lg text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                                >
                                    <X className="size-4" />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
