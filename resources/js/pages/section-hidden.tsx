import { Head, Link, router } from '@inertiajs/react';
import { ArrowLeft, Plus, Settings2 } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { LogoMark } from '@/components/gc/logo';
import { VkProvider } from '@/components/vk/vk-provider';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { motionOr, RISE } from '@/lib/motion';
import { goBack } from '@/lib/go-back';

type Section = { key: string; name: string; description: string };

/**
 * Людина відкрила розділ, схований її режимом (посилання від друга, зі сповіщення, із закладки).
 * Замість «не знайдено» — що це за розділ і «Додати» одним натисканням: він стає поверх режиму.
 */
export default function SectionHidden({ section }: { section: Section }) {
    const reduce = useReducedMotion();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const add = async () => {
        setBusy(true);
        setError('');
        try {
            await api('POST', '/settings/sections/add', { key: section.key });
            router.visit(window.location.pathname + window.location.search, {
                replace: true,
            });
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        }
    };

    return (
        <VkProvider>
            <main className="flex min-h-dvh items-center justify-center px-4 py-10">
                <Head title={tr(section.name)} />
                <m.section
                    initial={reduce ? false : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={motionOr(reduce, RISE)}
                    className="glass w-full max-w-md rounded-2xl p-8 text-center"
                >
                    <Link href="/" aria-label="GameCon" className="inline-flex">
                        <LogoMark className="size-12" />
                    </Link>
                    <h1 className="mt-6 text-xl font-bold text-white">
                        {tr('Розділ «{name}» схований вашим режимом', {
                            name: tr(section.name),
                        })}
                    </h1>
                    {section.description && (
                        <p className="mt-2 text-sm text-white/60">
                            {tr(section.description)}
                        </p>
                    )}
                    <p className="mt-3 text-sm text-white/50">
                        {tr(
                            'Додайте його — він з’явиться в меню поверх вашого режиму. Прибрати можна будь-коли в налаштуваннях.',
                        )}
                    </p>
                    {error && (
                        <p role="alert" className="mt-3 text-sm text-red-400">
                            {error}
                        </p>
                    )}
                    <div className="mt-6 grid gap-2">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void add()}
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-white disabled:opacity-50"
                        >
                            <Plus className="size-4" />
                            {busy
                                ? tr('Додаю…')
                                : tr('Додати «{name}»', {
                                      name: tr(section.name),
                                  })}
                        </button>
                        <Link
                            href="/settings/navigation"
                            className="inline-flex h-10 items-center justify-center gap-2 rounded-full text-sm text-white/70 hover:text-white"
                        >
                            <Settings2 className="size-4" />
                            {tr('Мій GameCon')}
                        </Link>
                        <button
                            type="button"
                            onClick={() => goBack()}
                            className="inline-flex h-10 items-center justify-center gap-2 rounded-full text-sm text-white/55 hover:text-white"
                        >
                            <ArrowLeft className="size-4" />
                            {tr('Назад')}
                        </button>
                    </div>
                </m.section>
            </main>
        </VkProvider>
    );
}
