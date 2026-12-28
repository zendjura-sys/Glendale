import { Check } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * Форма в кілька кроків: рядок кроків, заголовок кроку й нижній ряд «Крок 2 з 3 · Назад · Далі».
 * Пройдений крок натискається — до нього можна повернутись; наступні відкриває лише «Далі».
 */
export function Stepper({
    steps,
    current,
    onGo,
}: {
    steps: string[];
    current: number;
    onGo: (step: number) => void;
}) {
    return (
        <ol className="gc-steps" aria-label={tr('Кроки')}>
            {steps.map((label, i) => {
                const done = i < current;

                return (
                    <li
                        key={label}
                        data-state={
                            done ? 'done' : i === current ? 'now' : 'next'
                        }
                    >
                        <button
                            type="button"
                            disabled={!done}
                            aria-current={i === current ? 'step' : undefined}
                            onClick={() => onGo(i)}
                        >
                            <span className="gc-steps__dot" aria-hidden>
                                {done ? (
                                    <Check className="size-4" strokeWidth={3} />
                                ) : (
                                    i + 1
                                )}
                            </span>
                            <span className="gc-steps__label">{label}</span>
                        </button>
                    </li>
                );
            })}
        </ol>
    );
}

/** Заголовок кроку. Після переходу отримує фокус, щоб читач екрана почав з нового кроку. */
export function StepTitle({
    step,
    title,
    note,
}: {
    step: number;
    title: string;
    note?: ReactNode;
}) {
    const ref = useRef<HTMLHeadingElement>(null);
    const last = useRef(step);
    useEffect(() => {
        if (last.current !== step) {
            last.current = step;
            ref.current?.focus();
        }
    }, [step]);

    return (
        <div className="mb-6">
            <h2
                ref={ref}
                tabIndex={-1}
                className="text-xl font-bold text-(--gc-text) outline-none sm:text-2xl"
            >
                {title}
            </h2>
            {note && (
                <p className="mt-1.5 text-sm text-(--gc-text-2)">{note}</p>
            )}
        </div>
    );
}

export function StepActions({
    step,
    total,
    onBack,
    children,
}: {
    step: number;
    total: number;
    onBack: () => void;
    children: ReactNode;
}) {
    return (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
            <p className="text-sm text-(--gc-text-2)">
                {tr('Крок {step} з {total}', { step: step + 1, total })}
            </p>
            <div className="flex w-full gap-3 sm:w-auto [&>button]:min-h-12 [&>button]:flex-1 sm:[&>button]:min-w-40">
                {step > 0 && (
                    <button
                        type="button"
                        onClick={onBack}
                        className="gc-ghost-btn px-5 text-sm font-semibold"
                    >
                        {tr('Назад')}
                    </button>
                )}
                {children}
            </div>
        </div>
    );
}

/** Картка вибору: уся натискається, стан видно обведенням і позначкою в куті. */
export function OptionCard({
    selected,
    onSelect,
    multiple = false,
    className,
    children,
}: {
    selected: boolean;
    onSelect: () => void;
    /** Можна вибрати кілька — квадратна позначка замість круглої. */
    multiple?: boolean;
    className?: string;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            aria-pressed={selected}
            onClick={onSelect}
            className={cn('gc-option', className)}
        >
            <span className="min-w-0 flex-1">{children}</span>
            <span
                className="gc-option__mark"
                data-multiple={multiple || undefined}
                aria-hidden
            >
                {selected && multiple && (
                    <Check className="size-3.5" strokeWidth={3} />
                )}
            </span>
        </button>
    );
}
