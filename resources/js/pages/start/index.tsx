import { Head, router } from '@inertiajs/react';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { thumb } from '@/lib/thumb';
import { cn } from '@/lib/utils';
import type { GameCard, GtaServerCard } from '@/types';
import { tr } from '@/lib/i18n';

/** Плитки з картинкою: торкнулися — обрано, ще раз — знято. */
function Picks({
    title,
    items,
    picked,
    onToggle,
}: {
    title: string;
    items: { id: number; name: string; image: string | null }[];
    picked: number[];
    onToggle: (id: number) => void;
}) {
    if (items.length === 0) return null;

    return (
        <section className="space-y-3">
            <h2 className="text-sm font-medium text-[var(--gc-text-2)]">
                {title}
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {items.map((item) => {
                    const on = picked.includes(item.id);

                    return (
                        <button
                            key={item.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => onToggle(item.id)}
                            className={cn(
                                'flex min-h-14 items-center gap-2.5 rounded-2xl p-2 text-left text-sm font-medium transition',
                                on
                                    ? 'bg-primary text-primary-foreground'
                                    : 'gc-solid-2 text-[var(--gc-text)] hover:bg-[var(--gc-l3)]',
                            )}
                        >
                            {item.image ? (
                                <img
                                    src={thumb(item.image, 160)}
                                    alt=""
                                    loading="lazy"
                                    className="size-10 shrink-0 rounded-xl object-cover"
                                />
                            ) : (
                                <span
                                    aria-hidden
                                    className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--gc-l3)] text-[var(--gc-text)]"
                                >
                                    {item.name.slice(0, 1)}
                                </span>
                            )}
                            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                                {item.name}
                            </span>
                            {on && <Check className="mr-1 size-4 shrink-0" />}
                        </button>
                    );
                })}
            </div>
        </section>
    );
}

export default function Start({
    games,
    servers,
}: {
    games: GameCard[];
    servers: GtaServerCard[];
}) {
    const [pickedGames, setPickedGames] = useState<number[]>([]);
    const [pickedServers, setPickedServers] = useState<number[]>([]);
    const [sending, setSending] = useState(false);

    const toggle = (
        list: number[],
        id: number,
        set: (value: number[]) => void,
    ) => {
        set(
            list.includes(id)
                ? list.filter((item) => item !== id)
                : list.length >= 8
                  ? list
                  : [...list, id],
        );
    };

    const count = pickedGames.length + pickedServers.length;

    const save = () => {
        setSending(true);
        router.post(
            '/start',
            { games: pickedGames, servers: pickedServers },
            {
                onFinish: () => setSending(false),
            },
        );
    };

    return (
        <>
            <Head title={tr('З чого почати')} />
            <div className="mx-auto max-w-3xl space-y-8">
                <div>
                    <h1 className="font-display text-3xl font-semibold text-white">
                        {tr('Оберіть, у що граєте')}
                    </h1>
                    <p className="mt-2 text-sm text-[var(--gc-text-2)]">
                        {games.length > 0 && servers.length > 0
                            ? tr(
                                  'Ми скажемо, коли друг зайде в цю гру чи на цей сервер.',
                              )
                            : servers.length > 0
                              ? tr('Ми скажемо, коли друг зайде на цей сервер.')
                              : tr('Ми скажемо, коли друг зайде в цю гру.')}
                    </p>
                </div>
                <Picks
                    title={tr('Ігри')}
                    items={games.map((game) => ({
                        id: game.id,
                        name: game.name,
                        image: game.cover,
                    }))}
                    picked={pickedGames}
                    onToggle={(id) => toggle(pickedGames, id, setPickedGames)}
                />
                <Picks
                    title={tr('Сервери')}
                    items={servers.map((server) => ({
                        id: server.id,
                        name: server.name,
                        image: server.icon,
                    }))}
                    picked={pickedServers}
                    onToggle={(id) =>
                        toggle(pickedServers, id, setPickedServers)
                    }
                />
                <div className="gc-solid sticky bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-10 flex items-center gap-3 rounded-2xl p-2.5 lg:bottom-3">
                    <button
                        type="button"
                        disabled={sending}
                        onClick={save}
                        className="btn-glow inline-flex h-11 items-center rounded-xl px-5 text-sm font-semibold disabled:opacity-40"
                    >
                        {count > 0
                            ? tr('Готово, обрано {n}', { n: count })
                            : tr('Далі')}
                    </button>
                    <button
                        type="button"
                        onClick={() => router.post('/start/skip')}
                        className="h-11 px-3 text-sm text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                    >
                        {tr('Пропустити')}
                    </button>
                </div>
            </div>
        </>
    );
}
