import { router } from '@inertiajs/react';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ModuleIcon } from '@/components/gc/module-icon';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';

export type SimpleSection = {
    key: string;
    name: string;
    description: string;
    icon: string;
};
export type SimpleStartData = { until: string; more: SimpleSection[] };

/** «Спробуйте ще»: новачок бачить лише головне й додає розділи по одному або всі одразу. */
export function SimpleStart({
    data,
    className,
}: {
    data: SimpleStartData;
    className?: string;
}) {
    const [busy, setBusy] = useState<string | null>(null);
    const visit = (key: string) => ({
        preserveScroll: true,
        onStart: () => setBusy(key),
        onFinish: () => setBusy(null),
    });

    return (
        <section className={className}>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-56">
                    <h2 className="font-display text-base font-semibold text-white">
                        {tr('Спробуйте ще')}
                    </h2>
                    <p className="mt-0.5 text-sm text-[var(--gc-text-2)]">
                        {tr(
                            'Зараз у меню лише головне. Решта з’явиться сама {date}.',
                            { date: formatDate(data.until, false) },
                        )}
                    </p>
                </div>
                <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                        router.delete('/settings/sections/simple', visit('all'))
                    }
                    className="gc-solid-2 min-h-11 shrink-0 rounded-control px-4 text-sm font-semibold text-white transition hover:bg-[var(--gc-l3)] disabled:opacity-60 sm:min-h-10"
                >
                    {tr('Показати все')}
                </button>
            </div>
            {data.more.length > 0 && (
                <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {data.more.slice(0, 6).map((section) => (
                        <li key={section.key}>
                            <button
                                type="button"
                                disabled={busy !== null}
                                onClick={() =>
                                    router.post(
                                        '/settings/sections/add',
                                        { key: section.key },
                                        visit(section.key),
                                    )
                                }
                                aria-label={tr('Додати «{name}»', {
                                    name: tr(section.name),
                                })}
                                className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[var(--gc-l3)] disabled:opacity-60"
                            >
                                <ModuleIcon
                                    name={section.icon}
                                    className="size-5 shrink-0 text-white/75"
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-medium text-white">
                                        {tr(section.name)}
                                    </span>
                                    <span className="block truncate text-xs text-[var(--gc-text-2)]">
                                        {tr(section.description)}
                                    </span>
                                </span>
                                <Plus className="size-4 shrink-0 text-[var(--gc-text-2)]" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
