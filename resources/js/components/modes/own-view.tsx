import { Toggle } from '@/components/gc/admin';
import { GcSegmented } from '@/components/gc/gc-segmented';
import { tr } from '@/lib/i18n';
import { CORE_MODULES, FEATURE_LABELS, MODE_ICONS } from '@/lib/modes';
import { neededBy, ownKeys, toggleGoal, toggleOwn } from '@/lib/own-view';
import type { SectionsChoice } from '@/lib/own-view';
import { cn } from '@/lib/utils';
import type { NetworkGoal } from '@/components/modes/sections-picker';

export type OwnPlugin = { key: string; name: string; description: string };

const GROUPS: [() => string, string[]][] = [
    [
        () => tr('Люди й розмови'),
        [
            'messages',
            'people',
            'phone',
            'communities',
            'discussions',
            'events',
            'feature:stories',
        ],
    ],
    [
        () => tr('Ігри'),
        [
            'games',
            'servers',
            'families',
            'clans',
            'party',
            'quests',
            'feature:playing',
        ],
    ],
    [
        () => tr('Дивитися, слухати, читати'),
        ['music', 'cinema', 'photos', 'moments', 'articles', 'feature:live'],
    ],
];

/** «Зібрати свій»: швидкі набори зверху, далі — кожен розділ окремим перемикачем, дрібниці й вигляд. */
export function OwnView({
    goals,
    value,
    onChange,
    moduleNames,
    plugins = [],
}: {
    goals: NetworkGoal[];
    value: SectionsChoice;
    onChange: (value: SectionsChoice) => void;
    moduleNames: Record<string, string>;
    plugins?: OwnPlugin[];
}) {
    const features = FEATURE_LABELS();
    const label = (key: string) =>
        key.startsWith('feature:')
            ? features[key.slice(8)]
            : tr(moduleNames[key] ?? key);
    const all = [
        ...Object.keys(moduleNames).filter(
            (key) => !CORE_MODULES.includes(key),
        ),
        ...Object.keys(features).map((key) => `feature:${key}`),
    ];
    const known = GROUPS.flatMap(([, keys]) => keys);
    const groups: [string, string[]][] = [
        ...GROUPS.map(([name, keys]): [string, string[]] => [
            name(),
            keys.filter((key) => all.includes(key)),
        ]),
        [tr('Інше'), all.filter((key) => !known.includes(key))],
    ];
    const shown = ownKeys(value, goals);
    const hidden = value.hidden ?? [];
    const look = value.look ?? { theme: 'auto' as const, motion: true };

    return (
        <div className="grid gap-6">
            <section>
                <h3 className="text-[15px] font-semibold">
                    {tr('Почніть із того, що любите')}
                </h3>
                <div
                    role="group"
                    aria-label={tr('Цілі')}
                    className="mt-3 flex flex-wrap gap-2"
                >
                    {goals.map((goal) => {
                        const on = value.goals.includes(goal.id);
                        const Icon = MODE_ICONS[goal.icon] ?? MODE_ICONS.layers;

                        return (
                            <button
                                key={goal.id}
                                type="button"
                                aria-pressed={on}
                                title={tr(goal.description)}
                                onClick={() =>
                                    onChange(toggleGoal(goal.id, value, goals))
                                }
                                className={cn(
                                    'inline-flex min-h-11 items-center gap-2 rounded-control px-4 text-sm font-semibold transition-colors',
                                    on
                                        ? 'gc-on'
                                        : 'gc-solid hover:bg-[var(--gc-l3)]',
                                )}
                            >
                                <Icon className="size-4 shrink-0" />
                                {tr(goal.name)}
                            </button>
                        );
                    })}
                </div>
            </section>

            {groups
                .filter(([, keys]) => keys.length > 0)
                .map(([name, keys]) => (
                    <Rows key={name} title={name}>
                        {keys.map((key) => {
                            const needed = neededBy(key, value, goals);
                            const on = shown.includes(key);

                            return (
                                <Row
                                    key={key}
                                    name={label(key)}
                                    note={
                                        on && needed.length > 0
                                            ? tr('Потрібне для: {list}', {
                                                  list: needed
                                                      .map(label)
                                                      .join(', '),
                                              })
                                            : undefined
                                    }
                                    on={on}
                                    locked={on && needed.length > 0}
                                    onChange={(next) =>
                                        onChange(
                                            toggleOwn(key, next, value, goals),
                                        )
                                    }
                                />
                            );
                        })}
                    </Rows>
                ))}

            {plugins.length > 0 && (
                <Rows title={tr('Дрібниці в лобі й профілі')}>
                    {plugins.map((plugin) => {
                        const key = `plugin:${plugin.key}`;

                        return (
                            <Row
                                key={key}
                                name={tr(plugin.name)}
                                on={!hidden.includes(key)}
                                onChange={(next) =>
                                    onChange(toggleOwn(key, next, value, goals))
                                }
                            />
                        );
                    })}
                </Rows>
            )}

            <Rows title={tr('Вигляд')}>
                <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 px-4 py-2">
                    <span className="text-sm">{tr('Тема')}</span>
                    <GcSegmented
                        className="w-full sm:w-72"
                        value={look.theme}
                        onChange={(theme) =>
                            onChange({
                                ...value,
                                mode: 'custom',
                                look: {
                                    ...look,
                                    theme: theme as typeof look.theme,
                                },
                            })
                        }
                        options={[
                            { key: 'auto', label: tr('Як у системі') },
                            { key: 'light', label: tr('Світла') },
                            { key: 'dark', label: tr('Темна') },
                        ]}
                    />
                </div>
                <Row
                    name={tr('Анімації')}
                    on={look.motion}
                    onChange={(motion) =>
                        onChange({
                            ...value,
                            mode: 'custom',
                            look: { ...look, motion },
                        })
                    }
                />
            </Rows>
        </div>
    );
}

function Rows({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    return (
        <section>
            <h3 className="text-[15px] font-semibold">{title}</h3>
            <div className="gc-solid mt-3 grid gap-x-6 rounded-2xl py-1.5 sm:grid-cols-2">
                {children}
            </div>
        </section>
    );
}

function Row({
    name,
    note,
    on,
    locked = false,
    onChange,
}: {
    name: string;
    note?: string;
    on: boolean;
    locked?: boolean;
    onChange: (on: boolean) => void;
}) {
    return (
        <label
            className={cn(
                'flex min-h-12 items-center gap-3 px-4 py-1.5',
                locked ? 'cursor-default' : 'cursor-pointer',
            )}
        >
            <span className="min-w-0 flex-1">
                <span className="block text-sm">{name}</span>
                {note && (
                    <span className="block text-xs text-[var(--gc-text-2)]">
                        {note}
                    </span>
                )}
            </span>
            <Toggle
                checked={on}
                disabled={locked}
                onChange={onChange}
                label={name}
            />
        </label>
    );
}
