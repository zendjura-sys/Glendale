import { ZoneNote } from '@/components/events/zone-note';
import { router } from '@inertiajs/react';
import { CalendarClock, Plus, Swords } from 'lucide-react';
import { useState } from 'react';
import { ClanLogo } from '@/components/clans/clan-logo';
import { EmptyState } from '@/components/gc/widget';
import { eventTime, zoned } from '@/lib/event-time';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type ScrimSide = {
    id: number;
    tag: string;
    name: string;
    slug: string;
    logo_url: string | null;
};
export type Scrim = {
    id: number;
    status:
        | 'pending'
        | 'accepted'
        | 'declined'
        | 'cancelled'
        | 'reported'
        | 'finished';
    home: ScrimSide;
    away: ScrimSide;
    my_clan_id: number;
    starts_at: string;
    started: boolean;
    soon: boolean;
    note: string | null;
    score: [number, number] | null;
    /** Відповідь чи підтвердження — за моїм кланом. */
    my_turn: boolean;
    can_manage: boolean;
};
export type ScrimBoard = {
    items: Scrim[];
    record: { wins: number; draws: number; losses: number };
    can_manage: boolean;
};

const input =
    'input-glass h-10 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/30 focus:outline-none';
const main =
    'btn-glow inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const ghost =
    'gc-solid-2 inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3.5 text-sm text-white/75 hover:text-white disabled:opacity-50';

export const scrimStatus = (scrim: Scrim): string => {
    if (scrim.status === 'pending')
        return scrim.my_turn
            ? tr('Чекає на вашу відповідь')
            : tr('Чекаємо на суперника');
    if (scrim.status === 'reported')
        return scrim.my_turn
            ? tr('Підтвердьте рахунок')
            : tr('Рахунок на підтвердженні');
    if (scrim.status === 'finished') {
        if (!scrim.score) return tr('Зіграно');
        const diff =
            (scrim.score[0] - scrim.score[1]) *
            (scrim.home.id === scrim.my_clan_id ? 1 : -1);
        return diff > 0
            ? tr('Перемога')
            : diff < 0
              ? tr('Поразка')
              : tr('Нічия');
    }
    return scrim.started ? tr('Внесіть рахунок') : tr('Домовлено');
};

function Side({ side, right = false }: { side: ScrimSide; right?: boolean }) {
    return (
        <a
            href={`/clans/${side.slug}`}
            className={cn(
                'flex min-w-0 flex-1 items-center gap-2',
                right && 'flex-row-reverse text-right',
            )}
        >
            <ClanLogo clan={side} size="sm" />
            <span className="min-w-0">
                <span className="block text-xs text-white/50">{side.tag}</span>
                <span className="block truncate text-sm font-semibold text-white">
                    {side.name}
                </span>
            </span>
        </a>
    );
}

/** Один скрім: сторони, час чи рахунок і лише ті дії, що доречні зараз. */
function ScrimRow({ scrim, base }: { scrim: Scrim; base: string }) {
    const [form, setForm] = useState<'time' | 'score' | null>(null);
    const [time, setTime] = useState('');
    const [score, setScore] = useState({ home: '', away: '' });
    const act = (action: string, data: Record<string, string> = {}) =>
        router.post(`${base}/matches/${scrim.id}/${action}`, data, {
            preserveScroll: true,
            onSuccess: () => setForm(null),
        });
    const open = scrim.status === 'pending' || scrim.status === 'accepted';
    const won =
        scrim.status === 'finished' && scrim.score
            ? (scrim.score[0] - scrim.score[1]) *
              (scrim.home.id === scrim.my_clan_id ? 1 : -1)
            : 0;

    return (
        <li className="gc-solid space-y-3 rounded-2xl p-3.5">
            <div className="flex items-center gap-3">
                <Side side={scrim.home} />
                <span className="shrink-0 text-center">
                    {scrim.score ? (
                        <span className="font-display text-xl font-semibold text-white tabular-nums">
                            {scrim.score[0]}:{scrim.score[1]}
                        </span>
                    ) : (
                        <span className="text-sm font-semibold text-white/40">
                            vs
                        </span>
                    )}
                </span>
                <Side side={scrim.away} right />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span
                    className={cn(
                        'rounded-chip px-2 py-0.5 font-semibold',
                        scrim.my_turn
                            ? 'bg-amber-400/20 text-amber-400'
                            : won > 0
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : won < 0
                                ? 'bg-red-500/15 text-red-400'
                                : 'bg-white/10 text-white/70',
                    )}
                >
                    {scrimStatus(scrim)}
                </span>
                <span className="inline-flex items-center gap-1 text-white/60">
                    <CalendarClock className="size-3.5" aria-hidden />
                    {eventTime(scrim.starts_at)}
                </span>
                {scrim.note && (
                    <span className="min-w-0 text-white/60">{scrim.note}</span>
                )}
            </div>
            {scrim.can_manage && scrim.status !== 'finished' && (
                <div className="flex flex-wrap gap-2">
                    {scrim.status === 'pending' && scrim.my_turn && (
                        <>
                            <button
                                type="button"
                                onClick={() => act('accept')}
                                className={main}
                            >
                                {tr('Погодитись')}
                            </button>
                            <button
                                type="button"
                                onClick={() => act('decline')}
                                className={ghost}
                            >
                                {tr('Відмовитись')}
                            </button>
                        </>
                    )}
                    {scrim.status === 'reported' && scrim.my_turn && (
                        <>
                            <button
                                type="button"
                                onClick={() => act('confirm')}
                                className={main}
                            >
                                {tr('Підтвердити рахунок')}
                            </button>
                            <button
                                type="button"
                                onClick={() => act('dispute')}
                                className={ghost}
                            >
                                {tr('Рахунок не той')}
                            </button>
                        </>
                    )}
                    {scrim.status === 'accepted' && scrim.started && (
                        <button
                            type="button"
                            onClick={() =>
                                setForm(form === 'score' ? null : 'score')
                            }
                            className={main}
                        >
                            {tr('Внести рахунок')}
                        </button>
                    )}
                    {open && (
                        <button
                            type="button"
                            onClick={() =>
                                setForm(form === 'time' ? null : 'time')
                            }
                            className={ghost}
                        >
                            {tr('Інший час')}
                        </button>
                    )}
                    {open && !(scrim.status === 'pending' && scrim.my_turn) && (
                        <button
                            type="button"
                            onClick={() =>
                                confirm(tr('Скасувати скрім?')) && act('cancel')
                            }
                            className={ghost}
                        >
                            {tr('Скасувати')}
                        </button>
                    )}
                </div>
            )}
            {form === 'time' && (
                <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        act('reschedule', { starts_at: zoned(time) });
                    }}
                >
                    <label className="block min-w-52 flex-1 text-xs text-white/50">
                        {tr('Новий час')}
                        <input
                            type="datetime-local"
                            required
                            value={time}
                            onChange={(e) => setTime(e.target.value)}
                            className={cn(input, 'mt-1')}
                        />
                        <ZoneNote at={time} />
                    </label>
                    <button type="submit" className={main}>
                        {tr('Запропонувати')}
                    </button>
                </form>
            )}
            {form === 'score' && (
                <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        act('report', {
                            score_home: score.home,
                            score_away: score.away,
                        });
                    }}
                >
                    {(['home', 'away'] as const).map((key) => (
                        <label
                            key={key}
                            className="block w-24 text-xs text-white/50"
                        >
                            {scrim[key].tag}
                            <input
                                type="number"
                                min={0}
                                max={999}
                                required
                                value={score[key]}
                                onChange={(e) =>
                                    setScore({
                                        ...score,
                                        [key]: e.target.value,
                                    })
                                }
                                className={cn(input, 'mt-1')}
                            />
                        </label>
                    ))}
                    <button type="submit" className={main}>
                        {tr('Надіслати')}
                    </button>
                </form>
            )}
        </li>
    );
}

/** Вкладка «Скріми»: підсумок ігор, форма пропозиції й список. */
export function ScrimsTab({
    board,
    base,
}: {
    board: ScrimBoard;
    base: string;
}) {
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [data, setData] = useState({ tag: '', starts_at: '', note: '' });
    const [busy, setBusy] = useState(false);
    const { wins, draws, losses } = board.record;
    const total = wins + draws + losses;

    return (
        <div className="space-y-3.5" data-scrims>
            {total > 0 && (
                <div className="gc-solid flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl p-3.5 text-sm">
                    <span className="font-semibold text-white">
                        {tr('Зіграно скрімів: {n}', { n: total })}
                    </span>
                    <span className="text-emerald-400">
                        {tr('Перемог: {n}', { n: wins })}
                    </span>
                    <span className="text-white/60">
                        {tr('Нічиїх: {n}', { n: draws })}
                    </span>
                    <span className="text-red-400">
                        {tr('Поразок: {n}', { n: losses })}
                    </span>
                </div>
            )}
            {board.can_manage && (
                <form
                    className="gc-solid space-y-3 rounded-2xl p-3.5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.post(
                            `${base}/matches`,
                            { ...data, starts_at: zoned(data.starts_at) },
                            {
                                preserveScroll: true,
                                onStart: () => setBusy(true),
                                onFinish: () => setBusy(false),
                                onError: (err) => setErrors(err),
                                onSuccess: () => {
                                    setErrors({});
                                    setData({
                                        tag: '',
                                        starts_at: '',
                                        note: '',
                                    });
                                },
                            },
                        );
                    }}
                >
                    <div>
                        <h2 className="text-sm font-semibold text-white">
                            {tr('Запропонувати скрім')}
                        </h2>
                        <p className="mt-0.5 text-xs text-white/50">
                            {tr(
                                'Тренувальний матч: суперник погоджується або пропонує інший час. На рейтинг ліги не впливає.',
                            )}
                        </p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[130px_220px_1fr_auto] sm:items-end">
                        <label className="block text-xs text-white/50">
                            {tr('Тег суперника')}
                            <input
                                required
                                maxLength={6}
                                value={data.tag}
                                onChange={(e) =>
                                    setData({ ...data, tag: e.target.value })
                                }
                                className={cn(input, 'mt-1 uppercase')}
                            />
                        </label>
                        <label className="block text-xs text-white/50">
                            {tr('Час')}
                            <input
                                type="datetime-local"
                                required
                                value={data.starts_at}
                                onChange={(e) =>
                                    setData({
                                        ...data,
                                        starts_at: e.target.value,
                                    })
                                }
                                className={cn(input, 'mt-1')}
                            />
                        </label>
                        <label className="block text-xs text-white/50">
                            {tr('Нотатка: карта, формат')}
                            <input
                                maxLength={200}
                                value={data.note}
                                onChange={(e) =>
                                    setData({ ...data, note: e.target.value })
                                }
                                className={cn(input, 'mt-1')}
                            />
                        </label>
                        <button type="submit" disabled={busy} className={main}>
                            <Plus className="size-4" aria-hidden />
                            {tr('Запропонувати')}
                        </button>
                    </div>
                    {(errors.tag ?? errors.starts_at ?? errors.note) && (
                        <p role="alert" className="text-xs text-red-400">
                            {errors.tag ?? errors.starts_at ?? errors.note}
                        </p>
                    )}
                </form>
            )}
            {board.items.length === 0 ? (
                <EmptyState
                    icon={Swords}
                    title={tr('Скрімів ще немає')}
                    text={
                        board.can_manage
                            ? tr(
                                  'Знайдіть суперника свого рівня й запропонуйте час.',
                              )
                            : tr(
                                  'Тут з’являться тренувальні матчі, про які домовляться керівники клану.',
                              )
                    }
                />
            ) : (
                <ul className="grid gap-3 lg:grid-cols-2">
                    {board.items.map((s) => (
                        <ScrimRow key={s.id} scrim={s} base={base} />
                    ))}
                </ul>
            )}
        </div>
    );
}
