import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import {
    CalendarPlus,
    Check,
    Coins,
    Gem,
    Loader2,
    LogOut,
    Swords,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { initials } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Person = { id: number; name: string; avatar_url: string | null };

type Raid = {
    id: number;
    title: string;
    note: string | null;
    starts_at: string;
    status: 'open' | 'done' | 'cancelled';
    dkp: number;
    roles: Record<string, { slots: number; taken: number; bench: number }>;
    mine: { role: string; slot: 'main' | 'bench' } | null;
    signups: {
        user: Person;
        role: string;
        slot: 'main' | 'bench';
        note: string | null;
        attended: boolean | null;
    }[];
};

type State = {
    roles: Record<string, string>;
    can_manage: boolean;
    me: number;
    my_dkp: number;
    raids: Raid[];
    dkp: { user: Person; dkp: number; earned: number }[];
    log: {
        id: number;
        user: string;
        amount: number;
        reason: string;
        item: string | null;
        at: string;
    }[];
};

const ROLE_TONE: Record<string, string> = {
    tank: 'text-sky-300',
    heal: 'text-emerald-300',
    dps: 'text-rose-300',
};

const when = (iso: string) =>
    new Date(iso).toLocaleString(LOCALE, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });

function Avatar({ user }: { user: Person }) {
    return user.avatar_url ? (
        <img
            src={thumb(user.avatar_url, 160)}
            alt=""
            className="size-6 rounded-full object-cover"
        />
    ) : (
        <span className="grid size-6 place-items-center rounded-full bg-white/10 text-[10px] font-semibold text-white/75">
            {initials(user.name)}
        </span>
    );
}

/** Рейди гільдії: розклад зі слотами танк/хіл/ДД, запис, DKP за участь і здобич. */
export function GuildRaidsPanel({ slug }: { slug: string }) {
    const [data, setData] = useState<State | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const base = `/clans/${slug}/raids`;
    const load = useCallback(() => {
        api<State>('GET', base)
            .then(setData)
            .catch((e: Error) => setError(e.message));
    }, [base]);
    useEffect(load, [load]);

    const act = (path: string, body: Record<string, unknown> = {}) =>
        api('POST', `${base}/${path}`, body)
            .then(load)
            .catch((e: Error) => toast.error(e.message));

    if (data === null) {
        return (
            <section className="gc-solid grid place-items-center rounded-2xl p-8 text-sm text-white/55">
                {error ?? <Loader2 className="size-4 animate-spin" />}
            </section>
        );
    }

    const open = data.raids.filter((r) => r.status === 'open');
    const past = data.raids.filter((r) => r.status !== 'open');

    return (
        <div className="space-y-3.5">
            <section className="gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-3.5 sm:p-4">
                <Swords className="size-4 text-indigo-300" />
                <h2 className="flex-1 font-display text-base font-semibold text-white">
                    {tr('Рейди гільдії')}
                </h2>
                <span className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/80 tabular-nums">
                    <Coins className="size-4 text-amber-300" />
                    {tr('Мої DKP: {n}', { n: data.my_dkp })}
                </span>
                {data.can_manage && (
                    <button
                        type="button"
                        onClick={() => setCreating((v) => !v)}
                        className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold"
                    >
                        <CalendarPlus className="size-4" />
                        {tr('Призначити рейд')}
                    </button>
                )}
            </section>

            {creating && (
                <CreateRaid
                    onSubmit={(body) =>
                        api('POST', base, body)
                            .then(() => {
                                setCreating(false);
                                load();
                            })
                            .catch((e: Error) => toast.error(e.message))
                    }
                />
            )}

            {open.length === 0 && !creating && (
                <p className="gc-solid rounded-2xl p-6 text-center text-sm text-white/50">
                    {data.can_manage
                        ? tr('Рейдів поки немає — призначте перший.')
                        : tr('Офіцери ще не призначили рейд.')}
                </p>
            )}

            {open.map((raid) => (
                <RaidCard
                    key={raid.id}
                    raid={raid}
                    state={data}
                    act={(path, body) => act(`${raid.id}/${path}`, body)}
                />
            ))}

            <div className="grid gap-3.5 md:grid-cols-2">
                <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                    <h3 className="mb-2 font-display text-sm font-semibold text-white">
                        {tr('Таблиця DKP')}
                    </h3>
                    {data.dkp.length === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr('Поки порожньо.')}
                        </p>
                    ) : (
                        <ol className="space-y-1">
                            {data.dkp.map((row, i) => (
                                <li
                                    key={row.user.id}
                                    className="flex items-center gap-2 text-sm"
                                >
                                    <span className="w-5 text-right text-xs text-white/40 tabular-nums">
                                        {i + 1}
                                    </span>
                                    <Avatar user={row.user} />
                                    <span className="min-w-0 flex-1 truncate text-white">
                                        {row.user.name}
                                    </span>
                                    <span className="text-xs text-white/40 tabular-nums">
                                        {tr('зароблено {n}', { n: row.earned })}
                                    </span>
                                    <span className="w-14 text-right font-semibold text-amber-200 tabular-nums">
                                        {row.dkp}
                                    </span>
                                </li>
                            ))}
                        </ol>
                    )}
                </section>
                <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                    <h3 className="mb-2 font-display text-sm font-semibold text-white">
                        {tr('Журнал DKP і здобичі')}
                    </h3>
                    {data.log.length === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr(
                                'Після першого рейду тут з’являться нарахування й здобич.',
                            )}
                        </p>
                    ) : (
                        <ul className="space-y-1 text-sm">
                            {data.log.map((row) => (
                                <li key={row.id} className="flex gap-2">
                                    <span
                                        className={cn(
                                            'w-12 shrink-0 text-right tabular-nums',
                                            row.amount >= 0
                                                ? 'text-emerald-300'
                                                : 'text-rose-300',
                                        )}
                                    >
                                        {row.amount > 0 ? '+' : ''}
                                        {row.amount}
                                    </span>
                                    <span className="min-w-0 flex-1 truncate text-white/75">
                                        <span className="text-white">
                                            {row.user}
                                        </span>{' '}
                                        · {row.reason}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            {past.length > 0 && (
                <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                    <h3 className="mb-2 font-display text-sm font-semibold text-white">
                        {tr('Минулі рейди')}
                    </h3>
                    <ul className="space-y-1 text-sm">
                        {past.map((r) => (
                            <li key={r.id} className="flex gap-2 text-white/70">
                                <span className="flex-1 truncate">
                                    {r.title} · {when(r.starts_at)}
                                </span>
                                <span className="text-xs text-white/45">
                                    {r.status === 'done'
                                        ? tr('{n} присутніх', {
                                              n: r.signups.filter(
                                                  (s) => s.attended,
                                              ).length,
                                          })
                                        : tr('скасовано')}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}

function RaidCard({
    raid,
    state,
    act,
}: {
    raid: Raid;
    state: State;
    act: (path: string, body?: Record<string, unknown>) => Promise<unknown>;
}) {
    const [closing, setClosing] = useState(false);
    const [attended, setAttended] = useState<number[]>(() =>
        raid.signups.filter((s) => s.slot === 'main').map((s) => s.user.id),
    );
    const [loot, setLoot] = useState({ user_id: 0, item: '', cost: 0 });
    const started = new Date(raid.starts_at).getTime() <= Date.now();

    return (
        <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
            <div className="mb-3 flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-semibold text-white">
                        {raid.title}
                    </h3>
                    <p className="text-xs text-white/55">
                        {when(raid.starts_at)} ·{' '}
                        {tr('{n} DKP за участь', { n: raid.dkp })}
                    </p>
                    {raid.note && (
                        <p className="mt-1 text-sm whitespace-pre-line text-white/70">
                            {formatText(raid.note)}
                        </p>
                    )}
                </div>
                {raid.mine && !started && (
                    <button
                        type="button"
                        onClick={() => act('leave')}
                        className="gc-solid-2 inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs text-white/75 hover:text-white"
                    >
                        <LogOut className="size-3.5" />
                        {tr('Вийти з рейду')}
                    </button>
                )}
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
                {Object.entries(state.roles).map(([role, label]) => {
                    const slots = raid.roles[role];
                    const people = raid.signups.filter((s) => s.role === role);
                    const mineHere = raid.mine?.role === role;
                    if (!slots || (slots.slots === 0 && people.length === 0))
                        return null;
                    return (
                        <div key={role} className="gc-solid-2 rounded-xl p-2.5">
                            <div className="mb-1.5 flex items-center gap-2">
                                <span
                                    className={cn(
                                        'flex-1 text-sm font-semibold',
                                        ROLE_TONE[role],
                                    )}
                                >
                                    {label}
                                </span>
                                <span className="text-xs text-white/55 tabular-nums">
                                    {slots.taken}/{slots.slots}
                                    {slots.bench > 0 &&
                                        ` · +${slots.bench} ${tr('запас')}`}
                                </span>
                            </div>
                            <ul className="mb-2 space-y-1">
                                {people.map((s) => (
                                    <li
                                        key={s.user.id}
                                        className={cn(
                                            'flex items-center gap-1.5 text-xs',
                                            s.slot === 'bench'
                                                ? 'text-white/45'
                                                : 'text-white/85',
                                        )}
                                        title={s.note ?? undefined}
                                    >
                                        <Avatar user={s.user} />
                                        <span className="truncate">
                                            {s.user.name}
                                        </span>
                                        {s.slot === 'bench' && (
                                            <span className="text-[10px]">
                                                {tr('запас')}
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                            {!started && !mineHere && (
                                <button
                                    type="button"
                                    onClick={() => act('signup', { role })}
                                    className="w-full rounded-lg bg-white/5 py-1.5 text-xs font-medium text-white/80 hover:bg-white/10 hover:text-white"
                                >
                                    {slots.taken < slots.slots
                                        ? tr('Записатися')
                                        : tr('У запас')}
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>

            {state.can_manage && (
                <div className="mt-3 space-y-2 border-t border-white/5 pt-3">
                    {!closing ? (
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => setClosing(true)}
                                className="btn-glow inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
                            >
                                <Check className="size-3.5" />
                                {tr('Завершити й нарахувати DKP')}
                            </button>
                            <button
                                type="button"
                                onClick={() => act('cancel')}
                                className="gc-solid-2 inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs text-white/70 hover:text-white"
                            >
                                <X className="size-3.5" />
                                {tr('Скасувати рейд')}
                            </button>
                        </div>
                    ) : (
                        <>
                            <p className="text-xs text-white/60">
                                {tr(
                                    'Позначте, хто був — їм нарахується {n} DKP.',
                                    { n: raid.dkp },
                                )}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {raid.signups.map((s) => {
                                    const on = attended.includes(s.user.id);
                                    return (
                                        <button
                                            key={s.user.id}
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() =>
                                                setAttended((list) =>
                                                    on
                                                        ? list.filter(
                                                              (id) =>
                                                                  id !==
                                                                  s.user.id,
                                                          )
                                                        : [...list, s.user.id],
                                                )
                                            }
                                            className={cn(
                                                'rounded-chip px-2.5 py-1 text-xs',
                                                on
                                                    ? 'bg-indigo-500/30 text-white'
                                                    : 'bg-white/5 text-white/55',
                                            )}
                                        >
                                            {s.user.name}
                                        </button>
                                    );
                                })}
                            </div>
                            <button
                                type="button"
                                onClick={() => act('complete', { attended })}
                                className="btn-glow inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
                            >
                                <Check className="size-3.5" />
                                {tr('Підтвердити')}
                            </button>
                        </>
                    )}
                    {raid.signups.length > 0 && (
                        <form
                            className="flex flex-wrap gap-2"
                            onSubmit={(e) => {
                                e.preventDefault();
                                if (loot.user_id && loot.item.trim())
                                    void act('loot', loot).then(() =>
                                        setLoot({
                                            user_id: 0,
                                            item: '',
                                            cost: 0,
                                        }),
                                    );
                            }}
                        >
                            <select
                                value={loot.user_id}
                                aria-label={tr('Кому здобич')}
                                onChange={(e) =>
                                    setLoot({
                                        ...loot,
                                        user_id: Number(e.target.value),
                                    })
                                }
                                className="input-glass h-8 rounded-control px-2 text-xs text-white"
                            >
                                <option value={0}>{tr('Кому')}</option>
                                {raid.signups.map((s) => (
                                    <option key={s.user.id} value={s.user.id}>
                                        {s.user.name} (
                                        {state.dkp.find(
                                            (d) => d.user.id === s.user.id,
                                        )?.dkp ?? 0}
                                        )
                                    </option>
                                ))}
                            </select>
                            <input
                                value={loot.item}
                                maxLength={80}
                                placeholder={tr('Предмет')}
                                aria-label={tr('Предмет')}
                                onChange={(e) =>
                                    setLoot({ ...loot, item: e.target.value })
                                }
                                className="input-glass h-8 min-w-0 flex-1 rounded-control px-2 text-xs text-white placeholder:text-white/30"
                            />
                            <input
                                type="number"
                                min={0}
                                value={loot.cost}
                                aria-label={tr('Ціна в DKP')}
                                onChange={(e) =>
                                    setLoot({
                                        ...loot,
                                        cost: Number(e.target.value),
                                    })
                                }
                                className="input-glass h-8 w-20 rounded-control px-2 text-xs text-white"
                            />
                            <button
                                type="submit"
                                className="gc-solid-2 inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs text-white/80 hover:text-white"
                            >
                                <Gem className="size-3.5" />
                                {tr('Видати здобич')}
                            </button>
                        </form>
                    )}
                </div>
            )}
        </section>
    );
}

function CreateRaid({
    onSubmit,
}: {
    onSubmit: (body: Record<string, unknown>) => void;
}) {
    const [form, setForm] = useState({
        title: '',
        note: '',
        starts_at: '',
        tanks: 2,
        healers: 4,
        dps: 14,
        dkp: 10,
    });
    const num = (key: 'tanks' | 'healers' | 'dps' | 'dkp', label: string) => (
        <label className="text-xs text-white/55">
            {label}
            <input
                type="number"
                min={0}
                value={form[key]}
                onChange={(e) =>
                    setForm({ ...form, [key]: Number(e.target.value) })
                }
                className="input-glass mt-1 h-9 w-full rounded-control px-2 text-sm text-white"
            />
        </label>
    );

    return (
        <form
            className="gc-solid space-y-2.5 rounded-2xl p-3.5 sm:p-4"
            onSubmit={(e) => {
                e.preventDefault();
                onSubmit({
                    ...form,
                    starts_at: form.starts_at
                        ? new Date(form.starts_at).toISOString()
                        : '',
                });
            }}
        >
            <input
                required
                maxLength={80}
                value={form.title}
                placeholder={tr('Назва: наприклад, «Цитадель, героїк»')}
                aria-label={tr('Назва рейду')}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="input-glass h-9 w-full rounded-control px-3 text-sm text-white placeholder:text-white/30"
            />
            <input
                required
                type="datetime-local"
                value={form.starts_at}
                aria-label={tr('Початок')}
                onChange={(e) =>
                    setForm({ ...form, starts_at: e.target.value })
                }
                className="input-glass h-9 w-full rounded-control px-3 text-sm text-white"
            />
            <div className="grid grid-cols-4 gap-2">
                {num('tanks', tr('Танки'))}
                {num('healers', tr('Хіли'))}
                {num('dps', tr('ДД'))}
                {num('dkp', tr('DKP'))}
            </div>
            <textarea
                maxLength={300}
                value={form.note}
                rows={2}
                placeholder={tr('Збір, вимоги до спорядження, тактика')}
                aria-label={tr('Нотатка')}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                className="input-glass w-full rounded-control px-3 py-2 text-sm text-white placeholder:text-white/30"
            />
            <button
                type="submit"
                className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold"
            >
                <CalendarPlus className="size-4" />
                {tr('Призначити')}
            </button>
        </form>
    );
}
