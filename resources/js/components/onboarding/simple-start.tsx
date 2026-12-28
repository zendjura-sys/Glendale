import { Link, router } from '@inertiajs/react';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ModuleIcon } from '@/components/gc/module-icon';
import { NEWCOMER_STEPS } from '@/components/onboarding/newcomer-week';
import type { NewcomerData } from '@/components/onboarding/newcomer-week';
import { PathStrip } from '@/components/onboarding/path-strip';
import type { PathDay } from '@/components/onboarding/path-strip';
import { tr } from '@/lib/i18n';

export type SimpleSection = {
    key: string;
    name: string;
    description: string;
    icon: string;
};
export type SimpleStartData = {
    until: string;
    day: number;
    days: PathDay[];
    more: SimpleSection[];
};

/** Шлях новачка в лобі: смуга семи днів, що зробити сьогодні й що можна відкрити не чекаючи. */
export function SimpleStart({
    data,
    newcomer = null,
    className,
}: {
    data: SimpleStartData;
    newcomer?: NewcomerData | null;
    className?: string;
}) {
    const [busy, setBusy] = useState<string | null>(null);
    const visit = (key: string) => ({
        preserveScroll: true,
        onStart: () => setBusy(key),
        onFinish: () => setBusy(null),
    });
    const steps = (newcomer?.steps ?? [])
        .filter((step) => !step.done)
        .slice(0, 3);

    return (
        <section className={className}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <h2 className="font-display text-lg font-semibold">
                    {tr('День {day} з {days}', {
                        day: data.day,
                        days: data.days.length,
                    })}
                </h2>
                <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                        router.delete('/settings/sections/simple', visit('all'))
                    }
                    className="min-h-11 text-sm font-semibold text-primary hover:underline disabled:opacity-60"
                >
                    {tr('Відкрити все')}
                </button>
            </div>
            <PathStrip days={data.days} today={data.day} className="mt-1" />

            {steps.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-2">
                    {steps.map((step) => (
                        <li key={step.key}>
                            <Link
                                href={step.href}
                                className="gc-solid-2 inline-flex min-h-11 items-center rounded-control px-4 text-sm font-medium transition hover:bg-[var(--gc-l3)]"
                            >
                                {NEWCOMER_STEPS[step.key]?.() ?? step.key}
                            </Link>
                        </li>
                    ))}
                </ul>
            )}

            {data.more.length > 0 && (
                <details className="mt-3">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm text-[var(--gc-text-2)]">
                        {tr('Відкрити розділ зараз')}
                    </summary>
                    <ul className="flex flex-wrap gap-2 pb-1">
                        {data.more.map((section) => (
                            <li key={section.key}>
                                <button
                                    type="button"
                                    disabled={busy !== null}
                                    title={tr(section.description)}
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
                                    className="gc-solid-2 inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 text-sm font-medium transition hover:bg-[var(--gc-l3)] disabled:opacity-60"
                                >
                                    <ModuleIcon
                                        name={section.icon}
                                        className="size-4 shrink-0"
                                    />
                                    {tr(section.name)}
                                    <Plus className="size-4 shrink-0 opacity-60" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </section>
    );
}
