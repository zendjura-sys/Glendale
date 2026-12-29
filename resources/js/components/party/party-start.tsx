import { Link, router } from '@inertiajs/react';
import {
    CalendarClock,
    Check,
    Loader2,
    Swords,
    UserPlus,
    Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api, ApiError } from '@/lib/api';
import { plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { PersonCard } from '@/types';
import type { PartyCardData } from './party-card';

export type GameOption = { slug: string; name: string; cover: string | null };

export type PlayNowState = {
    searching: boolean;
    game: GameOption | null;
    size: number | null;
    expires_at: string | null;
    waiting: number;
    party: {
        id: number;
        href: string;
        title: string;
        voice_room: { id: number; name: string };
    } | null;
    sizes: number[];
};

export type PartyStartState = {
    games: GameOption[];
    friends: PersonCard[];
    play_now: PlayNowState | null;
    mine: PartyCardData[];
};

const pill = (on: boolean) =>
    cn(
        'inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition',
        on
            ? 'border-[var(--gc-accent)] bg-[var(--gc-accent)]/12 text-[var(--gc-text)]'
            : 'border-[var(--gc-hairline)] bg-[var(--gc-l2)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]',
    );

/**
 * «Зібрати паті»: гра, хто з друзів у мережі, одна кнопка.
 * Обрали друзів — вона їх кличе; нікого — шукає гравців за хвилину.
 */
export function PartyStart({
    start,
    onLater,
}: {
    start: PartyStartState;
    /** Відкрити форму оголошення: інший час, ролі, сервер. */
    onLater: () => void;
}) {
    const [search, setSearch] = useState(start.play_now);
    const [game, setGame] = useState(
        start.play_now?.game?.slug ?? start.games[0]?.slug ?? '',
    );
    const [picked, setPicked] = useState<number[]>([]);
    const [size, setSize] = useState(start.play_now?.size ?? 2);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!search?.searching) {
            return;
        }
        const timer = window.setInterval(() => {
            void api<PlayNowState>('GET', '/party/play-now')
                .then(setSearch)
                .catch(() => undefined);
        }, 4000);

        return () => window.clearInterval(timer);
    }, [search?.searching]);

    const run = async (work: () => Promise<void>) => {
        setBusy(true);
        try {
            await work();
        } catch (e) {
            toast.error(
                e instanceof ApiError
                    ? e.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        }
        setBusy(false);
    };

    const go = () =>
        run(async () => {
            if (picked.length > 0) {
                const r = await api<{ href: string; invited: number }>(
                    'POST',
                    '/party/start',
                    { game: game || null, friends: picked },
                );
                toast.success(
                    r.invited > 0
                        ? tr('Запрошення надіслано: {n}', { n: r.invited })
                        : tr('Цих друзів ви вже кликали.'),
                );
                router.visit(r.href);
            } else {
                setSearch(
                    await api<PlayNowState>('POST', '/party/play-now', {
                        game,
                        size,
                    }),
                );
            }
        });
    const stop = () =>
        run(async () =>
            setSearch(await api<PlayNowState>('DELETE', '/party/play-now')),
        );

    const found = search?.party ?? null;
    const mine = start.mine.filter((party) => party.id !== found?.id);

    return (
        <section className="gc-solid space-y-5 rounded-2xl p-4 sm:p-5">
            <header>
                <h1 className="font-display text-2xl font-bold text-[var(--gc-text)]">
                    {tr('Зібрати паті')}
                </h1>
                <p className="mt-1 text-sm text-[var(--gc-text-2)]">
                    {tr(
                        'Оберіть гру й друзів. Без друзів — знайдемо гравців за хвилину.',
                    )}
                </p>
            </header>

            {(found || mine.length > 0) && (
                <ul className="space-y-2">
                    {found && (
                        <li className="flex flex-wrap items-center gap-3 rounded-xl bg-emerald-400/10 p-3">
                            <span className="min-w-0 flex-1 text-sm font-semibold text-[var(--gc-text)]">
                                {tr('Паті зібрана!')} {found.title}
                            </span>
                            <button
                                type="button"
                                onClick={() => void stop()}
                                className="h-10 px-2 text-sm text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                            >
                                {tr('Шукати ще')}
                            </button>
                            <Link
                                href={`${found.href}?voice=${found.voice_room.id}`}
                                className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
                            >
                                {tr('Приєднатися до голосу')}
                            </Link>
                        </li>
                    )}
                    {mine.map((party) => (
                        <li
                            key={party.id}
                            className="flex items-center gap-3 rounded-xl bg-[var(--gc-l2)] p-3"
                        >
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-[var(--gc-text)]">
                                    {party.title}
                                </span>
                                <span className="block text-[13px] text-[var(--gc-text-2)]">
                                    {party.mine
                                        ? tr('Ваше паті')
                                        : tr('Ви в цьому паті')}
                                    {' · '}
                                    {party.count}/{party.slots}
                                </span>
                            </span>
                            <Link
                                href={`/party/${party.id}`}
                                className="gc-soft-btn inline-flex h-10 items-center px-4 text-sm font-semibold"
                            >
                                {tr('Відкрити')}
                            </Link>
                        </li>
                    ))}
                </ul>
            )}

            <fieldset className="min-w-0">
                <legend className="mb-2 text-sm font-semibold text-[var(--gc-text)]">
                    {tr('Гра')}
                </legend>
                <div className="flex [scrollbar-width:none] gap-2 overflow-x-auto p-0.5">
                    {start.games.map((g) => (
                        <button
                            key={g.slug}
                            type="button"
                            aria-pressed={game === g.slug}
                            onClick={() => setGame(g.slug)}
                            className={pill(game === g.slug)}
                        >
                            {g.name}
                        </button>
                    ))}
                </div>
            </fieldset>

            <fieldset className="min-w-0">
                <legend className="mb-2 text-sm font-semibold text-[var(--gc-text)]">
                    {tr('Друзі в мережі')}
                </legend>
                {start.friends.length === 0 ? (
                    <p className="text-sm text-[var(--gc-text-2)]">
                        {tr('Зараз нікого немає. Знайдемо інших гравців.')}
                    </p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {start.friends.map((friend) => {
                            const on = picked.includes(friend.id);

                            return (
                                <button
                                    key={friend.id}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() =>
                                        setPicked(
                                            on
                                                ? picked.filter(
                                                      (id) => id !== friend.id,
                                                  )
                                                : [...picked, friend.id].slice(
                                                      0,
                                                      19,
                                                  ),
                                        )
                                    }
                                    className={cn(
                                        pill(on),
                                        'h-14 max-w-full py-1.5 pl-2 text-left',
                                    )}
                                >
                                    <UserAvatar user={friend} size="sm" />
                                    <span className="min-w-0">
                                        <span className="block truncate text-[var(--gc-text)]">
                                            {friend.alias || friend.name}
                                        </span>
                                        {friend.playing && (
                                            <span className="block truncate text-xs text-emerald-300">
                                                {friend.playing.label}
                                            </span>
                                        )}
                                    </span>
                                    {on && (
                                        <Check className="size-4 shrink-0 text-[var(--gc-accent)]" />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
            </fieldset>

            {search?.searching ? (
                <div
                    role="status"
                    className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--gc-l2)] p-3"
                >
                    <Loader2 className="size-5 animate-spin text-[var(--gc-accent)]" />
                    <span className="min-w-0 flex-1 text-sm text-[var(--gc-text)]">
                        {tr('Шукаємо тімейтів у {game}… у черзі: {n}', {
                            game: search.game?.name ?? '',
                            n: search.waiting,
                        })}
                    </span>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void stop()}
                        className="gc-soft-btn h-10 px-4 text-sm font-semibold"
                    >
                        {tr('Скасувати')}
                    </button>
                </div>
            ) : (
                <div className="flex flex-wrap items-center gap-2">
                    {(picked.length > 0 || search) && (
                        <button
                            type="button"
                            disabled={
                                busy || (picked.length === 0 && game === '')
                            }
                            onClick={() => void go()}
                            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-60 max-sm:w-full"
                        >
                            {busy ? (
                                <Loader2 className="size-5 animate-spin" />
                            ) : picked.length > 0 ? (
                                <Swords className="size-5" />
                            ) : (
                                <Zap className="size-5" />
                            )}
                            {picked.length > 0
                                ? `${tr('Покликати')} ${picked.length} ${plural(picked.length, ['друга', 'друзів', 'друзів'])}`
                                : tr('Знайти гравців зараз')}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onLater}
                        className="gc-soft-btn inline-flex h-12 items-center justify-center gap-2 px-4 text-sm font-semibold max-sm:w-full"
                    >
                        <CalendarClock className="size-5" />
                        {tr('Оголошення з часом і ролями')}
                    </button>
                    {picked.length === 0 && search && (
                        <div
                            role="group"
                            aria-label={tr('Скільки людей шукати')}
                            className="flex items-center gap-1 max-sm:order-first max-sm:w-full sm:ml-auto"
                        >
                            <UserPlus className="mr-1 size-4 text-[var(--gc-text-2)]" />
                            {search.sizes.map((n) => (
                                <button
                                    key={n}
                                    type="button"
                                    aria-pressed={size === n}
                                    onClick={() => setSize(n)}
                                    className={pill(size === n)}
                                >
                                    +{n}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
