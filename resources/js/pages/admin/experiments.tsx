import { Head, router } from '@inertiajs/react';
import { Play, Plus, Split, Square, Trash2, Trophy } from 'lucide-react';
import { useState } from 'react';
import { StackedTable } from '@/components/admin/stacked-table';
import { PageHeader } from '@/components/gc/admin';
import { EmptyState } from '@/components/gc/widget';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Option = { key: string; label: string };
type Slot = {
    key: string;
    label: string;
    hint: string;
    kind: 'mode' | 'fixed' | 'text';
    variants: Option[];
};
type Stat = {
    key: string;
    label: string;
    users: number;
    d1: number | null;
    d7: number | null;
    d1_base: number;
    d7_base: number;
};
type Item = {
    id: number;
    slot: string;
    name: string;
    status: 'draft' | 'running' | 'finished';
    winner: string | null;
    started_at: string | null;
    ended_at: string | null;
    variants: { key: string; label: string; value?: string | null }[];
    stats: Stat[];
};

const STATUS = {
    draft: ['Чернетка', 'bg-white/[0.06] text-white/60'],
    running: ['Іде', 'bg-emerald-500/15 text-emerald-300'],
    finished: ['Завершено', 'bg-white/[0.06] text-white/50'],
} as const;

const pct = (v: number | null) => (v === null ? '—' : `${v}%`);

function NewExperiment({ slots, modes }: { slots: Slot[]; modes: Option[] }) {
    const [slotKey, setSlotKey] = useState(slots[0]?.key ?? '');
    const slot = slots.find((s) => s.key === slotKey);
    const [name, setName] = useState('');
    const [picked, setPicked] = useState<string[]>([]);
    const [texts, setTexts] = useState<string[]>(['', '']);
    const options = slot?.kind === 'mode' ? modes : (slot?.variants ?? []);

    const submit = () => {
        const variants =
            slot?.kind === 'text'
                ? texts.map((value, i) => ({ key: String(i), value }))
                : (slot?.kind === 'fixed'
                      ? options.map((o) => o.key)
                      : picked
                  ).map((key) => ({ key }));
        router.post(
            '/admin/experiments',
            { slot: slotKey, name, variants },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setName('');
                    setPicked([]);
                    setTexts(['', '']);
                },
            },
        );
    };

    return (
        <section className="gc-solid space-y-3 rounded-2xl p-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Plus className="size-4 text-primary" />
                {tr('Новий тест')}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm text-white/70">
                    {tr('Що перевіряємо')}
                    <select
                        value={slotKey}
                        onChange={(e) => {
                            setSlotKey(e.target.value);
                            setPicked([]);
                        }}
                        className="rounded-xl bg-black/30 px-3 py-2 text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                    >
                        {slots.map((s) => (
                            <option key={s.key} value={s.key}>
                                {tr(s.label)}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="grid gap-1 text-sm text-white/70">
                    {tr('Назва тесту')}
                    <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={tr('Напр.: Геймер проти Класики')}
                        className="rounded-xl bg-black/30 px-3 py-2 text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                    />
                </label>
            </div>
            {slot && <p className="text-xs text-white/45">{tr(slot.hint)}</p>}

            {slot?.kind === 'mode' && (
                <div className="flex flex-wrap gap-1.5">
                    {options.map((o) => {
                        const on = picked.includes(o.key);
                        return (
                            <button
                                key={o.key}
                                type="button"
                                aria-pressed={on}
                                disabled={!on && picked.length >= 4}
                                onClick={() =>
                                    setPicked((p) =>
                                        on
                                            ? p.filter((k) => k !== o.key)
                                            : [...p, o.key],
                                    )
                                }
                                className={cn(
                                    'min-h-9 rounded-control px-3 text-sm disabled:opacity-40',
                                    on
                                        ? 'bg-primary/25 text-white'
                                        : 'bg-white/[0.05] text-white/60',
                                )}
                            >
                                {tr(o.label)}
                            </button>
                        );
                    })}
                </div>
            )}
            {slot?.kind === 'fixed' && (
                <p className="text-sm text-white/60">
                    {options.map((o) => tr(o.label)).join(' · ')}
                </p>
            )}
            {slot?.kind === 'text' && (
                <div className="grid gap-2">
                    {texts.map((value, i) => (
                        <input
                            key={i}
                            value={value}
                            maxLength={120}
                            onChange={(e) =>
                                setTexts((t) =>
                                    t.map((x, j) =>
                                        j === i ? e.target.value : x,
                                    ),
                                )
                            }
                            placeholder={tr('Текст варіанта {n}', {
                                n: String.fromCharCode(65 + i),
                            })}
                            className="rounded-xl bg-black/30 px-3 py-2 text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                        />
                    ))}
                    {texts.length < 4 && (
                        <button
                            type="button"
                            onClick={() => setTexts((t) => [...t, ''])}
                            className="justify-self-start text-sm text-white/60 hover:text-white"
                        >
                            {tr('+ ще варіант')}
                        </button>
                    )}
                </div>
            )}
            <button
                type="button"
                onClick={submit}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white"
            >
                {tr('Створити тест')}
            </button>
        </section>
    );
}

function ExperimentCard({ item, slot }: { item: Item; slot?: Slot }) {
    const [label, tone] = STATUS[item.status];
    const act = (action: 'start' | 'finish', winner?: string) =>
        router.put(
            `/admin/experiments/${item.id}/status`,
            { action, winner: winner ?? null },
            { preserveScroll: true },
        );
    const best = item.stats.reduce<Stat | null>(
        (top, s) =>
            s.d7 !== null && (top === null || (top.d7 ?? -1) < s.d7) ? s : top,
        null,
    );

    return (
        <li className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
                <Split className="size-4 text-primary" />
                <span className="font-semibold text-white">{item.name}</span>
                <span className="text-xs text-white/45">
                    {slot ? tr(slot.label) : item.slot}
                </span>
                <span className={cn('rounded-full px-2 py-0.5 text-xs', tone)}>
                    {tr(label)}
                </span>
                {item.started_at && (
                    <span className="text-xs text-white/40">
                        {tr('з {t}', { t: timeAgo(item.started_at) })}
                    </span>
                )}
                <div className="ml-auto flex gap-1">
                    {item.status === 'draft' && (
                        <>
                            <button
                                type="button"
                                onClick={() => act('start')}
                                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-emerald-300 hover:bg-white/[0.06]"
                            >
                                <Play className="size-4" />
                                {tr('Запустити')}
                            </button>
                            <button
                                type="button"
                                aria-label={tr('Видалити')}
                                onClick={() => {
                                    if (confirm(tr('Видалити тест?')))
                                        router.delete(
                                            `/admin/experiments/${item.id}`,
                                            { preserveScroll: true },
                                        );
                                }}
                                className="rounded-lg p-2.5 text-rose-300 hover:bg-rose-500/10"
                            >
                                <Trash2 className="size-4" />
                            </button>
                        </>
                    )}
                    {item.status === 'running' && (
                        <button
                            type="button"
                            onClick={() => {
                                if (
                                    confirm(
                                        tr(
                                            'Завершити без переможця? Усі повернуться до звичайного варіанта.',
                                        ),
                                    )
                                )
                                    act('finish');
                            }}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-white/70 hover:bg-white/[0.06]"
                        >
                            <Square className="size-4" />
                            {tr('Зупинити')}
                        </button>
                    )}
                </div>
            </div>

            <StackedTable>
                <table className="w-full min-w-[28rem] text-sm">
                    <thead>
                        <tr className="text-left text-xs text-white/45">
                            <th className="py-1 font-normal">
                                {tr('Варіант')}
                            </th>
                            <th className="py-1 font-normal">{tr('Людей')}</th>
                            <th className="py-1 font-normal">
                                {tr('Повернулись через день')}
                            </th>
                            <th className="py-1 font-normal">
                                {tr('Через тиждень')}
                            </th>
                            <th />
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                        {item.variants.map((v) => {
                            const s = item.stats.find((x) => x.key === v.key);
                            const win = item.winner === v.key;
                            return (
                                <tr key={v.key}>
                                    <td className="py-1.5 pr-2 text-white/85">
                                        <span className="flex items-center gap-1.5">
                                            {win && (
                                                <Trophy className="size-4 text-amber-300" />
                                            )}
                                            {v.value ? (
                                                <span>
                                                    <span className="text-white/45">
                                                        {tr(v.label)}:{' '}
                                                    </span>
                                                    «{v.value}»
                                                </span>
                                            ) : (
                                                tr(v.label)
                                            )}
                                        </span>
                                    </td>
                                    <td className="py-1.5 text-white/70 tabular-nums">
                                        {s?.users ?? 0}
                                    </td>
                                    <td className="py-1.5 text-white/70 tabular-nums">
                                        {pct(s?.d1 ?? null)}
                                        {s && s.d1_base > 0 && (
                                            <span className="text-white/35">
                                                {' '}
                                                / {s.d1_base}
                                            </span>
                                        )}
                                    </td>
                                    <td
                                        className={cn(
                                            'py-1.5 tabular-nums',
                                            best?.key === v.key
                                                ? 'text-emerald-300'
                                                : 'text-white/70',
                                        )}
                                    >
                                        {pct(s?.d7 ?? null)}
                                        {s && s.d7_base > 0 && (
                                            <span className="text-white/35">
                                                {' '}
                                                / {s.d7_base}
                                            </span>
                                        )}
                                    </td>
                                    <td className="py-1.5 text-right">
                                        {item.status === 'running' && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (
                                                        confirm(
                                                            tr(
                                                                'Обрати переможцем «{v}»? Його отримають усі учасники й нові люди.',
                                                                {
                                                                    v: tr(
                                                                        v.label,
                                                                    ),
                                                                },
                                                            ),
                                                        )
                                                    )
                                                        act('finish', v.key);
                                                }}
                                                className="min-h-9 rounded-lg px-2 text-xs text-amber-200 hover:bg-white/[0.06]"
                                            >
                                                {tr('Переможець')}
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </StackedTable>
        </li>
    );
}

/** Адмінка → A/B-тести новачків: варіанти пресета, тексту чи онбордингу й утримання за ними. */
export default function Experiments({
    slots,
    modes,
    experiments,
}: {
    slots: Slot[];
    modes: Option[];
    experiments: Item[];
}) {
    return (
        <>
            <Head title={tr('A/B-тести — Адмін-панель')} />
            <PageHeader
                title={tr('A/B-тести новачків')}
                description={tr(
                    'Нові люди після запуску тесту стабільно отримують один із варіантів. Порівнюйте, хто частіше повертається через день і тиждень, і обирайте переможця.',
                )}
            />
            <NewExperiment slots={slots} modes={modes} />
            <section className="gc-solid mt-4 rounded-2xl">
                {experiments.length === 0 ? (
                    <EmptyState icon={Split} title={tr('Тестів ще немає')} />
                ) : (
                    <ul className="divide-y divide-white/[0.06]">
                        {experiments.map((item) => (
                            <ExperimentCard
                                key={item.id}
                                item={item}
                                slot={slots.find((s) => s.key === item.slot)}
                            />
                        ))}
                    </ul>
                )}
            </section>
        </>
    );
}
