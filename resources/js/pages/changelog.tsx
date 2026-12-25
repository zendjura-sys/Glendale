import { Head } from '@inertiajs/react';
import { useState } from 'react';
import {
    CHANGELOG_PLATFORMS,
    ReleaseNotes,
} from '@/components/gc/release-notes';
import type {
    ChangelogPlatform,
    ChangelogRelease,
} from '@/components/gc/release-notes';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** «Що нового»: одна історія для сайту, застосунку Android і програми для ПК. */
export default function Changelog({
    entries,
}: {
    entries: ChangelogRelease[];
}) {
    const [on, setOn] = useState<ChangelogPlatform | null>(null);
    const here = (row: { on: ChangelogPlatform[] }) =>
        on === null || row.on.includes(on);
    const shown = entries
        .map((e) => ({
            ...e,
            cards: e.cards.filter(here),
            more: e.more.filter(here),
        }))
        .filter((e) => e.cards.length > 0 || e.more.length > 0);
    const tabs: { key: ChangelogPlatform | null; label: string }[] = [
        { key: null, label: tr('Усе') },
        ...(Object.keys(CHANGELOG_PLATFORMS) as ChangelogPlatform[]).map(
            (key) => ({ key, label: CHANGELOG_PLATFORMS[key].label() }),
        ),
    ];

    return (
        <>
            <Head title={tr('Що нового')} />
            <div className="mx-auto max-w-3xl px-4 py-6 sm:px-0">
                <h1 className="font-display text-3xl font-bold text-[var(--gc-text)]">
                    {tr('Що нового')}
                </h1>
                <p className="mt-1.5 text-[15px] text-[var(--gc-text-2)]">
                    {tr(
                        'Одна історія для сайту, застосунку й програми для ПК.',
                    )}
                </p>
                <div
                    role="group"
                    aria-label={tr('Де працює')}
                    className="mt-4 flex flex-wrap gap-2"
                >
                    {tabs.map((tab) => (
                        <button
                            key={tab.label}
                            type="button"
                            aria-pressed={on === tab.key}
                            onClick={() => setOn(tab.key)}
                            className={cn(
                                'h-11 rounded-xl px-4 text-sm font-semibold',
                                on === tab.key
                                    ? 'bg-primary text-primary-foreground'
                                    : 'gc-soft-btn',
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
                <div className="mt-7 space-y-10">
                    {shown.map((entry) => (
                        <ReleaseNotes
                            key={`${entry.id}-${on ?? 'all'}`}
                            entry={entry}
                        />
                    ))}
                </div>
            </div>
        </>
    );
}
