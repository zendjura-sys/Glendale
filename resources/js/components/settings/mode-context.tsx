import { router } from '@inertiajs/react';
import { Lightbulb, Link2, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Rule = {
    id?: string;
    when: 'game' | 'time';
    mode: string;
    days: number[];
    from: string;
    to: string;
};
type State = {
    presets: { id: string; name: string }[];
    choice: { mode: string };
    context: { mode: string; name: string; source: string };
    rules: Rule[];
    device_modes: Record<string, string>;
    devices: Record<string, string>;
    hint: { mode: string; name: string; covers: string[] } | null;
    look: { on: boolean; current: { theme: string; motion: boolean } };
    import: { mode: string; name: string; modules: string[] } | null;
};

const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

/**
 * Група 1 у «Мій GameCon»: режим за обставинами (у грі / в години), свій режим для телефона,
 * годинника й ПК, підказка кращого пресета, «тема — частина режиму», поділитися набором посиланням.
 */
export function ModeContextSettings() {
    const [state, setState] = useState<State | null>(null);
    const [rules, setRules] = useState<Rule[]>([]);
    const [copied, setCopied] = useState(false);
    const importCode =
        typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('import')
            : null;

    const load = (s: State) => {
        setState(s);
        setRules(s.rules);
    };
    useEffect(() => {
        void api<State>(
            'GET',
            `/settings/sections${importCode ? `?import=${encodeURIComponent(importCode)}` : ''}`,
        ).then(load, () => undefined);
    }, [importCode]);
    if (!state) return null;

    const modes = [
        ...state.presets,
        ...(state.choice.mode === 'custom' ||
        Object.values(state.device_modes).includes('custom')
            ? [{ id: 'custom', name: tr('Мій GameCon') }]
            : []),
    ];
    const send = (
        method: 'PUT' | 'POST',
        path: string,
        body: Record<string, unknown>,
    ) =>
        api<State>(method, path, body).then(
            (s) => {
                load(s);
                router.reload({ only: ['auth'] });
            },
            () => undefined,
        );
    const dirty = JSON.stringify(rules) !== JSON.stringify(state.rules);
    const select =
        'rounded-lg bg-foreground/[0.06] px-2 py-1.5 text-sm outline-none';

    return (
        <div className="grid gap-4">
            {state.import && importCode && (
                <div className="rounded-2xl bg-primary/10 p-4 ring-1 ring-primary/30">
                    <p className="text-sm font-semibold">
                        {tr('Вам поділилися режимом: {name}', {
                            name: state.import.name,
                        })}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        {state.import.modules.join(' · ')}
                    </p>
                    <button
                        type="button"
                        className="gc-primary-btn mt-3"
                        onClick={() =>
                            void send('POST', '/settings/sections/import', {
                                code: importCode,
                            }).then(() =>
                                router.visit('/settings/navigation', {
                                    preserveScroll: true,
                                }),
                            )
                        }
                    >
                        {tr('Застосувати цей режим')}
                    </button>
                </div>
            )}

            {state.hint && (
                <div className="flex items-start gap-3 rounded-2xl bg-amber-400/10 p-4 ring-1 ring-amber-400/30">
                    <Lightbulb className="mt-0.5 size-5 shrink-0 text-amber-400" />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                            {tr('Схоже, вам більше підійде режим «{name}»', {
                                name: state.hint.name,
                            })}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {tr('У ньому вже є: {list}', {
                                list: state.hint.covers.join(', '),
                            })}
                        </p>
                        <button
                            type="button"
                            className="gc-primary-btn mt-2"
                            onClick={() =>
                                void send('POST', '/settings/sections/switch', {
                                    mode: state.hint!.mode,
                                })
                            }
                        >
                            {tr('Перейти на «{name}»', {
                                name: state.hint.name,
                            })}
                        </button>
                    </div>
                    <button
                        type="button"
                        aria-label={tr('Не зараз')}
                        onClick={() =>
                            void send(
                                'POST',
                                '/settings/sections/hint/dismiss',
                                {},
                            )
                        }
                        className="text-muted-foreground hover:text-foreground"
                    >
                        <X className="size-4" />
                    </button>
                </div>
            )}

            <section>
                <h3 className="text-sm font-semibold">
                    {tr('Режим за обставинами')}
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    {tr(
                        'Перше правило, що підходить, вмикає свій режим. Перемкнути вручну з доку можна завжди — на 3 години.',
                    )}
                </p>
                <div className="mt-3 grid gap-2">
                    {rules.map((rule, i) => {
                        const set = (patch: Partial<Rule>) =>
                            setRules(
                                rules.map((r, j) =>
                                    j === i ? { ...r, ...patch } : r,
                                ),
                            );
                        return (
                            <div
                                key={i}
                                className="flex flex-wrap items-center gap-2 rounded-xl bg-foreground/[0.04] p-2.5"
                            >
                                <select
                                    aria-label={tr('Умова')}
                                    className={select}
                                    value={rule.when}
                                    onChange={(e) =>
                                        set({
                                            when: e.target
                                                .value as Rule['when'],
                                        })
                                    }
                                >
                                    <option value="game">
                                        {tr('Коли я в грі')}
                                    </option>
                                    <option value="time">
                                        {tr('У години')}
                                    </option>
                                </select>
                                {rule.when === 'time' && (
                                    <>
                                        <input
                                            type="time"
                                            className={select}
                                            value={rule.from}
                                            onChange={(e) =>
                                                set({ from: e.target.value })
                                            }
                                            aria-label={tr('З')}
                                        />
                                        –
                                        <input
                                            type="time"
                                            className={select}
                                            value={rule.to}
                                            onChange={(e) =>
                                                set({ to: e.target.value })
                                            }
                                            aria-label={tr('До')}
                                        />
                                        <span className="flex gap-0.5">
                                            {DAYS.map((d, k) => {
                                                const on = rule.days.includes(
                                                    k + 1,
                                                );
                                                return (
                                                    <button
                                                        key={d}
                                                        type="button"
                                                        aria-pressed={on}
                                                        onClick={() =>
                                                            set({
                                                                days: on
                                                                    ? rule.days.filter(
                                                                          (x) =>
                                                                              x !==
                                                                              k +
                                                                                  1,
                                                                      )
                                                                    : [
                                                                          ...rule.days,
                                                                          k + 1,
                                                                      ].sort(
                                                                          (
                                                                              a,
                                                                              b,
                                                                          ) =>
                                                                              a -
                                                                              b,
                                                                      ),
                                                            })
                                                        }
                                                        className={cn(
                                                            'size-7 rounded-md text-[11px]',
                                                            on
                                                                ? 'bg-primary text-primary-foreground'
                                                                : 'bg-foreground/[0.06] text-muted-foreground',
                                                        )}
                                                    >
                                                        {tr(d)}
                                                    </button>
                                                );
                                            })}
                                        </span>
                                    </>
                                )}
                                <span className="text-xs text-muted-foreground">
                                    →
                                </span>
                                <select
                                    aria-label={tr('Режим')}
                                    className={select}
                                    value={rule.mode}
                                    onChange={(e) =>
                                        set({ mode: e.target.value })
                                    }
                                >
                                    {modes.map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.name}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    aria-label={tr('Прибрати правило')}
                                    onClick={() =>
                                        setRules(
                                            rules.filter((_, j) => j !== i),
                                        )
                                    }
                                    className="ml-auto text-muted-foreground hover:text-foreground"
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            </div>
                        );
                    })}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                    {rules.length < 6 && (
                        <>
                            <button
                                type="button"
                                className="gc-ghost-btn"
                                onClick={() =>
                                    setRules([
                                        ...rules,
                                        {
                                            when: 'game',
                                            mode:
                                                modes.find(
                                                    (m) => m.id === 'gamer',
                                                )?.id ?? modes[0].id,
                                            days: [1, 2, 3, 4, 5, 6, 7],
                                            from: '09:00',
                                            to: '18:00',
                                        },
                                    ])
                                }
                            >
                                <Plus className="size-4" /> {tr('У грі')}
                            </button>
                            <button
                                type="button"
                                className="gc-ghost-btn"
                                onClick={() =>
                                    setRules([
                                        ...rules,
                                        {
                                            when: 'time',
                                            mode:
                                                modes.find(
                                                    (m) => m.id === 'minimal',
                                                )?.id ?? modes[0].id,
                                            days: [1, 2, 3, 4, 5],
                                            from: '09:00',
                                            to: '18:00',
                                        },
                                    ])
                                }
                            >
                                <Plus className="size-4" /> {tr('У години')}
                            </button>
                        </>
                    )}
                    {dirty && (
                        <button
                            type="button"
                            className="gc-primary-btn ml-auto"
                            onClick={() =>
                                void send('PUT', '/settings/sections/rules', {
                                    rules,
                                })
                            }
                        >
                            {tr('Зберегти правила')}
                        </button>
                    )}
                </div>
            </section>

            <section>
                <h3 className="text-sm font-semibold">
                    {tr('Свій режим для пристрою')}
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    {tr(
                        'Наприклад, на годиннику — лише чати й пульс. Без вибору — як усюди.',
                    )}
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {Object.entries(state.devices).map(([key, name]) => (
                        <label
                            key={key}
                            className="flex items-center gap-2 rounded-xl bg-foreground/[0.04] p-2.5 text-sm"
                        >
                            <span className="flex-1">{tr(name)}</span>
                            <select
                                className={select}
                                value={state.device_modes[key] ?? ''}
                                onChange={(e) =>
                                    void send(
                                        'PUT',
                                        '/settings/sections/devices',
                                        {
                                            ...state.device_modes,
                                            [key]: e.target.value || null,
                                        },
                                    )
                                }
                            >
                                <option value="">{tr('Як усюди')}</option>
                                {modes.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {m.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ))}
                </div>
            </section>

            <label className="flex items-center gap-3 rounded-xl bg-foreground/[0.04] p-3 text-sm">
                <input
                    type="checkbox"
                    className="gc-switch"
                    checked={state.look.on}
                    onChange={(e) =>
                        void send('PUT', '/settings/sections/look', {
                            on: e.target.checked,
                        })
                    }
                />
                <span className="flex-1">
                    {tr('Тема й анімації — частина режиму')}
                    <span className="block text-xs text-muted-foreground">
                        {tr('«Кіноман» темніший, «Мінімал» без анімацій.')}
                    </span>
                </span>
            </label>

            <button
                type="button"
                className="gc-ghost-btn justify-self-start"
                onClick={() =>
                    void api<{ url: string }>(
                        'GET',
                        '/settings/sections/share',
                    ).then((r) => {
                        void navigator.clipboard.writeText(r.url);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 2000);
                    })
                }
            >
                <Link2 className="size-4" />
                {copied
                    ? tr('Посилання скопійовано')
                    : tr('Поділитися режимом посиланням')}
            </button>
        </div>
    );
}
