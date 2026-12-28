import { CircleCheck, Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { btnGhost } from '@/components/families/ui';
import { inputClass } from '@/components/servers/server-form';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type QuizItem = { q: string; options: string[]; correct: number };

/** Запитання з варіантами й правильною відповіддю: тест за статутом та екзамен на ранг. */
export function QuizEditor({
    items,
    max,
    onChange,
    children,
}: {
    items: QuizItem[];
    max: number;
    onChange: (items: QuizItem[]) => void;
    /** Поруч із «Додати питання»: прохідний бал тощо. */
    children?: ReactNode;
}) {
    const setItem = (i: number, patch: Partial<QuizItem>) =>
        onChange(
            items.map((item, n) => (n === i ? { ...item, ...patch } : item)),
        );

    return (
        <>
            {items.map((item, i) => (
                <div key={i} className="gc-solid-2 space-y-2 rounded-xl p-3">
                    <div className="flex gap-2">
                        <input
                            value={item.q}
                            onChange={(e) => setItem(i, { q: e.target.value })}
                            placeholder={tr('Питання')}
                            aria-label={tr('Питання')}
                            className={inputClass}
                            maxLength={200}
                        />
                        <button
                            type="button"
                            aria-label={tr('Прибрати питання')}
                            onClick={() =>
                                onChange(items.filter((_, n) => n !== i))
                            }
                            className={btnGhost}
                        >
                            <Trash2 className="size-4" />
                        </button>
                    </div>
                    {item.options.map((option, o) => (
                        <div key={o} className="flex items-center gap-2">
                            <button
                                type="button"
                                role="radio"
                                aria-checked={item.correct === o}
                                aria-label={tr('Правильна відповідь')}
                                onClick={() => setItem(i, { correct: o })}
                                className={cn(
                                    'flex size-8 shrink-0 items-center justify-center rounded-lg transition',
                                    item.correct === o
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : 'bg-white/[0.05] text-white/30 hover:text-white/60',
                                )}
                            >
                                <CircleCheck className="size-4" />
                            </button>
                            <input
                                value={option}
                                onChange={(e) =>
                                    setItem(i, {
                                        options: item.options.map((v, n) =>
                                            n === o ? e.target.value : v,
                                        ),
                                    })
                                }
                                placeholder={tr('Варіант {n}', { n: o + 1 })}
                                aria-label={tr('Варіант {n}', { n: o + 1 })}
                                className={inputClass}
                                maxLength={120}
                            />
                        </div>
                    ))}
                    {item.options.length < 4 && (
                        <button
                            type="button"
                            onClick={() =>
                                setItem(i, { options: [...item.options, ''] })
                            }
                            className="text-xs font-medium text-primary"
                        >
                            {tr('+ варіант')}
                        </button>
                    )}
                </div>
            ))}
            <div className="flex flex-wrap items-center gap-3">
                {items.length < max && (
                    <button
                        type="button"
                        onClick={() =>
                            onChange([
                                ...items,
                                { q: '', options: ['', ''], correct: 0 },
                            ])
                        }
                        className={btnGhost}
                    >
                        <Plus className="size-4" />
                        {tr('Додати питання')}
                    </button>
                )}
                {children}
            </div>
        </>
    );
}
