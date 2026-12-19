import { router } from '@inertiajs/react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { NetworkGoal } from '@/components/modes/sections-picker';
import { tr } from '@/lib/i18n';
import { FEATURE_LABELS, MODE_ICONS } from '@/lib/modes';
import { cn } from '@/lib/utils';

/**
 * Адмінка → Режими → «Цілі для „Зібрати свій“»: з чого людина складає свій GameCon. Кожна ціль —
 * назва, опис, значок, розділи й функції. Залежності (сім’я → чати) сервер додає сам.
 */
export function GoalsEditor({
    goals,
    modules,
    features,
    icons,
}: {
    goals: NetworkGoal[];
    modules: { key: string; name: string; core: boolean }[];
    features: string[];
    icons: string[];
}) {
    const [saved, setSaved] = useState(goals);
    const [data, setData] = useState(goals);
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState('');
    const featureLabels = FEATURE_LABELS();
    const dirty = JSON.stringify(data) !== JSON.stringify(saved);

    const patch = (id: string, change: Partial<NetworkGoal>) =>
        setData((list) =>
            list.map((g) => (g.id === id ? { ...g, ...change } : g)),
        );
    const toggle = (list: string[], key: string) =>
        list.includes(key) ? list.filter((k) => k !== key) : [...list, key];

    const add = () => {
        let n = data.length + 1;
        while (data.some((g) => g.id === `goal-${n}`)) n++;
        setData([
            ...data,
            {
                id: `goal-${n}`,
                name: tr('Нова ціль'),
                description: '',
                icon: 'layers',
                modules: [],
                features: [],
            },
        ]);
    };

    const save = () => {
        setProcessing(true);
        router.put(
            '/admin/modes/goals',
            { goals: data },
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    const fresh = (
                        page.props as unknown as { goals: NetworkGoal[] }
                    ).goals;
                    setSaved(fresh);
                    setData(fresh);
                    setError('');
                },
                onError: (bag) => setError(Object.values(bag)[0] ?? ''),
                onFinish: () => setProcessing(false),
            },
        );
    };

    const reset = () => {
        if (!window.confirm(tr('Повернути типові цілі?'))) return;
        router.post(
            '/admin/modes/goals/reset',
            {},
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    const fresh = (
                        page.props as unknown as { goals: NetworkGoal[] }
                    ).goals;
                    setSaved(fresh);
                    setData(fresh);
                },
            },
        );
    };

    return (
        <section className="gc-solid mt-6 rounded-2xl p-5">
            <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                    <h2 className="text-base font-semibold text-white">
                        {tr('Цілі для «Зібрати свій»')}
                    </h2>
                    <p className="text-sm text-white/55">
                        {tr(
                            'З цих цілей людина складає свій GameCon. Потрібне до розділів (чати, події) додається саме.',
                        )}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={reset}
                    className="inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm text-white/70 hover:text-white"
                >
                    <RotateCcw className="size-4" /> {tr('Типові')}
                </button>
                <button
                    type="button"
                    onClick={add}
                    className="inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm text-white/70 hover:text-white"
                >
                    <Plus className="size-4" /> {tr('Нова ціль')}
                </button>
            </div>

            {error && (
                <p className="mt-3 rounded-xl bg-red-400/10 px-4 py-2 text-sm text-red-400">
                    {error}
                </p>
            )}

            <div className="mt-4 grid gap-3">
                {data.map((goal) => {
                    const Icon = MODE_ICONS[goal.icon] ?? MODE_ICONS.layers;

                    return (
                        <details
                            key={goal.id}
                            className="rounded-xl bg-white/[0.04] p-3"
                        >
                            <summary className="flex cursor-pointer list-none items-center gap-3">
                                <Icon className="size-5 text-primary" />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold text-white">
                                        {goal.name}
                                    </span>
                                    <span className="block truncate text-xs text-white/50">
                                        {goal.modules
                                            .map(
                                                (k) =>
                                                    modules.find(
                                                        (m) => m.key === k,
                                                    )?.name ?? k,
                                            )
                                            .join(', ')}
                                    </span>
                                </span>
                            </summary>
                            <div className="mt-3 grid gap-3">
                                <div className="grid gap-2 sm:grid-cols-[1fr_160px]">
                                    <input
                                        value={goal.name}
                                        maxLength={40}
                                        aria-label={tr('Назва')}
                                        onChange={(e) =>
                                            patch(goal.id, {
                                                name: e.target.value,
                                            })
                                        }
                                        className="h-10 rounded-xl bg-white/[0.06] px-3 text-sm text-white"
                                    />
                                    <select
                                        value={goal.icon}
                                        aria-label={tr('Значок')}
                                        onChange={(e) =>
                                            patch(goal.id, {
                                                icon: e.target.value,
                                            })
                                        }
                                        className="h-10 rounded-xl bg-white/[0.06] px-3 text-sm text-white"
                                    >
                                        {icons.map((icon) => (
                                            <option key={icon} value={icon}>
                                                {icon}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <input
                                    value={goal.description}
                                    maxLength={200}
                                    aria-label={tr('Опис')}
                                    placeholder={tr('Опис')}
                                    onChange={(e) =>
                                        patch(goal.id, {
                                            description: e.target.value,
                                        })
                                    }
                                    className="h-10 rounded-xl bg-white/[0.06] px-3 text-sm text-white"
                                />
                                <div className="flex flex-wrap gap-1.5">
                                    {modules
                                        .filter((m) => !m.core)
                                        .map((m) => (
                                            <Chip
                                                key={m.key}
                                                on={goal.modules.includes(
                                                    m.key,
                                                )}
                                                onClick={() =>
                                                    patch(goal.id, {
                                                        modules: toggle(
                                                            goal.modules,
                                                            m.key,
                                                        ),
                                                    })
                                                }
                                            >
                                                {m.name}
                                            </Chip>
                                        ))}
                                    {features.map((f) => (
                                        <Chip
                                            key={f}
                                            on={goal.features.includes(f)}
                                            onClick={() =>
                                                patch(goal.id, {
                                                    features: toggle(
                                                        goal.features,
                                                        f,
                                                    ),
                                                })
                                            }
                                        >
                                            {featureLabels[f] ?? f}
                                        </Chip>
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setData(
                                            data.filter(
                                                (g) => g.id !== goal.id,
                                            ),
                                        )
                                    }
                                    className="inline-flex h-9 w-fit items-center gap-2 rounded-xl px-3 text-sm text-red-400 hover:bg-red-400/10"
                                >
                                    <Trash2 className="size-4" />{' '}
                                    {tr('Видалити ціль')}
                                </button>
                            </div>
                        </details>
                    );
                })}
            </div>

            {dirty && (
                <div className="mt-4 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={() => setData(saved)}
                        className="h-10 rounded-xl px-4 text-sm text-white/70 hover:text-white"
                    >
                        {tr('Скасувати')}
                    </button>
                    <button
                        type="button"
                        disabled={processing}
                        onClick={save}
                        className="btn-glow h-10 rounded-xl px-4 text-sm font-semibold"
                    >
                        {tr('Зберегти цілі')}
                    </button>
                </div>
            )}
        </section>
    );
}

function Chip({
    on,
    onClick,
    children,
}: {
    on: boolean;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            aria-pressed={on}
            onClick={onClick}
            className={cn(
                'h-8 rounded-full px-3 text-xs ring-1 transition-colors',
                on
                    ? 'bg-primary/20 text-white ring-primary'
                    : 'text-white/65 ring-white/15 hover:text-white',
            )}
        >
            {children}
        </button>
    );
}
