import { formatText } from '@/components/gc/inline-format';
import { Link, router, useForm } from '@inertiajs/react';
import {
    CalendarClock,
    ChevronLeft,
    ChevronRight,
    Check,
    Crown,
    Hand,
    Play,
    Plus,
    Repeat2,
    Square,
    Target,
    Trash2,
    Undo2,
    UserRound,
    UserRoundPlus,
    UsersRound,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { FamilyShell } from '@/components/families/family-shell';
import { Modal, Panel, btnGhost, btnPrimary } from '@/components/families/ui';
import { selectClass } from '@/components/gc/admin';
import { Field, inputClass } from '@/components/servers/server-form';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { FamilyShellProps, RosterEntry } from '@/types';

type Shift = {
    id: number;
    title: string;
    note: string | null;
    starts_at: string;
    ends_at: string;
    member: { id: number; display: string } | null;
    mine: boolean;
    checked_in_at?: string | null;
    checked_out_at?: string | null;
    can_check_in?: boolean;
    can_check_out?: boolean;
    partners: {
        id: number;
        member_id: number;
        display: string | null;
        status: 'pending' | 'approved';
        me: boolean;
        goal: { progress: number; done: boolean } | null;
    }[];
    partner: 'pending' | 'approved' | null;
    swap: {
        note: string | null;
        offer: { id: number; display: string } | null;
        can_offer: boolean;
        can_decide: boolean;
    } | null;
    can_swap: boolean;
    can_lead: boolean;
    can_join: boolean;
    goal: {
        label: string;
        count: number;
        progress: number;
        done: boolean;
        missed: boolean;
    } | null;
};

type Props = FamilyShellProps & {
    week: { offset: number; start: string };
    shifts: Shift[];
    roster: RosterEntry[];
    my_week: number;
    rules: { self_claim: boolean; week_limit: number; remind: boolean };
    goal_types: Record<string, string>;
    tiers: Record<string, string>;
};

const KYIV = 'Europe/Kyiv';
const time = (iso: string) =>
    new Date(iso).toLocaleTimeString('uk-UA', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: KYIV,
    });
const dayKey = (iso: string) =>
    new Date(iso).toLocaleDateString('en-CA', { timeZone: KYIV });

/** Сім’я → Зміни: тиждень по днях; вільні зміни можна взяти, свої — віддати. */
export default function Shifts(props: Props) {
    const {
        family,
        can,
        week,
        shifts,
        roster,
        my_week,
        rules,
        goal_types,
        tiers,
    } = props;
    const base = `/f/${family.slug}`;
    const manage = can['events.manage'];
    const [creating, setCreating] = useState(false);
    const form = useForm({
        title: '',
        note: '',
        starts_at: '',
        hours: '4',
        member_id: '',
        repeat_weeks: '1',
        goal_type: '',
        goal_tier: '',
        goal_count: '',
    });

    const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(`${week.start}T12:00:00`);
        d.setDate(d.getDate() + i);

        return d;
    });
    const today = new Date().toLocaleDateString('en-CA', { timeZone: KYIV });
    const post = (url: string, data: Record<string, unknown> = {}) =>
        router.post(url, data as never, { preserveScroll: true });

    return (
        <FamilyShell {...props} title={tr('Зміни')}>
            <div className="flex flex-wrap items-center gap-2">
                <Link
                    href={`${base}/shifts?week=${week.offset - 1}`}
                    preserveScroll
                    className={btnGhost}
                    aria-label={tr('Попередній тиждень')}
                >
                    <ChevronLeft className="size-4" />
                </Link>
                <h2 className="text-sm font-semibold tracking-tight text-white sm:text-base">
                    {days[0].toLocaleDateString('uk-UA', {
                        day: 'numeric',
                        month: 'long',
                    })}{' '}
                    —{' '}
                    {days[6].toLocaleDateString('uk-UA', {
                        day: 'numeric',
                        month: 'long',
                    })}
                </h2>
                <Link
                    href={`${base}/shifts?week=${week.offset + 1}`}
                    preserveScroll
                    className={btnGhost}
                    aria-label={tr('Наступний тиждень')}
                >
                    <ChevronRight className="size-4" />
                </Link>
                {week.offset !== 0 && (
                    <Link
                        href={`${base}/shifts`}
                        preserveScroll
                        className="text-sm font-medium text-primary hover:underline"
                    >
                        {tr('Цей тиждень')}
                    </Link>
                )}
                <span className="ml-auto text-sm text-white/55">
                    {rules.week_limit > 0
                        ? tr('Моїх змін цього тижня: {n} з {max}', {
                              n: my_week,
                              max: rules.week_limit,
                          })
                        : tr('Моїх змін цього тижня: {n}', { n: my_week })}
                </span>
                {manage && (
                    <button
                        type="button"
                        onClick={() => setCreating(true)}
                        className={btnPrimary}
                    >
                        <Plus className="size-4" />
                        {tr('Нова зміна')}
                    </button>
                )}
            </div>

            <div className="grid gap-2.5 min-[1920px]:grid-cols-7 sm:grid-cols-2 xl:grid-cols-4">
                {days.map((d) => {
                    const key = d.toLocaleDateString('en-CA');
                    const list = shifts.filter(
                        (s) => dayKey(s.starts_at) === key,
                    );

                    return (
                        <Panel
                            key={key}
                            className={cn(
                                'sm:min-h-28',
                                // На телефоні порожні дні не займають екран (крім сьогодні).
                                list.length === 0 &&
                                    key !== today &&
                                    'max-sm:hidden',
                                key === today && 'ring-2 ring-primary/60',
                            )}
                            title={
                                <span className="capitalize">
                                    {d.toLocaleDateString('uk-UA', {
                                        weekday: 'short',
                                    })}{' '}
                                    <span className="font-normal text-white/45">
                                        {d.getDate()}
                                    </span>
                                </span>
                            }
                        >
                            {list.length === 0 ? (
                                <p className="text-sm text-white/35">
                                    {tr('Змін немає')}
                                </p>
                            ) : (
                                <ul className="space-y-2">
                                    {list.map((s) => (
                                        <li
                                            key={s.id}
                                            className={cn(
                                                'rounded-xl p-2.5',
                                                s.mine
                                                    ? 'bg-primary/20'
                                                    : s.member
                                                      ? 'bg-white/[0.05]'
                                                      : 'bg-amber-500/10',
                                            )}
                                        >
                                            <p className="text-xs font-semibold text-white/60 tabular-nums">
                                                {time(s.starts_at)}–
                                                {time(s.ends_at)}
                                            </p>
                                            <p className="text-sm font-semibold break-words text-white">
                                                {s.title}
                                            </p>
                                            {s.note && (
                                                <p className="text-xs break-words text-white/50">
                                                    {formatText(s.note)}
                                                </p>
                                            )}
                                            {s.goal && (
                                                <div
                                                    className="mt-1.5 space-y-1"
                                                    data-shift-goal
                                                >
                                                    <p
                                                        className={cn(
                                                            'flex items-center gap-1 text-xs font-medium',
                                                            s.goal.done
                                                                ? 'text-emerald-300'
                                                                : s.goal.missed
                                                                  ? 'text-red-300'
                                                                  : 'text-white/70',
                                                        )}
                                                    >
                                                        <Target className="size-3.5 shrink-0" />
                                                        {tr(s.goal.label)} ·{' '}
                                                        {Math.min(
                                                            s.goal.progress,
                                                            s.goal.count,
                                                        )}
                                                        /{s.goal.count}
                                                    </p>
                                                    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                                                        <div
                                                            className={cn(
                                                                'h-full rounded-full',
                                                                s.goal.done
                                                                    ? 'bg-emerald-400'
                                                                    : 'bg-primary',
                                                            )}
                                                            style={{
                                                                width: `${Math.min(100, (s.goal.progress / s.goal.count) * 100)}%`,
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                            <p className="mt-1 flex items-center gap-1.5 text-xs text-white/70">
                                                {s.member ? (
                                                    <>
                                                        <Crown
                                                            className="size-3.5 text-amber-300"
                                                            aria-label={tr(
                                                                'Бригадир',
                                                            )}
                                                        />
                                                        {s.member.display}
                                                    </>
                                                ) : (
                                                    <>
                                                        <UserRound className="size-3.5" />
                                                        <span className="text-amber-300">
                                                            {tr('Вільна')}
                                                        </span>
                                                    </>
                                                )}
                                            </p>
                                            {s.partners.length > 0 && (
                                                <ul
                                                    className="mt-1 space-y-1"
                                                    data-shift-partners
                                                >
                                                    {s.partners.map((p) => (
                                                        <li
                                                            key={p.id}
                                                            className="flex items-center gap-1.5 text-xs text-white/70"
                                                        >
                                                            <UsersRound className="size-3.5 shrink-0" />
                                                            <span className="min-w-0 truncate">
                                                                {p.display}
                                                            </span>
                                                            {p.goal &&
                                                                s.goal && (
                                                                    <span
                                                                        className={cn(
                                                                            'ml-auto shrink-0 tabular-nums',
                                                                            p
                                                                                .goal
                                                                                .done
                                                                                ? 'text-emerald-300'
                                                                                : 'text-white/55',
                                                                        )}
                                                                    >
                                                                        {Math.min(
                                                                            p
                                                                                .goal
                                                                                .progress,
                                                                            s
                                                                                .goal
                                                                                .count,
                                                                        )}
                                                                        /
                                                                        {
                                                                            s
                                                                                .goal
                                                                                .count
                                                                        }
                                                                    </span>
                                                                )}
                                                            {p.status ===
                                                                'pending' && (
                                                                <span className="text-amber-300">
                                                                    {tr(
                                                                        'чекає',
                                                                    )}
                                                                </span>
                                                            )}
                                                            {s.can_lead &&
                                                                p.status ===
                                                                    'pending' && (
                                                                    <span className="ml-auto flex gap-1">
                                                                        <button
                                                                            type="button"
                                                                            aria-label={tr(
                                                                                'Взяти в напарники',
                                                                            )}
                                                                            onClick={() =>
                                                                                post(
                                                                                    `${base}/shifts/${s.id}/partners/${p.id}`,
                                                                                    {
                                                                                        accept: true,
                                                                                    },
                                                                                )
                                                                            }
                                                                            className="grid size-7 place-items-center rounded-lg bg-emerald-500/15 text-emerald-300"
                                                                        >
                                                                            <Check className="size-3.5" />
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            aria-label={tr(
                                                                                'Відхилити',
                                                                            )}
                                                                            onClick={() =>
                                                                                post(
                                                                                    `${base}/shifts/${s.id}/partners/${p.id}`,
                                                                                    {
                                                                                        accept: false,
                                                                                    },
                                                                                )
                                                                            }
                                                                            className="grid size-7 place-items-center rounded-lg bg-white/[0.06] text-white/70"
                                                                        >
                                                                            <X className="size-3.5" />
                                                                        </button>
                                                                    </span>
                                                                )}
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                            {s.swap && (
                                                <SwapBox
                                                    shift={s}
                                                    base={base}
                                                    post={post}
                                                />
                                            )}
                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                {!s.member &&
                                                    (rules.self_claim ||
                                                        manage) &&
                                                    new Date(s.ends_at) >
                                                        new Date() && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                post(
                                                                    `${base}/shifts/${s.id}/claim`,
                                                                )
                                                            }
                                                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300"
                                                        >
                                                            <Hand className="size-3.5" />
                                                            {tr('Взяти')}
                                                        </button>
                                                    )}
                                                {s.can_join && (
                                                    <button
                                                        type="button"
                                                        data-shift-join
                                                        onClick={() =>
                                                            post(
                                                                `${base}/shifts/${s.id}/join`,
                                                            )
                                                        }
                                                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary/15 px-2.5 text-xs font-semibold text-primary"
                                                    >
                                                        <UserRoundPlus className="size-3.5" />
                                                        {tr('В напарники')}
                                                    </button>
                                                )}
                                                {s.partner && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            post(
                                                                `${base}/shifts/${s.id}/leave`,
                                                            )
                                                        }
                                                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 text-xs font-medium text-white/75"
                                                    >
                                                        <Undo2 className="size-3.5" />
                                                        {s.partner === 'pending'
                                                            ? tr(
                                                                  'Скасувати заявку',
                                                              )
                                                            : tr(
                                                                  'Вийти зі зміни',
                                                              )}
                                                    </button>
                                                )}
                                                {s.can_check_in && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            post(
                                                                `${base}/shifts/${s.id}/check-in`,
                                                            )
                                                        }
                                                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 text-xs font-semibold text-emerald-200"
                                                    >
                                                        <Play className="size-3.5" />
                                                        {tr('Почав')}
                                                    </button>
                                                )}
                                                {s.can_check_out && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            post(
                                                                `${base}/shifts/${s.id}/check-out`,
                                                            )
                                                        }
                                                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 text-xs font-semibold text-amber-200"
                                                    >
                                                        <Square className="size-3.5" />
                                                        {tr('Закінчив')}
                                                    </button>
                                                )}
                                                {s.checked_out_at && (
                                                    <span className="inline-flex h-8 items-center text-xs text-white/50">
                                                        {tr(
                                                            'Відмічено: {from}–{to}',
                                                            {
                                                                from: new Date(
                                                                    s.checked_in_at ??
                                                                        s.starts_at,
                                                                ).toLocaleTimeString(
                                                                    LOCALE,
                                                                    {
                                                                        hour: '2-digit',
                                                                        minute: '2-digit',
                                                                    },
                                                                ),
                                                                to: new Date(
                                                                    s.checked_out_at,
                                                                ).toLocaleTimeString(
                                                                    LOCALE,
                                                                    {
                                                                        hour: '2-digit',
                                                                        minute: '2-digit',
                                                                    },
                                                                ),
                                                            },
                                                        )}
                                                    </span>
                                                )}
                                                {s.mine &&
                                                    new Date(s.starts_at) >
                                                        new Date() && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                post(
                                                                    `${base}/shifts/${s.id}/release`,
                                                                )
                                                            }
                                                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 text-xs font-medium text-white/75"
                                                        >
                                                            <Undo2 className="size-3.5" />
                                                            {tr('Віддати')}
                                                        </button>
                                                    )}
                                                {s.can_swap && (
                                                    <button
                                                        type="button"
                                                        data-shift-swap
                                                        onClick={() => {
                                                            const note =
                                                                window.prompt(
                                                                    tr(
                                                                        'Коротко: чому шукаєте заміну (необов’язково)',
                                                                    ),
                                                                );
                                                            if (note === null)
                                                                return;
                                                            post(
                                                                `${base}/shifts/${s.id}/swap`,
                                                                { note },
                                                            );
                                                        }}
                                                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-400/15 px-2.5 text-xs font-semibold text-amber-200"
                                                    >
                                                        <Repeat2 className="size-3.5" />
                                                        {tr('Шукаю заміну')}
                                                    </button>
                                                )}
                                                {manage && (
                                                    <>
                                                        <select
                                                            value={
                                                                s.member?.id ??
                                                                ''
                                                            }
                                                            onChange={(e) =>
                                                                post(
                                                                    `${base}/shifts/${s.id}/assign`,
                                                                    {
                                                                        member_id:
                                                                            e
                                                                                .target
                                                                                .value ||
                                                                            null,
                                                                    },
                                                                )
                                                            }
                                                            aria-label={tr(
                                                                'Призначити',
                                                            )}
                                                            className="input-glass h-9 min-w-0 flex-1 rounded-lg px-2 text-sm text-white"
                                                        >
                                                            <option value="">
                                                                {tr('Вільна')}
                                                            </option>
                                                            {roster.map((r) => (
                                                                <option
                                                                    key={r.id}
                                                                    value={r.id}
                                                                >
                                                                    {r.display}
                                                                </option>
                                                            ))}
                                                        </select>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                window.confirm(
                                                                    tr(
                                                                        'Видалити зміну?',
                                                                    ),
                                                                ) &&
                                                                router.delete(
                                                                    `${base}/shifts/${s.id}`,
                                                                    {
                                                                        preserveScroll: true,
                                                                    },
                                                                )
                                                            }
                                                            aria-label={tr(
                                                                'Видалити',
                                                            )}
                                                            className="grid size-8 place-items-center rounded-lg text-white/40 hover:bg-white/[0.06] hover:text-white"
                                                        >
                                                            <Trash2 className="size-3.5" />
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Panel>
                    );
                })}
            </div>

            <Modal
                open={creating}
                onClose={() => setCreating(false)}
                title={
                    <span className="flex items-center gap-2">
                        <CalendarClock className="size-5 text-[var(--gc-accent)]" />
                        {tr('Нова зміна')}
                    </span>
                }
                description={tr(
                    'Чергування на складі, патруль, набір — хто й коли. Без учасника зміна вільна: її може взяти будь-хто.',
                )}
            >
                <form
                    className="mt-4 space-y-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(`${base}/shifts`, {
                            preserveScroll: true,
                            onSuccess: () => {
                                setCreating(false);
                                form.reset();
                            },
                        });
                    }}
                >
                    <Field label={tr('Назва')} error={form.errors.title}>
                        <input
                            value={form.data.title}
                            onChange={(e) =>
                                form.setData('title', e.target.value)
                            }
                            maxLength={80}
                            placeholder={tr('Чергування на складі')}
                            className={inputClass}
                        />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field
                            label={tr('Початок (за Києвом)')}
                            error={form.errors.starts_at}
                        >
                            <input
                                type="datetime-local"
                                value={form.data.starts_at}
                                onChange={(e) =>
                                    form.setData('starts_at', e.target.value)
                                }
                                className={inputClass}
                            />
                        </Field>
                        <Field
                            label={tr('Тривалість, год')}
                            error={form.errors.hours}
                        >
                            <input
                                type="number"
                                min={0.5}
                                max={24}
                                step={0.5}
                                value={form.data.hours}
                                onChange={(e) =>
                                    form.setData('hours', e.target.value)
                                }
                                className={inputClass}
                            />
                        </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label={tr('Хто')} error={form.errors.member_id}>
                            <select
                                value={form.data.member_id}
                                onChange={(e) =>
                                    form.setData('member_id', e.target.value)
                                }
                                className={selectClass}
                            >
                                <option value="">{tr('Вільна зміна')}</option>
                                {roster.map((r) => (
                                    <option key={r.id} value={r.id}>
                                        {r.display}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field
                            label={tr('Повторити')}
                            error={form.errors.repeat_weeks}
                        >
                            <select
                                value={form.data.repeat_weeks}
                                onChange={(e) =>
                                    form.setData('repeat_weeks', e.target.value)
                                }
                                className={selectClass}
                            >
                                {[1, 2, 3, 4, 6, 8].map((n) => (
                                    <option key={n} value={n}>
                                        {n === 1
                                            ? tr('Лише раз')
                                            : tr('{n} тиж. поспіль', { n })}
                                    </option>
                                ))}
                            </select>
                        </Field>
                    </div>
                    <div
                        className="grid gap-3 sm:grid-cols-3"
                        data-shift-goal-form
                    >
                        <Field
                            label={tr('Завдання зміни')}
                            error={form.errors.goal_type}
                        >
                            <select
                                value={form.data.goal_type}
                                onChange={(e) =>
                                    form.setData('goal_type', e.target.value)
                                }
                                className={selectClass}
                            >
                                <option value="">{tr('Без завдання')}</option>
                                {Object.entries(goal_types).map(([k, v]) => (
                                    <option key={k} value={k}>
                                        {tr(v)}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        {form.data.goal_type === 'contract' && (
                            <Field
                                label={tr('Складність')}
                                error={form.errors.goal_tier}
                            >
                                <select
                                    value={form.data.goal_tier}
                                    onChange={(e) =>
                                        form.setData(
                                            'goal_tier',
                                            e.target.value,
                                        )
                                    }
                                    className={selectClass}
                                >
                                    <option value="">{tr('Будь-яка')}</option>
                                    {Object.entries(tiers).map(([k, v]) => (
                                        <option key={k} value={k}>
                                            {tr(v)}
                                        </option>
                                    ))}
                                </select>
                            </Field>
                        )}
                        {form.data.goal_type && (
                            <Field
                                label={tr('Скільки разів')}
                                error={form.errors.goal_count}
                            >
                                <input
                                    type="number"
                                    min={1}
                                    max={1000}
                                    value={form.data.goal_count}
                                    onChange={(e) =>
                                        form.setData(
                                            'goal_count',
                                            e.target.value,
                                        )
                                    }
                                    className={inputClass}
                                />
                            </Field>
                        )}
                    </div>
                    {form.data.goal_type && (
                        <p className="text-xs text-white/45">
                            {tr(
                                'Зараховується само: учасник подає звіт, офіцер схвалює — прогрес зміни росте. Рахуються звіти, подані під час зміни й до доби після неї.',
                            )}
                        </p>
                    )}
                    <Field label={tr('Примітка')} error={form.errors.note}>
                        <input
                            value={form.data.note}
                            onChange={(e) =>
                                form.setData('note', e.target.value)
                            }
                            maxLength={200}
                            placeholder={tr('Напр. ключі в сейфі №2')}
                            className={inputClass}
                        />
                    </Field>
                    <button
                        type="submit"
                        disabled={
                            form.processing ||
                            !form.data.title.trim() ||
                            !form.data.starts_at
                        }
                        className={cn(btnPrimary, 'w-full')}
                    >
                        {tr('Додати')}
                    </button>
                </form>
            </Modal>
        </FamilyShell>
    );
}

/** Обмін зміною: бригадир шукає заміну, хтось зголошується, керівництво підтверджує. */
function SwapBox({
    shift,
    base,
    post,
}: {
    shift: Shift;
    base: string;
    post: (url: string, data?: Record<string, unknown>) => void;
}) {
    const swap = shift.swap!;
    const url = `${base}/shifts/${shift.id}/swap`;

    return (
        <div
            data-shift-swap-box
            className="mt-2 rounded-xl bg-amber-400/10 px-2.5 py-2 text-xs text-amber-100"
        >
            <p className="flex items-center gap-1.5 font-semibold">
                <Repeat2 className="size-3.5" />
                {tr('Шукає заміну')}
                {swap.note ? (
                    <span className="font-normal text-amber-100/70">
                        · {formatText(swap.note)}
                    </span>
                ) : null}
            </p>
            {swap.offer && (
                <p className="mt-1 text-amber-100/80">
                    {tr('Підмінить: {name} — чекає підтвердження', {
                        name: swap.offer.display,
                    })}
                </p>
            )}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
                {swap.can_offer && (
                    <button
                        type="button"
                        onClick={() => post(`${url}/offer`)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 font-semibold text-emerald-300"
                    >
                        <Hand className="size-3.5" />
                        {tr('Підмінити')}
                    </button>
                )}
                {swap.can_decide && (
                    <>
                        <button
                            type="button"
                            onClick={() =>
                                post(`${url}/decide`, { accept: true })
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 font-semibold text-emerald-300"
                        >
                            <Check className="size-3.5" />
                            {tr('Підтвердити заміну')}
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                post(`${url}/decide`, { accept: false })
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-white/[0.06] px-2 text-white/75"
                        >
                            <X className="size-3.5" />
                            {tr('Відхилити')}
                        </button>
                    </>
                )}
                {(shift.mine || swap.can_decide) && (
                    <button
                        type="button"
                        onClick={() =>
                            router.delete(url, { preserveScroll: true })
                        }
                        className="inline-flex h-7 items-center rounded-lg px-2 text-white/55 hover:text-white"
                    >
                        {tr('Скасувати пошук')}
                    </button>
                )}
            </div>
        </div>
    );
}
