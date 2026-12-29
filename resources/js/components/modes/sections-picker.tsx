import { Check, Plus } from 'lucide-react';
import { LayoutGroup } from 'motion/react';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ModeCard } from '@/components/modes/mode-card';
import { OwnView } from '@/components/modes/own-view';
import type { OwnPlugin } from '@/components/modes/own-view';
import { tr } from '@/lib/i18n';
import { CORE_MODULES, FEATURE_LABELS } from '@/lib/modes';
import type { NetworkMode } from '@/lib/modes';
import type { SectionsChoice } from '@/lib/own-view';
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

export type { SectionsChoice };

/**
 * «Мій GameCon»: готовий режим (плюс додаткові розділи поверх) або повністю свій вигляд.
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
    ownPlugins,
    after,
}: {
    modes: NetworkMode[];
    goals: NetworkGoal[];
    value: SectionsChoice;
    onChange: (value: SectionsChoice) => void;
    moduleNames: Record<string, string>;
    compact?: boolean;
    layoutId: string;
    ownPlugins?: OwnPlugin[];
    /** Блок одразу під готовими режимами (шлях новачка). */
    after?: ReactNode;
}) {
    const [tab, setTab] = useState<'presets' | 'custom'>(
        value.mode === 'custom' ? 'custom' : 'presets',
    );
    const features = FEATURE_LABELS();
    const allModules = Object.keys(moduleNames);

    // Що вже дає готовий режим — у «Додаткових» це позначено «вже є».
    const base = useMemo(() => {
        const mode = modes.find((m) => m.id === value.mode);

        return {
            modules: mode?.modules ?? [],
            features: Object.entries(mode?.features ?? {})
                .filter(([, on]) => on)
                .map(([key]) => key),
        };
    }, [value.mode, modes]);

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
                className="inline-flex w-fit rounded-full bg-white/[0.06] p-1"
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
                            if (key === 'custom') {
                                onChange({ ...value, mode: 'custom' });
                            } else if (value.mode === 'custom') {
                                onChange({ ...value, mode: modes[0].id });
                            }
                        }}
                        className={cn(
                            'h-9 rounded-full px-4 text-sm font-semibold transition-colors',
                            tab === key
                                ? 'gc-on'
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
                        {modes.map((mode, i) => (
                            <div
                                key={mode.id}
                                className={cn(
                                    after && i > 0 && 'max-sm:order-2',
                                )}
                            >
                                <ModeCard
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
                            </div>
                        ))}
                        {/* На телефоні — одразу під першим режимом, інакше його не видно. */}
                        {after && (
                            <div className="max-sm:order-1 sm:col-span-full">
                                {after}
                            </div>
                        )}
                    </div>
                </LayoutGroup>
            ) : (
                <OwnView
                    goals={goals}
                    value={value}
                    onChange={onChange}
                    moduleNames={moduleNames}
                    plugins={ownPlugins}
                />
            )}

            {tab === 'presets' && extraOptions.some((opt) => !opt.included) && (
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
            )}
        </div>
    );
}
