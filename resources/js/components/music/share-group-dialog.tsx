import { router } from '@inertiajs/react';
import { CircleHelp, Crown, MessagesSquare, Swords, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/families/ui';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

export type PlaylistGroup = {
    id: number;
    scope: 'family' | 'clan' | 'chat';
    scope_id: number;
    name: string;
    href: string | null;
};
type Option = { scope: PlaylistGroup['scope']; id: number; name: string };

const ICON = { family: Crown, clan: Swords, chat: MessagesSquare } as const;

/** Кому відкрито плейлист і кому ще можна: свої сім’ї, клани й групові чати. */
export function ShareGroupDialog({
    playlistId,
    groups,
    open,
    onClose,
}: {
    playlistId: number;
    groups: PlaylistGroup[];
    open: boolean;
    onClose: () => void;
}) {
    const [options, setOptions] = useState<Option[] | null>(null);

    useEffect(() => {
        if (!open || options !== null) return;
        api<{ groups: Option[] }>('GET', '/music/playlists/groups').then(
            (r) => setOptions(r.groups),
            () => setOptions([]),
        );
    }, [open, options]);

    // Групи, яким плейлист уже відкрито, — лише у верхньому списку.
    const free = options?.filter(
        (o) => !groups.some((g) => g.scope === o.scope && g.scope_id === o.id),
    );

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={tr('Відкрити групі')}
            description={tr(
                'Учасники слухають плейлист, додають і прибирають пісні. Назва й видалення лишаються за вами.',
            )}
        >
            {groups.length > 0 && (
                <ul className="mb-4 space-y-2">
                    {groups.map((g) => {
                        const Icon = ICON[g.scope] ?? CircleHelp;
                        return (
                            <li
                                key={g.id}
                                className="gc-solid-2 flex items-center gap-3 rounded-xl py-1.5 pr-1.5 pl-3 text-sm"
                            >
                                <Icon className="size-4 shrink-0 text-[var(--gc-accent)]" />
                                <span className="min-w-0 flex-1 truncate font-medium">
                                    {g.name}
                                </span>
                                <button
                                    type="button"
                                    aria-label={tr('Закрити доступ')}
                                    onClick={() =>
                                        router.delete(
                                            `/music/playlists/groups/${g.id}`,
                                            { preserveScroll: true },
                                        )
                                    }
                                    className="flex size-9 items-center justify-center rounded-lg text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                                >
                                    <X className="size-4" />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
            {options === null ? (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr('Завантаження…')}
                </p>
            ) : options.length === 0 ? (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr('Ви ще не в сім’ї, клані чи груповому чаті.')}
                </p>
            ) : (
                <ul className="max-h-80 space-y-1 overflow-y-auto">
                    {free?.map((o) => {
                        const Icon = ICON[o.scope] ?? CircleHelp;
                        return (
                            <li key={`${o.scope}-${o.id}`}>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.post(
                                            `/music/playlists/${playlistId}/groups`,
                                            { scope: o.scope, id: o.id },
                                            {
                                                preserveScroll: true,
                                                onSuccess: onClose,
                                            },
                                        )
                                    }
                                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-[var(--gc-l2)]"
                                >
                                    <Icon className="size-4 shrink-0 text-[var(--gc-text-2)]" />
                                    <span className="min-w-0 flex-1 truncate">
                                        {o.name}
                                    </span>
                                    <span className="text-xs text-[var(--gc-text-2)]">
                                        {o.scope === 'family'
                                            ? tr('Сім’я')
                                            : o.scope === 'clan'
                                              ? tr('Клан')
                                              : tr('Чат')}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Modal>
    );
}
