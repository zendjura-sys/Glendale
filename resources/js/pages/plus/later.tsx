import { Head, Link, router } from '@inertiajs/react';
import { useState } from 'react';
import { PlusBadge } from '@/components/gc/plus';
import { PathStrip } from '@/components/onboarding/path-strip';
import type { SimpleStartData } from '@/components/onboarding/simple-start';
import { tr } from '@/lib/i18n';

/** Новачок відкрив GameCon+ раніше: спершу шість днів безкоштовного знайомства. */
export default function PlusLater({ path }: { path: SimpleStartData | null }) {
    const [busy, setBusy] = useState(false);

    return (
        <>
            <Head title="GameCon+" />
            <section className="gc-solid mx-auto max-w-2xl rounded-2xl p-5 sm:p-8">
                <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold">
                    <PlusBadge detail className="size-7" />
                    GameCon+
                </h1>
                <p className="mt-3 text-[15px] text-[var(--gc-text-2)]">
                    {tr(
                        'Спершу роздивіться безкоштовний GameCon. Підписка відкриється після шостого дня.',
                    )}
                </p>
                {path && (
                    <PathStrip
                        days={path.days}
                        today={path.day}
                        className="mt-5"
                    />
                )}
                <div className="mt-6 flex flex-wrap gap-2">
                    <Link href="/feed" className="gc-primary-btn min-h-11 px-5">
                        {tr('До лобі')}
                    </Link>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                            router.delete('/settings/sections/simple', {
                                onStart: () => setBusy(true),
                                onSuccess: () => router.visit('/plus'),
                                onFinish: () => setBusy(false),
                            })
                        }
                        className="gc-solid-2 min-h-11 rounded-control px-5 text-sm font-semibold transition hover:bg-[var(--gc-l3)] disabled:opacity-60"
                    >
                        {tr('Відкрити все зараз')}
                    </button>
                </div>
            </section>
        </>
    );
}
