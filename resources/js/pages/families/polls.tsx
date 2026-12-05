import { router, useForm } from '@inertiajs/react';
import { Check, Lock, Plus, Trash2, Vote } from 'lucide-react';
import { useState } from 'react';
import { FamilyShell } from '@/components/families/family-shell';
import {
    Empty,
    Modal,
    Panel,
    Segmented,
    btnGhost,
    btnPrimary,
    kyivDateTime,
} from '@/components/families/ui';
import { inputClass } from '@/components/servers/server-form';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { FamilyShellProps } from '@/types';

type PollOption = {
    label: string;
    member_id: number | null;
    count: number | null;
    voters: string[];
};

type Poll = {
    id: number;
    kind: 'decision' | 'election';
    question: string;
    secret: boolean;
    quorum: number;
    min_rank: number;
    ends_at: string;
    open: boolean;
    author: string | null;
    my_vote: number | null;
    can_vote: boolean;
    voted: number;
    eligible: number;
    quorum_met: boolean;
    winner: number | null;
    summary: string | null;
    options: PollOption[];
};

type Props = FamilyShellProps & {
    polls: Poll[];
    candidates: { id: number; name: string; rank: number }[];
};

/** Сім’я → Голосування: рішення й вибори з кворумом, таємні чи відкриті. */
export default function FamilyPolls(props: Props) {
    const { polls, can } = props;
    const [creating, setCreating] = useState(false);
    const base = `/f/${props.family.slug}`;
    const open = polls.filter((p) => p.open);
    const done = polls.filter((p) => !p.open);

    return (
        <FamilyShell {...props} title={tr('Голосування')}>
            <Panel
                title={tr('Голосування')}
                icon={Vote}
                actions={
                    can['polls.manage'] && (
                        <button
                            type="button"
                            onClick={() => setCreating(true)}
                            className={btnPrimary}
                        >
                            <Plus className="size-4" />
                            {tr('Нове голосування')}
                        </button>
                    )
                }
            >
                <p className="text-xs text-white/50">
                    {tr(
                        'Рішення й вибори сім’ї. Підсумок дійсний, якщо проголосувала потрібна частка учасників (кворум); він з’являється в чаті сім’ї.',
                    )}
                </p>
            </Panel>
            {polls.length === 0 && (
                <Panel>
                    <Empty icon={Vote} text={tr('Голосувань ще не було')} />
                </Panel>
            )}
            {open.map((poll) => (
                <PollCard key={poll.id} poll={poll} base={base} can={can} />
            ))}
            {done.length > 0 && (
                <h3 className="px-1 pt-2 text-xs font-semibold tracking-wide text-white/45 uppercase">
                    {tr('Завершені')}
                </h3>
            )}
            {done.map((poll) => (
                <PollCard key={poll.id} poll={poll} base={base} can={can} />
            ))}
            {creating && (
                <CreatePoll
                    base={base}
                    candidates={props.candidates}
                    rankTitles={props.family.rank_titles}
                    onClose={() => setCreating(false)}
                />
            )}
        </FamilyShell>
    );
}

function PollCard({
    poll,
    base,
    can,
}: {
    poll: Poll;
    base: string;
    can: FamilyShellProps['can'];
}) {
    const [busy, setBusy] = useState(false);
    const total = Math.max(1, poll.voted);
    const vote = (option: number) => {
        setBusy(true);
        router.post(
            `${base}/polls/${poll.id}/vote`,
            { option },
            { preserveScroll: true, onFinish: () => setBusy(false) },
        );
    };

    return (
        <Panel
            title={poll.question}
            icon={poll.secret ? Lock : Vote}
            tone={poll.open ? 'text-[var(--gc-accent)]' : 'text-white/40'}
            actions={
                poll.open &&
                can['polls.manage'] && (
                    <button
                        type="button"
                        onClick={() =>
                            confirm(tr('Завершити голосування зараз?')) &&
                            router.post(
                                `${base}/polls/${poll.id}/close`,
                                {},
                                { preserveScroll: true },
                            )
                        }
                        className="text-xs font-medium text-white/50 hover:text-white"
                    >
                        {tr('Завершити')}
                    </button>
                )
            }
        >
            <p className="mb-3 text-xs text-white/50">
                {[
                    poll.kind === 'election' ? tr('Вибори') : tr('Рішення'),
                    poll.secret ? tr('таємне') : tr('відкрите'),
                    tr('кворум {n}%', { n: poll.quorum }),
                    tr('проголосували {a} з {b}', {
                        a: poll.voted,
                        b: poll.eligible,
                    }),
                    poll.open
                        ? tr('до {t}', { t: kyivDateTime(poll.ends_at) })
                        : null,
                ]
                    .filter(Boolean)
                    .join(' · ')}
            </p>
            <div className="space-y-2" data-poll={poll.id}>
                {poll.options.map((option, i) => {
                    const share =
                        option.count === null
                            ? 0
                            : (option.count / total) * 100;
                    const mine = poll.my_vote === i;
                    const winner = poll.winner === i;

                    return (
                        <button
                            key={i}
                            type="button"
                            disabled={!poll.can_vote || busy}
                            onClick={() => vote(i)}
                            aria-pressed={mine}
                            className={cn(
                                'relative block w-full overflow-hidden rounded-xl px-3 py-2.5 text-left text-sm transition',
                                mine
                                    ? 'bg-primary/20 text-white'
                                    : 'bg-white/[0.04] text-white/80',
                                poll.can_vote && 'hover:bg-white/[0.08]',
                                winner && 'ring-1 ring-emerald-400/60',
                            )}
                        >
                            {option.count !== null && (
                                <span
                                    aria-hidden
                                    className="absolute inset-y-0 left-0 bg-white/[0.06]"
                                    style={{ width: `${share}%` }}
                                />
                            )}
                            <span className="relative flex items-center gap-2">
                                {mine && (
                                    <Check className="size-4 text-primary" />
                                )}
                                <span className="min-w-0 flex-1 truncate">
                                    {option.label}
                                </span>
                                {option.count !== null && (
                                    <span className="text-xs text-white/55 tabular-nums">
                                        {option.count}
                                    </span>
                                )}
                            </span>
                            {option.voters.length > 0 && (
                                <span className="relative mt-1 block truncate text-[11px] text-white/40">
                                    {option.voters.join(', ')}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            {poll.open && poll.secret && (
                <p className="mt-2 text-[11px] text-white/40">
                    {tr(
                        'Таємне голосування: хто за що голосував, не видно нікому; підсумок — після завершення.',
                    )}
                </p>
            )}
            {poll.open && !poll.can_vote && (
                <p className="mt-2 text-[11px] text-white/40">
                    {tr('Голосують учасники з рангу {n}.', {
                        n: poll.min_rank,
                    })}
                </p>
            )}
            {poll.summary && (
                <p
                    className={cn(
                        'mt-3 rounded-xl px-3 py-2 text-sm',
                        poll.winner !== null
                            ? 'bg-emerald-500/10 text-emerald-200'
                            : 'bg-white/[0.04] text-white/70',
                    )}
                >
                    {tr(poll.summary)}
                </p>
            )}
            {!poll.open && poll.kind === 'election' && poll.winner !== null && (
                <p className="mt-2 text-[11px] text-white/40">
                    {tr(
                        'Вибори лише фіксують підсумок: лідерство передає лідер у розділі «Учасники».',
                    )}
                </p>
            )}
        </Panel>
    );
}

function CreatePoll({
    base,
    candidates,
    rankTitles,
    onClose,
}: {
    base: string;
    candidates: Props['candidates'];
    rankTitles: Record<string, string>;
    onClose: () => void;
}) {
    const form = useForm({
        kind: 'decision' as 'decision' | 'election',
        question: '',
        options: ['', ''],
        candidates: [] as number[],
        secret: false,
        quorum: 50,
        min_rank: 1,
        hours: 48,
    });
    const error = Object.values(form.errors)[0];

    return (
        <Modal
            open
            onClose={onClose}
            title={tr('Нове голосування')}
            footer={
                <button
                    type="button"
                    disabled={form.processing || !form.data.question.trim()}
                    onClick={() =>
                        form.post(`${base}/polls`, {
                            preserveScroll: true,
                            onSuccess: onClose,
                        })
                    }
                    className={btnPrimary}
                >
                    {tr('Почати голосування')}
                </button>
            }
        >
            <div className="space-y-3">
                <Segmented
                    value={form.data.kind}
                    onChange={(kind) => form.setData('kind', kind)}
                    options={[
                        { value: 'decision', label: tr('Рішення') },
                        { value: 'election', label: tr('Вибори') },
                    ]}
                />
                <input
                    value={form.data.question}
                    onChange={(e) => form.setData('question', e.target.value)}
                    placeholder={
                        form.data.kind === 'election'
                            ? tr('Наприклад: новий заступник лідера')
                            : tr('Наприклад: купуємо автосалон за казну?')
                    }
                    maxLength={200}
                    className={inputClass}
                    aria-label={tr('Питання')}
                />
                {form.data.kind === 'decision' ? (
                    <div className="space-y-2">
                        {form.data.options.map((option, i) => (
                            <div key={i} className="flex gap-2">
                                <input
                                    value={option}
                                    onChange={(e) =>
                                        form.setData(
                                            'options',
                                            form.data.options.map((o, n) =>
                                                n === i ? e.target.value : o,
                                            ),
                                        )
                                    }
                                    placeholder={tr('Варіант {n}', {
                                        n: i + 1,
                                    })}
                                    maxLength={80}
                                    className={inputClass}
                                />
                                {form.data.options.length > 2 && (
                                    <button
                                        type="button"
                                        aria-label={tr('Прибрати варіант')}
                                        onClick={() =>
                                            form.setData(
                                                'options',
                                                form.data.options.filter(
                                                    (_, n) => n !== i,
                                                ),
                                            )
                                        }
                                        className={btnGhost}
                                    >
                                        <Trash2 className="size-4" />
                                    </button>
                                )}
                            </div>
                        ))}
                        {form.data.options.length < 10 && (
                            <button
                                type="button"
                                onClick={() =>
                                    form.setData('options', [
                                        ...form.data.options,
                                        '',
                                    ])
                                }
                                className="text-xs font-medium text-primary"
                            >
                                {tr('+ варіант')}
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="max-h-56 space-y-1 overflow-y-auto">
                        <p className="text-xs text-white/50">
                            {tr('Кандидати (від двох)')}
                        </p>
                        {candidates.map((c) => {
                            const on = form.data.candidates.includes(c.id);

                            return (
                                <label
                                    key={c.id}
                                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-white/80 hover:bg-white/[0.05]"
                                >
                                    <input
                                        type="checkbox"
                                        checked={on}
                                        onChange={() =>
                                            form.setData(
                                                'candidates',
                                                on
                                                    ? form.data.candidates.filter(
                                                          (id) => id !== c.id,
                                                      )
                                                    : [
                                                          ...form.data
                                                              .candidates,
                                                          c.id,
                                                      ].slice(0, 10),
                                            )
                                        }
                                    />
                                    <span className="flex-1 truncate">
                                        {c.name}
                                    </span>
                                    <span className="text-xs text-white/40">
                                        {rankTitles[String(c.rank)] ?? c.rank}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                )}
                <div className="grid grid-cols-3 gap-2 text-xs text-white/60">
                    <label className="space-y-1">
                        <span>{tr('Кворум')}</span>
                        <select
                            value={form.data.quorum}
                            onChange={(e) =>
                                form.setData('quorum', Number(e.target.value))
                            }
                            className="input-glass h-10 w-full rounded-xl px-2 text-sm text-white"
                        >
                            {[0, 25, 33, 50, 66, 75].map((n) => (
                                <option key={n} value={n}>
                                    {n === 0 ? tr('без кворуму') : `${n}%`}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span>{tr('Голосують з рангу')}</span>
                        <select
                            value={form.data.min_rank}
                            onChange={(e) =>
                                form.setData('min_rank', Number(e.target.value))
                            }
                            className="input-glass h-10 w-full rounded-xl px-2 text-sm text-white"
                        >
                            {Array.from({ length: 10 }, (_, i) => i + 1).map(
                                (n) => (
                                    <option key={n} value={n}>
                                        {n} · {rankTitles[String(n)] ?? ''}
                                    </option>
                                ),
                            )}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span>{tr('Триває')}</span>
                        <select
                            value={form.data.hours}
                            onChange={(e) =>
                                form.setData('hours', Number(e.target.value))
                            }
                            className="input-glass h-10 w-full rounded-xl px-2 text-sm text-white"
                        >
                            {[
                                [6, tr('6 годин')],
                                [24, tr('добу')],
                                [48, tr('2 дні')],
                                [72, tr('3 дні')],
                                [168, tr('тиждень')],
                            ].map(([h, label]) => (
                                <option key={h} value={h}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
                <label className="flex items-center gap-2 text-sm text-white/75">
                    <input
                        type="checkbox"
                        checked={form.data.secret}
                        onChange={(e) =>
                            form.setData('secret', e.target.checked)
                        }
                    />
                    {tr('Таємне голосування')}
                </label>
                {error && <p className="text-sm text-red-400">{error}</p>}
            </div>
        </Modal>
    );
}
