import { router } from '@inertiajs/react';
import { Check, Loader2, Search, Send, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { btnPrimary, Modal, Segmented } from '@/components/families/ui';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api, ApiError } from '@/lib/api';
import { plural } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { thumb } from '@/lib/thumb';
import { cn } from '@/lib/utils';
import type { GameCard, PersonCard } from '@/types';

type Kind = 'game' | 'movie';
type Pick = {
    id: number;
    title: string;
    image: string | null;
    friends: number[];
};
/** Гра, якої немає в каталозі: id такого вибору. */
const OWN = 0;

type EveningFriend = PersonCard & {
    why: 'ready' | 'online' | 'playing' | 'hours';
    picked: boolean;
};
type EveningState = {
    kinds: Kind[];
    friends: EveningFriend[];
    /** Решта друзів: покликати вручну. */
    others: PersonCard[];
    games: Pick[];
    movies: Pick[];
    times: (string | null)[];
};

const WHY: Record<EveningFriend['why'], string> = {
    ready: 'Готовий грати',
    online: 'У мережі',
    playing: 'Зараз грає',
    hours: 'Вільний увечері',
};

/** «Зараз», «сьогодні о 20:00», «завтра о 19:00». */
export function timeLabel(at: string | null, now = new Date()): string {
    if (at === null) return tr('Зараз');
    const date = new Date(at);
    const time = date.toLocaleTimeString(LOCALE, {
        hour: '2-digit',
        minute: '2-digit',
    });

    return date.toDateString() === now.toDateString()
        ? tr('Сьогодні о {time}', { time })
        : tr('Завтра о {time}', { time });
}

const chip = (on: boolean) =>
    cn(
        'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-medium transition',
        on ? 'gc-on' : 'gc-solid-2 text-[var(--gc-text)]',
    );

function SearchBox({
    value,
    onChange,
    label,
    busy = false,
}: {
    value: string;
    onChange: (value: string) => void;
    label: string;
    busy?: boolean;
}) {
    return (
        <label className="relative block">
            <span className="sr-only">{label}</span>
            {busy ? (
                <Loader2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-[var(--gc-text-2)]" />
            ) : (
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--gc-text-2)]" />
            )}
            <input
                type="search"
                value={value}
                maxLength={70}
                onChange={(e) => onChange(e.target.value)}
                placeholder={label}
                className="input-glass h-11 w-full rounded-xl pr-3 pl-9 text-sm focus:outline-none"
            />
        </label>
    );
}

/** «Пограти разом»: кого, що й коли — усе вже вибрано, лишається одне натискання. */
export default function EveningDialog({ onClose }: { onClose: () => void }) {
    const [state, setState] = useState<EveningState | null>(null);
    const [failed, setFailed] = useState(false);
    const [kind, setKind] = useState<Kind>('game');
    const [chosen, setChosen] = useState<Partial<Record<Kind, number>>>({});
    const [friends, setFriends] = useState<number[]>([]);
    const [at, setAt] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [search, setSearch] = useState('');
    const [found, setFound] = useState<Pick[] | null>(null);
    const [others, setOthers] = useState(false);
    const [person, setPerson] = useState('');

    const query = search.trim();
    useEffect(() => {
        setFound(null);
        if (query.length < 2) return;
        let on = true;
        const timer = setTimeout(() => {
            void api<{ games: GameCard[] }>(
                'GET',
                `/games/search?q=${encodeURIComponent(query)}`,
            )
                .then((r) =>
                    r.games.slice(0, 7).map((g) => ({
                        id: g.id,
                        title: g.name,
                        image: g.cover,
                        friends: [],
                    })),
                )
                .catch(() => [])
                .then((games) => on && setFound(games));
        }, 250);

        return () => {
            on = false;
            clearTimeout(timer);
        };
    }, [query]);

    useEffect(() => {
        void api<EveningState>('GET', '/evening')
            .then((s) => {
                setState(s);
                setKind(s.kinds[0] ?? 'game');
                setChosen({ game: s.games[0]?.id, movie: s.movies[0]?.id });
                setFriends(s.friends.filter((f) => f.picked).map((f) => f.id));
            })
            .catch(() => setFailed(true));
    }, []);

    const offered = (kind === 'game' ? state?.games : state?.movies) ?? [];
    const searching = kind === 'game' && query.length >= 2;
    const picks = !searching
        ? offered
        : [
              ...(found ?? []),
              ...(found?.some(
                  (g) => g.title.toLowerCase() === query.toLowerCase(),
              ) === false
                  ? [
                        {
                            id: OWN,
                            title: query.slice(0, 70),
                            image: null,
                            friends: [],
                        },
                    ]
                  : []),
          ];
    const id = chosen[kind];

    /** Знайдена гра стає першою в списку й лишається там. */
    const choose = (p: Pick) => {
        setChosen({ ...chosen, [kind]: p.id });
        if (!searching) return;
        setState(
            (s) =>
                s && {
                    ...s,
                    games: [
                        s.games.find((g) => g.id === p.id && p.id !== OWN) ?? p,
                        ...s.games.filter((g) => g.id !== p.id),
                    ],
                },
        );
        setSearch('');
    };
    const toggle = (friend: number) =>
        setFriends(
            friends.includes(friend)
                ? friends.filter((x) => x !== friend)
                : [...friends, friend],
        );
    const row = (f: PersonCard, hint?: string) => {
        const on = friends.includes(f.id);

        return (
            <button
                key={f.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(f.id)}
                className={cn(chip(on), 'w-full py-2 text-left')}
            >
                <UserAvatar user={f} size="sm" />
                <span className="min-w-0 flex-1">
                    <span className="block truncate">{f.alias || f.name}</span>
                    {hint && (
                        <span className="block truncate text-xs font-normal opacity-75">
                            {hint}
                        </span>
                    )}
                </span>
                {on && <Check className="size-4 shrink-0 max-sm:hidden" />}
            </button>
        );
    };
    const byHand = others || state?.friends.length === 0;
    const wanted = person.trim().toLowerCase();
    // Обрані лишаються на очах, навіть коли пошук їх не знаходить.
    const rest = (state?.others ?? [])
        .filter(
            (f) =>
                friends.includes(f.id) ||
                `${f.alias ?? ''} ${f.name}`.toLowerCase().includes(wanted),
        )
        .slice(0, 20);

    const go = async () => {
        setBusy(true);
        try {
            const r = await api<{ href: string; message: string }>(
                'POST',
                '/evening',
                id === OWN
                    ? {
                          kind,
                          title: offered.find((g) => g.id === OWN)?.title,
                          friends,
                          at,
                      }
                    : { kind, id, friends, at },
            );
            toast.success(tr(r.message));
            onClose();
            router.visit(r.href);
        } catch (e) {
            toast.error(
                e instanceof ApiError
                    ? e.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
            setBusy(false);
        }
    };

    return (
        <Modal
            open
            wide
            onClose={onClose}
            title={tr('Пограти разом')}
            description={tr(
                'Покличемо друзів, відкриємо кімнату й нагадаємо перед початком.',
            )}
            footer={
                state &&
                state.friends.length + state.others.length > 0 && (
                    <button
                        type="button"
                        className={cn(btnPrimary, 'max-sm:w-full')}
                        disabled={
                            busy || id === undefined || friends.length === 0
                        }
                        onClick={() => void go()}
                    >
                        {busy ? (
                            <Loader2 className="size-4 animate-spin" />
                        ) : (
                            <Send className="size-4" />
                        )}
                        {friends.length > 0
                            ? `${tr('Покликати')} ${friends.length} ${plural(friends.length, ['друга', 'друзів', 'друзів'])}`
                            : tr('Оберіть друзів')}
                    </button>
                )
            }
        >
            {failed ? (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr('Не вдалося. Спробуйте ще раз.')}
                </p>
            ) : !state ? (
                <div role="status" className="grid h-56 place-items-center">
                    <Loader2 className="size-6 animate-spin text-[var(--gc-text-2)]" />
                </div>
            ) : (
                <>
                    <section>
                        <h3 className="mb-2 text-sm font-semibold">
                            {tr('Хто вільний')}
                        </h3>
                        {state.friends.length === 0 ? (
                            <p className="text-sm text-[var(--gc-text-2)]">
                                {state.others.length > 0
                                    ? tr(
                                          'Зараз ніхто не вільний. Оберіть, кого покликати.',
                                      )
                                    : tr(
                                          'Поки немає кого кликати. Додайте друзів — і вони з’являться тут.',
                                      )}
                            </p>
                        ) : (
                            <div className="grid grid-cols-2 gap-2">
                                {state.friends.map((f) =>
                                    row(f, tr(WHY[f.why])),
                                )}
                            </div>
                        )}
                        {state.others.length > 0 && !byHand && (
                            <button
                                type="button"
                                onClick={() => setOthers(true)}
                                className={cn(chip(false), 'mt-2')}
                            >
                                <UserPlus className="size-4" />
                                {tr('Покликати інших')}
                            </button>
                        )}
                        {state.others.length > 0 && byHand && (
                            <div className="mt-3">
                                {state.others.length > 6 && (
                                    <SearchBox
                                        value={person}
                                        onChange={setPerson}
                                        label={tr('Знайти друга')}
                                    />
                                )}
                                {rest.length === 0 && (
                                    <p className="mt-2 text-sm text-[var(--gc-text-2)]">
                                        {tr('Нічого не знайдено')}
                                    </p>
                                )}
                                <div className="mt-1 grid max-h-60 gap-2 overflow-y-auto pt-2 sm:grid-cols-2">
                                    {rest.map((f) => row(f))}
                                </div>
                            </div>
                        )}
                    </section>
                    <section>
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold">
                                {tr('Що робимо')}
                            </h3>
                            {state.kinds.length > 1 && (
                                <Segmented
                                    value={kind}
                                    onChange={setKind}
                                    options={[
                                        { value: 'game', label: tr('Граємо') },
                                        {
                                            value: 'movie',
                                            label: tr('Дивимося'),
                                        },
                                    ]}
                                />
                            )}
                        </div>
                        {kind === 'game' && (
                            <div className="mb-2">
                                <SearchBox
                                    value={search}
                                    onChange={setSearch}
                                    label={tr('Знайти гру')}
                                    busy={searching && found === null}
                                />
                            </div>
                        )}
                        <div className="grid gap-2 sm:grid-cols-2">
                            {picks.map((p, i) => {
                                const on = !searching && id === p.id;
                                const mates = p.friends.filter((x) =>
                                    friends.includes(x),
                                ).length;

                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => choose(p)}
                                        className={cn(
                                            chip(on),
                                            'w-full py-2 text-left',
                                            // На телефоні — лише перші чотири: кнопка внизу лишається поруч.
                                            !searching &&
                                                i > 3 &&
                                                !on &&
                                                'max-sm:hidden',
                                        )}
                                    >
                                        {p.image && (
                                            <img
                                                src={thumb(p.image, 160)}
                                                alt=""
                                                loading="lazy"
                                                className="size-10 shrink-0 rounded-lg object-cover"
                                            />
                                        )}
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate">
                                                {p.title}
                                            </span>
                                            {p.id === OWN && (
                                                <span className="block truncate text-xs font-normal opacity-75">
                                                    {tr('Немає в каталозі')}
                                                </span>
                                            )}
                                            {mates > 0 && (
                                                <span className="block truncate text-xs font-normal opacity-75">
                                                    {kind === 'game'
                                                        ? tr(
                                                              'Спільна з друзями: {n}',
                                                              { n: mates },
                                                          )
                                                        : tr(
                                                              'Теж хочуть подивитися: {n}',
                                                              { n: mates },
                                                          )}
                                                </span>
                                            )}
                                        </span>
                                        {on && (
                                            <Check className="size-4 shrink-0" />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                    <section>
                        <h3 className="mb-2 text-sm font-semibold">
                            {tr('Коли')}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                            {state.times.map((t) => (
                                <button
                                    key={t ?? 'now'}
                                    type="button"
                                    aria-pressed={at === t}
                                    onClick={() => setAt(t)}
                                    className={chip(at === t)}
                                >
                                    {timeLabel(t)}
                                </button>
                            ))}
                        </div>
                    </section>
                </>
            )}
        </Modal>
    );
}
