import { Head, router } from '@inertiajs/react';
import { useState } from 'react';
import { useCatalogFilter, PageHeader, Toggle } from '@/components/gc/admin';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';

type PluginItem = {
    key: string;
    group: string;
    name: string;
    description: string;
    enabled: boolean;
    rollout: number;
};

const STEPS = [5, 10, 25, 50, 100];

export default function AdminPlugins({ plugins }: { plugins: PluginItem[] }) {
    const { visible, toolbar } = useCatalogFilter(plugins);
    const [pending, setPending] = useState<string | null>(null);
    const groups = [...new Set(visible.map((item) => item.group))];

    const toggle = (plugin: PluginItem, enabled: boolean) => {
        setPending(plugin.key);
        router.patch(
            `/admin/plugins/${plugin.key}`,
            { enabled },
            { preserveScroll: true, onFinish: () => setPending(null) },
        );
    };

    const setRollout = (plugin: PluginItem, percent: number) => {
        setPending(plugin.key);
        router.put(
            `/admin/plugins/${plugin.key}/rollout`,
            { percent },
            { preserveScroll: true, onFinish: () => setPending(null) },
        );
    };

    return (
        <>
            <Head title={tr('Плагіни — Адмін-панель')} />
            <PageHeader
                title={tr('Плагіни')}
                description={tr(
                    'Інтегровані функції всередині сайту. Вони не з’являються в меню: меню складають модулі. Вимкнений плагін ховає свою дію. Нову функцію можна вмикати поступово: 5% → 50% → усім (персонал бачить завжди).',
                )}
            />

            {toolbar}
            <div className="space-y-8">
                {groups.map((group) => (
                    <section key={group}>
                        <h2 className="mb-3 font-display text-sm font-semibold text-white/90">
                            {tr(group)}
                        </h2>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {visible
                                .filter((item) => item.group === group)
                                .map((plugin) => (
                                    <div
                                        key={plugin.key}
                                        className={cn(
                                            'gc-solid relative overflow-hidden rounded-2xl p-3.5',
                                            plugin.enabled &&
                                                'border-gc-indigo/25',
                                        )}
                                    >
                                        <div className="flex items-start gap-3">
                                            <div className="min-w-0 flex-1">
                                                <h3 className="font-semibold text-white">
                                                    {tr(plugin.name)}
                                                </h3>
                                                <p className="mt-1 text-[13px] leading-relaxed text-white/65">
                                                    {tr(plugin.description)}
                                                </p>
                                            </div>
                                            <Toggle
                                                checked={plugin.enabled}
                                                disabled={
                                                    pending === plugin.key
                                                }
                                                onChange={(value) =>
                                                    toggle(plugin, value)
                                                }
                                                label={plugin.name}
                                            />
                                        </div>
                                        {plugin.enabled && (
                                            <div
                                                className="mt-3 flex flex-wrap items-center gap-1"
                                                role="group"
                                                aria-label={tr(
                                                    'Кому ввімкнено',
                                                )}
                                            >
                                                <span className="mr-1 text-xs text-white/45">
                                                    {tr('Кому')}:
                                                </span>
                                                {STEPS.map((step) => (
                                                    <button
                                                        key={step}
                                                        type="button"
                                                        disabled={
                                                            pending ===
                                                            plugin.key
                                                        }
                                                        aria-pressed={
                                                            plugin.rollout ===
                                                            step
                                                        }
                                                        onClick={() =>
                                                            setRollout(
                                                                plugin,
                                                                step,
                                                            )
                                                        }
                                                        className={cn(
                                                            'min-h-9 min-w-11 rounded-control px-2 text-xs tabular-nums sm:min-h-7',
                                                            plugin.rollout ===
                                                                step
                                                                ? 'bg-primary/25 text-white'
                                                                : 'bg-white/[0.05] text-white/65 hover:text-white',
                                                        )}
                                                    >
                                                        {step === 100
                                                            ? tr('усім')
                                                            : `${step}%`}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                        <div className="mt-4 flex items-center gap-2 text-xs text-white/60">
                                            <span
                                                className={cn(
                                                    'size-1.5 rounded-full',
                                                    plugin.enabled
                                                        ? 'bg-emerald-400'
                                                        : 'bg-white/25',
                                                )}
                                            />
                                            {!plugin.enabled
                                                ? tr('Вимкнено')
                                                : plugin.rollout < 100
                                                  ? tr(
                                                        'Увімкнено для {n}% людей',
                                                        {
                                                            n: plugin.rollout,
                                                        },
                                                    )
                                                  : tr('Увімкнено')}
                                            <code className="gc-solid-2 ml-auto rounded px-1.5 py-0.5 text-white/30">
                                                {plugin.key}
                                            </code>
                                        </div>
                                    </div>
                                ))}
                        </div>
                    </section>
                ))}
            </div>
        </>
    );
}
