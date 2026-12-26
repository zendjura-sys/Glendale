import { router } from '@inertiajs/react';
import {
    CalendarClock,
    Hand,
    MoreHorizontal,
    Pencil,
    RotateCcw,
    Trash2,
    UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { btnGhost, btnPrimary, kyivDate } from '@/components/families/ui';
import { UserAvatar } from '@/components/gc/user-avatar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

export type FamilyTask = {
    id: number;
    title: string;
    note: string | null;
    due_on: string | null;
    late: boolean;
    status: 'waiting' | 'taken' | 'done';
    mine: boolean;
    assignee: {
        id: number;
        name: string;
        user: UserCard | null;
        away: boolean;
    } | null;
    creator: string | null;
    done_at: string | null;
    can: Record<
        'take' | 'drop' | 'done' | 'reopen' | 'edit' | 'delete',
        boolean
    >;
};

/** Справа одним рядком: що, хто, до коли й головна кнопка. Решта дій — у меню. */
export function TaskRow({
    task,
    url,
    onEdit,
}: {
    task: FamilyTask;
    url: string;
    onEdit?: (task: FamilyTask) => void;
}) {
    const [busy, setBusy] = useState(false);
    const { can } = task;
    const done = task.status === 'done';
    const options = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
    };
    const act = (action: string) =>
        router.post(`${url}/${task.id}/${action}`, {}, options);
    const more = can.drop || can.reopen || (onEdit && can.edit) || can.delete;

    return (
        <li
            className="flex flex-wrap items-center gap-3 py-3"
            data-family-task={task.id}
        >
            {task.assignee?.user ? (
                <UserAvatar user={task.assignee.user} size="sm" />
            ) : (
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--gc-l2)] text-[var(--gc-text-2)]">
                    <UserRound className="size-4" aria-hidden />
                </span>
            )}
            <div className="min-w-0 flex-1 basis-44">
                <p
                    className={cn(
                        'text-sm font-semibold break-words text-[var(--gc-text)]',
                        done && 'opacity-60',
                    )}
                >
                    {task.title}
                </p>
                {task.note && (
                    <p className="text-sm break-words whitespace-pre-line text-[var(--gc-text-2)]">
                        {task.note}
                    </p>
                )}
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--gc-text-2)]">
                    <span>
                        {task.assignee === null
                            ? tr('Чекає охочого')
                            : task.status === 'taken'
                              ? tr('{name} робить', {
                                    name: task.assignee.name,
                                })
                              : done
                                ? tr('Готово · {name}', {
                                      name: task.assignee.name,
                                  })
                                : tr('Чекає: {name}', {
                                      name: task.assignee.name,
                                  })}
                    </span>
                    {task.assignee?.away && !done && (
                        <span>{tr('у відпустці')}</span>
                    )}
                    {task.due_on && !done && (
                        <span
                            className={cn(
                                'inline-flex items-center gap-1',
                                task.late && 'font-semibold text-amber-400',
                            )}
                        >
                            <CalendarClock className="size-3.5" aria-hidden />
                            {task.late
                                ? tr('Строк минув {date}', {
                                      date: kyivDate(task.due_on),
                                  })
                                : tr('до {date}', {
                                      date: kyivDate(task.due_on),
                                  })}
                        </span>
                    )}
                </p>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
                {can.take && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => act('take')}
                        className={btnPrimary}
                    >
                        <Hand className="size-4" />
                        {tr('Візьму')}
                    </button>
                )}
                {can.done && task.status === 'taken' && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => act('done')}
                        className={task.mine ? btnPrimary : btnGhost}
                    >
                        {tr('Готово')}
                    </button>
                )}
                {more && (
                    <DropdownMenu>
                        <DropdownMenuTrigger
                            aria-label={tr('Ще дії')}
                            className="grid size-10 place-items-center rounded-xl text-[var(--gc-text-2)] transition hover:bg-[var(--gc-l2)] hover:text-[var(--gc-text)]"
                        >
                            <MoreHorizontal className="size-5" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {can.done && task.status === 'waiting' && (
                                <DropdownMenuItem onClick={() => act('done')}>
                                    {tr('Позначити зробленою')}
                                </DropdownMenuItem>
                            )}
                            {can.drop && (
                                <DropdownMenuItem onClick={() => act('drop')}>
                                    {tr('Не можу взяти')}
                                </DropdownMenuItem>
                            )}
                            {can.reopen && (
                                <DropdownMenuItem onClick={() => act('reopen')}>
                                    <RotateCcw className="size-4" />
                                    {tr('Відкрити знову')}
                                </DropdownMenuItem>
                            )}
                            {onEdit && can.edit && (
                                <DropdownMenuItem onClick={() => onEdit(task)}>
                                    <Pencil className="size-4" />
                                    {tr('Змінити')}
                                </DropdownMenuItem>
                            )}
                            {can.delete && (
                                <DropdownMenuItem
                                    className="text-red-400"
                                    onClick={() =>
                                        confirm(tr('Видалити справу?')) &&
                                        router.delete(
                                            `${url}/${task.id}`,
                                            options,
                                        )
                                    }
                                >
                                    <Trash2 className="size-4" />
                                    {tr('Видалити')}
                                </DropdownMenuItem>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
        </li>
    );
}
