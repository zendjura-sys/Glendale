import { router } from '@inertiajs/react';
import { Check, Loader2, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { btnPrimary, Modal, Segmented } from '@/components/families/ui';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api, ApiError } from '@/lib/api';
import { plural } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { thumb } from '@/lib/thumb';
import { cn } from '@/lib/utils';
import type { PersonCard } from '@/types';

type Kind = 'game' | 'movie';
type Pick = {
    id: number;
    title: string;
    image: string | null;
    friends: number[];
};
type EveningFriend = PersonCard & {
    why: 'ready' | 'online' | 'playing' | 'hours';
    picked: boolean;
};
type EveningState = {
    kinds: Kind[];
    friends: EveningFriend[];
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

/** «Збери вечір»: кого, що й коли — усе вже вибрано, лишається одне натискання. */
export default function EveningDialog({ onClose }: { onClose: () => void }) {
    const [state, setState] = useState<EveningState | null>(null);
    const [failed, setFailed] = useState(false);
    const [kind, setKind] = useState<Kind>('game');
    const [chosen, setChosen] = useState<Partial<Record<Kind, number>>>({});
    const [friends, setFriends] = useState<number[]>([]);
    const [at, setAt] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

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

    const picks = (kind === 'game' ? state?.games : state?.movies) ?? [];
    const id = chosen[kind];

    const go = async () => {
        setBusy(true);
        try {
            const r = await api<{ href: string; message: string }>(
                'POST',
                '/evening',
                { kind, id, friends, at },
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
            title={tr('Збери вечір')}
            description={tr(
                'Покличемо друзів, відкриємо кімнату й нагадаємо перед початком.',
            )}
            footer={
                state &&
                state.friends.length > 0 && (
                    <button
                        type="button"
                        className={cn(btnPrimary, 'max-sm:w-full')}
                        disabled={busy || !id || friends.length === 0}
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
                                {tr(
                                    'Зараз ніхто з друзів не вільний. Зазирніть трохи згодом.',
                                )}
                            </p>
                        ) : (
                            <div className="grid grid-cols-2 gap-2">
                                {state.friends.map((f) => {
                                    const on = friends.includes(f.id);

                                    return (
                                        <button
                                            key={f.id}
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() =>
                                                setFriends(
                                                    on
                                                        ? friends.filter(
                                                              (x) => x !== f.id,
                                                          )
                                                        : [...friends, f.id],
                                                )
                                            }
                                            className={cn(
                                                chip(on),
                                                'w-full py-2 text-left',
                                            )}
                                        >
                                            <UserAvatar user={f} size="sm" />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate">
                                                    {f.alias || f.name}
                                                </span>
                                                <span className="block truncate text-xs font-normal opacity-75">
                                                    {tr(WHY[f.why])}
                                                </span>
                                            </span>
                                            {on && (
                                                <Check className="size-4 shrink-0 max-sm:hidden" />
                                            )}
                                        </button>
                                    );
                                })}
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
                        <div className="grid gap-2 sm:grid-cols-2">
                            {picks.map((p, i) => {
                                const on = id === p.id;
                                const mates = p.friends.filter((x) =>
                                    friends.includes(x),
                                ).length;

                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() =>
                                            setChosen({
                                                ...chosen,
                                                [kind]: p.id,
                                            })
                                        }
                                        className={cn(
                                            chip(on),
                                            'w-full py-2 text-left',
                                            // На телефоні — лише перші чотири: кнопка внизу лишається поруч.
                                            i > 3 && !on && 'max-sm:hidden',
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
