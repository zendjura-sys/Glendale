import { router } from '@inertiajs/react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { tr } from '@/lib/i18n';

export type RaidState = {
    active: boolean;
    until: string | null;
    newcomers: number;
};

/** Захист від нальоту: стан, увімкнути на годину, прибрати всіх, хто зайшов під час нальоту. */
export function RaidCard({ slug, raid }: { slug: string; raid: RaidState }) {
    const options = { preserveScroll: true, preserveState: true } as const;
    const toggle = (on: boolean) =>
        router.put(`/c/${slug}/raid`, { on }, options);
    const clean = () => {
        if (
            window.confirm(
                tr(
                    'Прибрати всіх, хто зайшов під час нальоту: {count}? Керівників це не зачепить.',
                    { count: raid.newcomers },
                ),
            )
        ) {
            router.delete(`/c/${slug}/raid/newcomers`, options);
        }
    };
    const Icon = raid.active ? ShieldAlert : ShieldCheck;

    return (
        <section
            aria-label={tr('Захист від нальоту')}
            className="gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-4"
        >
            <Icon
                aria-hidden
                className={
                    raid.active
                        ? 'size-6 shrink-0 text-amber-300'
                        : 'size-6 shrink-0 text-white/65'
                }
            />
            <div className="min-w-0 flex-1 basis-64 text-sm">
                <p className="font-semibold text-white">
                    {raid.active
                        ? tr('Захист від нальоту діє до {time}', {
                              time: new Date(
                                  raid.until ?? '',
                              ).toLocaleTimeString('uk-UA', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                              }),
                          })
                        : tr('Захист від нальоту')}
                </p>
                <p className="text-white/65">
                    {raid.active
                        ? tr(
                              'Вступ лише за заявкою, новачки не пишуть. Зайшло під час нальоту: {count}.',
                              { count: raid.newcomers },
                          )
                        : tr(
                              'Вмикається сам, коли масово заходять чужі. Можна ввімкнути й вручну — на годину.',
                          )}
                </p>
            </div>
            <div className="flex flex-wrap gap-2">
                {raid.active && raid.newcomers > 0 && (
                    <button
                        type="button"
                        onClick={clean}
                        className="h-11 rounded-xl bg-red-500/15 px-4 text-sm font-semibold text-red-400 transition hover:bg-red-500/25"
                    >
                        {tr('Прибрати новачків')}
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => toggle(!raid.active)}
                    className="gc-solid-2 h-11 rounded-xl px-4 text-sm font-semibold text-white transition hover:bg-[var(--gc-l3)]"
                >
                    {raid.active ? tr('Вимкнути') : tr('Увімкнути')}
                </button>
            </div>
        </section>
    );
}
