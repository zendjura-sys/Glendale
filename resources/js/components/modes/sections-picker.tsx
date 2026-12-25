import { Check, Plus, Sparkles } from 'lucide-react';
import { LayoutGroup } from 'motion/react';
import { useMemo, useState } from 'react';
import { ModeCard } from '@/components/modes/mode-card';
import { tr } from '@/lib/i18n';
import { CORE_MODULES, FEATURE_LABELS, MODE_ICONS } from '@/lib/modes';
import type { NetworkMode } from '@/lib/modes';
import { cn } from '@/lib/utils';

/** Ціль «Для чого тобі GameCon?» (як NetworkModes::goals() на сервері). */
export type NetworkGoal = {
    id: string;
    name: string;
    description: string;
    icon: string;
    modules: string[];
    features: string[];
};

/** Вибір людини: режим (пресет чи «custom»), цілі й додаткові функції. */
export type SectionsChoice = { mode: string; goals: string[]; extra: string[] };

/** Залежності розділів (сім’я → чати й події) — як NetworkModes::DEPENDS. */
const SECTION_DEPENDS: Record<string, string[]> = {
    families: ['messages', 'events'],
    clans: ['messages'],
    party: ['messages', 'people'],
    communities: ['messages'],
    discussions: ['communities'],
};

function withDeps(modules: string[]): string[] {
    const out = [...modules];
    for (let i = 0; i < out.length; i++) {
        for (const dep of SECTION_DEPENDS[out[i]] ?? []) {
            if (!out.includes(dep)) out.push(dep);
        }
    }

    return out;
}

/**
 * «Мій GameCon»: готовий режим або свій набір із цілей, плюс додаткові функції поверх будь-якого
 * з них. Розділи-залежності (сім’я → чати й голос) показуються як «додано автоматично».
 * Спільний для кроку після реєстрації й налаштувань.
 */
export function SectionsPicker({
    modes,
    goals,
    value,
    onChange,
    moduleNames,
    compact = false,
    layoutId,
}: {
    modes: NetworkMode[];
    goals: NetworkGoal[];
    value: SectionsChoice;
    onChange: (value: SectionsChoice) => void;
    moduleNames: Record<string, string>;
    compact?: boolean;
    layoutId: string;
}) {
    const [tab, setTab] = useState<'presets' | 'custom'>(
        value.mode === 'custom' ? 'custom' : 'presets',
    );
    const features = FEATURE_LABELS();
    const allModules = Object.keys(moduleNames);

    // Що вже дає основа (пресет чи цілі) — щоб у «Додаткових» це було позначено «вже є».
    const base = useMemo(() => {
        if (value.mode === 'custom') {
            const picked = goals.filter((g) => value.goals.includes(g.id));
            const mods = withDeps(picked.flatMap((g) => g.modules));
            const feats = picked.flatMap((g) => g.features);

            return { modules: mods, features: feats };
        }
        const mode = modes.find((m) => m.id === value.mode);

        return {
            modules: mode?.modules ?? [],
            features: Object.entries(mode?.features ?? {})
                .filter(([, on]) => on)
                .map(([key]) => key),
        };
    }, [value.mode, value.goals, goals, modes]);

    // Розділи, що увімкнулись самі як залежності обраних цілей.
    const autoAdded = useMemo(() => {
        if (value.mode !== 'custom') return [];
        const direct = goals
            .filter((g) => value.goals.includes(g.id))
            .flatMap((g) => g.modules);

        return base.modules.filter((m) => !direct.includes(m));
    }, [base.modules, goals, value.goals, value.mode]);

    const toggleGoal = (id: string) => {
        const next = value.goals.includes(id)
            ? value.goals.filter((g) => g !== id)
            : [...value.goals, id];
        onChange({ ...value, mode: 'custom', goals: next });
    };

    const toggleExtra = (key: string) => {
        const next = value.extra.includes(key)
            ? value.extra.filter((k) => k !== key)
            : [...value.extra, key];
        onChange({ ...value, extra: next });
    };

    const extraOptions = [
        ...allModules
            .filter((key) => !CORE_MODULES.includes(key))
            .map((key) => ({
                key,
                label: moduleNames[key] ?? key,
                included: base.modules.includes(key),
            })),
        ...Object.entries(features).map(([key, label]) => ({
            key: `feature:${key}`,
            label,
            included: base.features.includes(key),
        })),
    ];

    return (
        <div className="grid gap-5">
            <div
                role="tablist"
                aria-label={tr('Як обрати')}
                className="mx-auto inline-flex rounded-full bg-white/[0.06] p-1"
            >
                {(
                    [
                        ['presets', tr('Готові режими')],
                        ['custom', tr('Зібрати свій')],
                    ] as const
                ).map(([key, label]) => (
                    <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={tab === key}
                        onClick={() => {
                            setTab(key);
                            if (key === 'custom' && value.goals.length > 0) {
                                onChange({ ...value, mode: 'custom' });
                            }
                        }}
                        className={cn(
                            'h-9 rounded-full px-4 text-sm font-semibold transition-colors',
                            tab === key
                                ? 'bg-primary text-white'
                                : 'text-white/65 hover:text-white',
                        )}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {tab === 'presets' ? (
                <LayoutGroup>
                    <div
                        role="radiogroup"
                        aria-label={tr('Режим соцмережі')}
                        className={cn(
                            'grid gap-2.5 sm:grid-cols-2',
                            !compact && 'lg:grid-cols-3',
                        )}
                    >
                        {modes.map((mode) => (
                            <ModeCard
                                key={mode.id}
                                mode={mode}
                                compact={compact}
                                active={value.mode === mode.id}
                                onSelect={() =>
                                    onChange({ ...value, mode: mode.id })
                                }
                                moduleNames={moduleNames}
                                allModules={allModules}
                                layoutId={layoutId}
                            />
                        ))}
                    </div>
                </LayoutGroup>
            ) : (
                <div className="grid gap-3">
                    <p className="text-center text-sm text-white/60">
                        {tr(
                            'Для чого вам GameCon? Оберіть одне чи кілька — потрібне до них додасться саме.',
                        )}
                    </p>
                    <div
                        role="group"
                        aria-label={tr('Цілі')}
                        className="grid gap-2.5 sm:grid-cols-2"
                    >
                        {goals.map((goal) => {
                            const on = value.goals.includes(goal.id);
                            const Icon =
                                MODE_ICONS[goal.icon] ?? MODE_ICONS.layers;

                            return (
                                <button
                                    key={goal.id}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => toggleGoal(goal.id)}
                                    className={cn(
                                        'flex items-start gap-3 rounded-2xl p-4 text-left ring-1 transition-colors',
                                        on
                                            ? 'bg-primary/15 ring-primary'
                                            : 'gc-solid ring-transparent hover:ring-white/20',
                                    )}
                                >
                                    <Icon
                                        className={cn(
                                            'mt-0.5 size-5 shrink-0',
                                            on
                                                ? 'text-primary'
                                                : 'text-white/60',
                                        )}
                                    />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[15px] font-semibold text-white">
                                            {tr(goal.name)}
                                        </span>
                                        <span className="block text-xs leading-relaxed text-white/55">
                                            {tr(goal.description)}
                                        </span>
                                    </span>
                                    <span
                                        className={cn(
                                            'grid size-5 shrink-0 place-items-center rounded-full ring-1',
                                            on
                                                ? 'bg-primary text-white ring-primary'
                                                : 'ring-white/25',
                                        )}
                                    >
                                        {on && <Check className="size-3.5" />}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {autoAdded.length > 0 && (
                        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-white/55">
                            <Sparkles className="size-3.5 text-primary" />
                            {tr('Додано автоматично')}:{' '}
                            {autoAdded
                                .map((k) => moduleNames[k] ?? k)
                                .join(', ')}
                        </p>
                    )}
                </div>
            )}

            <details className="group rounded-2xl bg-white/[0.04] p-4">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-white">
                    <Plus className="size-4 text-primary transition-transform group-open:rotate-45" />
                    {tr('Додаткові функції')}
                    {value.extra.length > 0 && (
                        <span className="rounded-full bg-primary/20 px-2 text-xs text-primary">
                            {value.extra.length}
                        </span>
                    )}
                    <span className="w-full pl-6 text-xs font-normal text-white/45 sm:ml-auto sm:w-auto sm:pl-0">
                        {tr('працюють разом з обраним режимом')}
                    </span>
                </summary>
                <div className="mt-3 flex flex-wrap gap-2">
                    {extraOptions.map((opt) => {
                        const on =
                            opt.included || value.extra.includes(opt.key);

                        return (
                            <button
                                key={opt.key}
                                type="button"
                                aria-pressed={on}
                                disabled={opt.included}
                                onClick={() => toggleExtra(opt.key)}
                                title={
                                    opt.included
                                        ? tr('Уже є в обраному режимі')
                                        : undefined
                                }
                                className={cn(
                                    'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm ring-1 transition-colors',
                                    opt.included
                                        ? 'cursor-default text-white/40 ring-white/10'
                                        : on
                                          ? 'bg-primary/20 text-white ring-primary'
                                          : 'text-white/75 ring-white/15 hover:text-white',
                                )}
                            >
                                {on && <Check className="size-3.5" />}
                                {opt.label}
                            </button>
                        );
                    })}
                </div>
            </details>
        </div>
    );
}
