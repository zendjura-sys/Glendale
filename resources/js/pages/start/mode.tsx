import { Head, router } from '@inertiajs/react';
import { ArrowRight, Settings2 } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { SiteBackground } from '@/components/backgrounds/site-background';
import { Logo } from '@/components/gc/logo';
import { PaletteSync } from '@/components/gc/palette-sync';
import { SectionsPicker } from '@/components/modes/sections-picker';
import type {
    NetworkGoal,
    SectionsChoice,
} from '@/components/modes/sections-picker';
import { tr } from '@/lib/i18n';
import type { NetworkMode } from '@/lib/modes';
import { EASE_OUT, motionOr, RISE } from '@/lib/motion';

/**
 * Вибір режиму соцмережі одразу після реєстрації: сторінка-«лендинг» без меню сайту.
 * Кожна картка пояснює, що буде в режимі й чого не буде; змінити можна будь-коли в налаштуваннях.
 */
export default function StartMode({
    modes,
    current,
    moduleNames,
    goals,
    choice,
}: {
    modes: NetworkMode[];
    current: string;
    moduleNames: Record<string, string>;
    goals: NetworkGoal[];
    choice: SectionsChoice;
}) {
    const reduce = useReducedMotion();
    const [value, setValue] = useState<SectionsChoice>({
        ...choice,
        mode: choice.mode || current,
    });
    const [sending, setSending] = useState(false);
    const custom = value.mode === 'custom';
    const chosenName = custom
        ? tr('Мій GameCon')
        : tr((modes.find((mode) => mode.id === value.mode) ?? modes[0]).name);
    const canSubmit = !custom || value.goals.length > 0;
    const rise = (i: number) =>
        reduce
            ? {}
            : {
                  initial: { opacity: 0, y: 24 },
                  animate: { opacity: 1, y: 0 },
                  transition: {
                      duration: 0.6,
                      ease: EASE_OUT,
                      delay: 0.1 + i * 0.07,
                  },
              };

    const submit = () => {
        setSending(true);
        router.post(
            '/start/mode',
            {
                mode: value.mode,
                goals: value.goals,
                extra: value.extra,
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
                className="relative mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-36 outline-none sm:px-6"
            >
                <m.div {...rise(0)} className="flex justify-center">
                    <Logo />
                </m.div>

                <header className="mx-auto mt-10 max-w-2xl text-center sm:mt-14">
                    <m.p
                        {...rise(1)}
                        className="text-sm font-medium text-primary"
                    >
                        {tr('Ще один крок')}
                    </m.p>
                    <m.h1
                        {...rise(2)}
                        className="mt-3 font-display text-[clamp(2rem,5vw,3.4rem)] leading-[1.05] font-bold tracking-tight text-balance text-white"
                    >
                        {tr('Яким буде ваш GameCon?')}
                    </m.h1>
                    <m.p
                        {...rise(3)}
                        className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-pretty text-white/65 sm:text-base"
                    >
                        {tr(
                            'Оберіть готовий режим або зберіть свій — і ми покажемо лише те, що вам цікаво. Нічого не видаляється, і змінити можна будь-коли.',
                        )}
                    </m.p>
                </header>

                <m.div {...rise(4)} className="mt-10">
                    <SectionsPicker
                        modes={modes}
                        goals={goals}
                        value={value}
                        onChange={setValue}
                        moduleNames={moduleNames}
                        layoutId="start-mode"
                    />
                </m.div>

                <m.p
                    {...rise(5)}
                    className="mt-8 flex items-center justify-center gap-2 text-center text-sm text-white/50"
                >
                    <Settings2 className="size-4 shrink-0" />
                    {tr('Передумаєте — Налаштування → Вигляд → Мій GameCon.')}
                </m.p>
            </main>

            {/* Острів дії внизу: вибраний режим і кнопка «Продовжити». */}
            <m.div
                initial={reduce ? false : { opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={motionOr(reduce, { ...RISE, delay: 0.5 })}
                className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]"
            >
                <div className="liquid-glass liquid-glass--dense pointer-events-auto flex w-full max-w-[560px] items-center gap-3 rounded-2xl py-2.5 pr-2.5 pl-5">
                    <span className="min-w-0 flex-1 text-sm text-white/60">
                        {tr('Режим')}:{' '}
                        <span className="font-semibold text-white">
                            {chosenName}
                        </span>
                    </span>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={sending || !canSubmit}
                        className="btn-glow inline-flex h-12 items-center gap-2 rounded-2xl px-6 text-[15px] font-semibold disabled:opacity-60"
                    >
                        {tr('Продовжити')}
                        <ArrowRight className="size-4" />
                    </button>
                </div>
            </m.div>
        </>
    );
}
