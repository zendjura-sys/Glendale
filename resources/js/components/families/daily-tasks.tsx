import {
    CalendarClock,
    Check,
    FileText,
    Flame,
    MessageCircle,
    Target,
    Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Panel } from '@/components/families/ui';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type FamilyDaily = {
    tasks: {
        key: string;
        target: number;
        progress: number;
        done: boolean;
        mine: number | null;
    }[];
    done: boolean;
    /** Днів поспіль, коли сім’я виконала все. */
    streak: number;
    xp: number;
    min_contributors: number;
};

export const dailyTask = (key: string): { label: string; icon: LucideIcon } => {
    switch (key) {
        case 'online':
            return { label: tr('Зайшли на сайт'), icon: Users };
        case 'quests':
            return {
                label: tr('Особистих завдань дня виконано'),
                icon: Target,
            };
        case 'reports':
            return { label: tr('Звітів подано'), icon: FileText };
        case 'messages':
            return {
                label: tr('Повідомлень у чаті сім’ї'),
                icon: MessageCircle,
            };
        default:
            return { label: tr('Вийшли на зміну'), icon: CalendarClock };
    }
};

/** Завдання дня на огляді сім’ї: три спільні цілі, що рахуються самі, і серія днів. */
export function DailyTasksCard({ data }: { data: FamilyDaily }) {
    return (
        <Panel
            flat
            title={tr('Завдання дня')}
            icon={Flame}
            tone="text-amber-400"
        >
            {data.streak > 0 && (
                <p className="-mt-1 mb-3 text-xs font-semibold text-amber-400">
                    {tr('Днів поспіль: {n}', { n: data.streak })}
                </p>
            )}
            <ul className="space-y-3" data-daily-tasks>
                {data.tasks.map((task) => {
                    const { label, icon: Icon } = dailyTask(task.key);
                    const pct = Math.min(
                        100,
                        Math.round(
                            (task.progress / Math.max(1, task.target)) * 100,
                        ),
                    );

                    return (
                        <li key={task.key} className="flex items-center gap-3">
                            <span
                                className={cn(
                                    'flex size-9 shrink-0 items-center justify-center rounded-xl',
                                    task.done
                                        ? 'bg-emerald-500/15 text-emerald-400'
                                        : 'bg-[var(--gc-l2)] text-[var(--gc-text-2)]',
                                )}
                            >
                                {task.done ? (
                                    <Check className="size-4" aria-hidden />
                                ) : (
                                    <Icon className="size-4" aria-hidden />
                                )}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-baseline gap-2 text-sm">
                                    <span className="min-w-0 flex-1 text-[var(--gc-text)]">
                                        {label}
                                    </span>
                                    <span className="text-xs font-semibold text-[var(--gc-text-2)] tabular-nums">
                                        {task.progress} / {task.target}
                                    </span>
                                </div>
                                <span
                                    className="block h-1.5 overflow-hidden rounded-full bg-[var(--gc-l2)]"
                                    role="progressbar"
                                    aria-label={label}
                                    aria-valuenow={pct}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                >
                                    <span
                                        className={cn(
                                            'block h-full rounded-full transition-[width] duration-500',
                                            task.done
                                                ? 'bg-emerald-400'
                                                : 'bg-[var(--gc-accent)]',
                                        )}
                                        style={{ width: `${pct}%` }}
                                    />
                                </span>
                                {task.mine !== null && task.mine > 0 && (
                                    <p className="text-xs text-[var(--gc-text-2)]">
                                        {tr('Ваш внесок: {n}', {
                                            n: task.mine,
                                        })}
                                    </p>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <p className="mt-3 text-xs text-[var(--gc-text-2)]">
                {data.done
                    ? tr('На сьогодні все. Нові завдання — опівночі.')
                    : tr(
                          'Виконайте все разом: хто доклався, отримає +{xp} XP. Потрібно щонайменше {n} учасники.',
                          { xp: data.xp, n: data.min_contributors },
                      )}
            </p>
        </Panel>
    );
}
