import { Link, router } from '@inertiajs/react';
import { Check, PartyPopper, X } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type NewcomerData = {
    day: number;
    days: number;
    done: number;
    total: number;
    steps: { key: string; done: boolean; href: string }[];
    /** Свій заголовок з A/B-тесту адмінки (вже готовий текст, без перекладу). */
    title?: string | null;
};

export const NEWCOMER_STEPS: Record<string, () => string> = {
    avatar: () => tr('Поставте аватар'),
    about: () => tr('Напишіть статус чи пару слів про себе'),
    games: () => tr('Додайте свої ігри'),
    friend: () => tr('Знайдіть першого друга'),
    community: () => tr('Вступіть у спільноту'),
    post: () => tr('Опублікуйте перший запис'),
    party: () => tr('Зберіть або знайдіть паті'),
};

/** «Тиждень новачка» в стрічці: кроки з позначками, прогрес і «День N з 7». */
export function NewcomerWeek({ data }: { data: NewcomerData }) {
    const complete = data.done === data.total;
    const hide = () =>
        router.post('/newcomer/hide', {}, { preserveScroll: true });

    return (
        <section className="px-5 pt-1 pb-4">
            <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                    <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
                        {complete && (
                            <PartyPopper className="size-5 text-amber-300" />
                        )}
                        {complete
                            ? tr('Тиждень новачка пройдено!')
                            : (data.title ?? tr('Тиждень новачка'))}
                    </h2>
                    <p className="mt-0.5 text-sm text-[var(--gc-text-2)]">
                        {complete
                            ? tr('Ви вже свій на GameCon. Гарних ігор!')
                            : tr(
                                  'День {day} з {days} · виконано {done} з {total}',
                                  {
                                      day: data.day,
                                      days: data.days,
                                      done: data.done,
                                      total: data.total,
                                  },
                              )}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={hide}
                    aria-label={tr('Сховати')}
                    className="-mt-1 -mr-1 flex size-10 shrink-0 items-center justify-center rounded-lg text-[var(--gc-text-2)] transition hover:bg-[var(--gc-l3)] hover:text-white"
                >
                    <X className="size-4" />
                </button>
            </div>
            <div className="gc-solid-2 mt-3 h-1.5 overflow-hidden rounded-full">
                <div
                    className="h-full rounded-full bg-primary transition-[width] duration-500"
                    style={{ width: `${(data.done / data.total) * 100}%` }}
                />
            </div>
            {!complete && (
                <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {data.steps.map((step) => (
                        <li key={step.key}>
                            <Link
                                href={step.href}
                                className={cn(
                                    'flex min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition',
                                    step.done
                                        ? 'text-[var(--gc-text-2)]'
                                        : 'text-white/85 hover:bg-[var(--gc-l3)]',
                                )}
                            >
                                <span
                                    className={cn(
                                        'flex size-5 shrink-0 items-center justify-center rounded-full',
                                        step.done
                                            ? 'bg-emerald-500/20 text-emerald-300'
                                            : 'gc-solid-2',
                                    )}
                                >
                                    {step.done && (
                                        <Check className="size-3.5" />
                                    )}
                                </span>
                                <span
                                    className={cn(step.done && 'line-through')}
                                >
                                    {NEWCOMER_STEPS[step.key]?.() ?? step.key}
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
