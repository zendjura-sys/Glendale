import { Head, router } from '@inertiajs/react';
import { useState } from 'react';
import { SiteBackground } from '@/components/backgrounds/site-background';
import { Toggle } from '@/components/gc/admin';
import { Logo } from '@/components/gc/logo';
import { PaletteSync } from '@/components/gc/palette-sync';
import type { OwnPlugin } from '@/components/modes/own-view';
import { SectionsPicker } from '@/components/modes/sections-picker';
import type {
    NetworkGoal,
    SectionsChoice,
} from '@/components/modes/sections-picker';
import { PathStrip } from '@/components/onboarding/path-strip';
import type { PathDay } from '@/components/onboarding/path-strip';
import type { SimpleSection } from '@/components/onboarding/simple-start';
import { tr } from '@/lib/i18n';
import type { NetworkMode } from '@/lib/modes';
import { ownKeys } from '@/lib/own-view';
import { cn } from '@/lib/utils';

/**
 * Перший вхід: готовий режим, свій вигляд або все, але поступово — сім днів.
 * Змінити можна будь-коли в налаштуваннях.
 */
export default function StartMode({
    modes,
    current,
    moduleNames,
    goals,
    choice,
    path = null,
    pathSections = [],
    ownPlugins = [],
}: {
    modes: NetworkMode[];
    current: string;
    moduleNames: Record<string, string>;
    goals: NetworkGoal[];
    choice: SectionsChoice;
    /** Що відкривається за днями; null — акаунт уже не новий. */
    path?: PathDay[] | null;
    pathSections?: SimpleSection[];
    ownPlugins?: OwnPlugin[];
}) {
    const [value, setValue] = useState<SectionsChoice>({
        ...choice,
        mode: choice.mode || current,
    });
    const [sending, setSending] = useState(false);
    const [gradual, setGradual] = useState(true);
    const [section, setSection] = useState<string | null>(null);
    const custom = value.mode === 'custom';
    const offerPath = path !== null && value.mode === 'all';
    const chosen = custom
        ? tr('Мій GameCon')
        : tr((modes.find((mode) => mode.id === value.mode) ?? modes[0]).name);
    const count = custom ? ownKeys(value, goals).length : 0;

    const submit = () => {
        setSending(true);
        router.post(
            '/start/mode',
            {
                ...value,
                ...(offerPath && gradual ? { path: true, section } : {}),
            },
            { onFinish: () => setSending(false) },
        );
    };

    return (
        <>
            <Head title={tr('Яким буде ваш GameCon?')} />
            <PaletteSync />
            <SiteBackground />

            <main
                id="main-content"
                tabIndex={-1}
                className="relative mx-auto min-h-dvh max-w-5xl px-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-36 outline-none sm:px-6"
            >
                <Logo />
                <header className="mt-10 mb-7 max-w-2xl sm:mt-14">
                    <h1 className="font-display text-[clamp(1.9rem,5vw,3rem)] leading-[1.08] font-bold tracking-tight text-balance">
                        {tr('Яким буде ваш GameCon?')}
                    </h1>
                    <p className="mt-3 text-base text-[var(--gc-text-2)]">
                        {tr('Змінити можна будь-коли в налаштуваннях.')}
                    </p>
                </header>

                <SectionsPicker
                    modes={modes}
                    goals={goals}
                    value={value}
                    onChange={setValue}
                    moduleNames={moduleNames}
                    ownPlugins={ownPlugins}
                    compact
                    layoutId="start-mode"
                    after={
                        offerPath && (
                            <section className="gc-solid rounded-2xl p-4 sm:p-6">
                                <label className="flex cursor-pointer items-center gap-4">
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-base font-semibold">
                                            {tr('Відкривати поступово')}
                                        </span>
                                        <span className="mt-0.5 block text-sm text-[var(--gc-text-2)]">
                                            {tr(
                                                'Щодня з’являється кілька нових розділів, за тиждень — усі.',
                                            )}
                                        </span>
                                    </span>
                                    <Toggle
                                        checked={gradual}
                                        onChange={setGradual}
                                        label={tr('Відкривати поступово')}
                                    />
                                </label>
                                {gradual && (
                                    <>
                                        <PathStrip
                                            days={path}
                                            today={0}
                                            className="mt-4"
                                        />
                                        <FirstSection
                                            sections={pathSections}
                                            value={section}
                                            onChange={setSection}
                                        />
                                    </>
                                )}
                            </section>
                        )
                    }
                />
            </main>

            <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
                <div className="liquid-glass liquid-glass--dense flex w-full max-w-[560px] items-center gap-3 rounded-2xl py-2.5 pr-2.5 pl-5">
                    <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">
                            {chosen}
                        </span>
                        {custom && (
                            <span className="block text-sm text-[var(--gc-text-2)]">
                                {count === 0
                                    ? tr('Оберіть хоча б один розділ')
                                    : tr('Увімкнено: {n}', { n: count })}
                            </span>
                        )}
                    </span>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={sending || (custom && count === 0)}
                        className="gc-primary-btn min-h-12 px-6 disabled:opacity-60"
                    >
                        {tr('Продовжити')}
                    </button>
                </div>
            </div>
        </>
    );
}

/** Розділ, який потрібен одразу. Повторне натискання знімає вибір. */
function FirstSection({
    sections,
    value,
    onChange,
}: {
    sections: SimpleSection[];
    value: string | null;
    onChange: (key: string | null) => void;
}) {
    return (
        <div className="mt-5">
            <h3 id="first-section" className="text-[15px] font-semibold">
                {tr('Щось потрібне вже сьогодні?')}
            </h3>
            <div
                role="group"
                aria-labelledby="first-section"
                className="mt-3 flex flex-wrap gap-2"
            >
                {sections.map(({ key, name }) => (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={key === value}
                        onClick={() => onChange(key === value ? null : key)}
                        className={cn(
                            'min-h-11 rounded-control px-4 text-sm font-semibold transition-colors',
                            key === value
                                ? 'gc-on'
                                : 'gc-solid-2 hover:bg-[var(--gc-l3)]',
                        )}
                    >
                        {tr(name)}
                    </button>
                ))}
            </div>
        </div>
    );
}
