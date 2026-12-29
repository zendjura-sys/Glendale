import { useForm } from '@inertiajs/react';
import { ClipboardList, Plus } from 'lucide-react';
import { useState } from 'react';
import { FamilyShell } from '@/components/families/family-shell';
import { TaskRow } from '@/components/families/task-row';
import type { FamilyTask } from '@/components/families/task-row';
import {
    Empty,
    Modal,
    Panel,
    btnGhost,
    btnPrimary,
    textareaClass,
} from '@/components/families/ui';
import { selectClass } from '@/components/gc/admin';
import { inputClass } from '@/components/servers/server-form';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { FamilyShellProps } from '@/types';

type Person = { id: number; name: string };

type Props = FamilyShellProps & {
    open: FamilyTask[];
    done: FamilyTask[];
    people: Person[];
};

/** Сім’я → Справи: доручення з виконавцем і строком. */
export default function FamilyTasks(props: Props) {
    const { open, done, people, can } = props;
    const url = `/f/${props.family.slug}/tasks`;
    const [editing, setEditing] = useState<FamilyTask | 'new' | null>(null);
    const groups = [
        { title: tr('Мої справи'), rows: open.filter((t) => t.mine) },
        { title: tr('Чекають охочого'), rows: open.filter((t) => !t.assignee) },
        {
            title: tr('В інших'),
            rows: open.filter((t) => t.assignee && !t.mine),
        },
    ].filter((g) => g.rows.length > 0);

    return (
        <FamilyShell {...props} title={tr('Справи')}>
            <Panel
                title={tr('Справи')}
                icon={ClipboardList}
                actions={
                    can['tasks.manage'] && (
                        <button
                            type="button"
                            onClick={() => setEditing('new')}
                            className={btnPrimary}
                        >
                            <Plus className="size-4" />
                            {tr('Нова справа')}
                        </button>
                    )
                }
            >
                {groups.length === 0 ? (
                    <Empty
                        icon={ClipboardList}
                        text={tr('Відкритих справ немає')}
                    />
                ) : (
                    <div className="space-y-5">
                        {groups.map((g) => (
                            <section key={g.title}>
                                <h3 className="text-sm font-semibold text-[var(--gc-text-2)]">
                                    {g.title}
                                </h3>
                                <ul className="divide-y divide-[var(--gc-hairline)]">
                                    {g.rows.map((t) => (
                                        <TaskRow
                                            key={t.id}
                                            task={t}
                                            url={url}
                                            onEdit={setEditing}
                                        />
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                )}
            </Panel>
            {done.length > 0 && (
                <Panel title={tr('Зроблено за місяць')}>
                    <ul className="divide-y divide-[var(--gc-hairline)]">
                        {done.map((t) => (
                            <TaskRow key={t.id} task={t} url={url} />
                        ))}
                    </ul>
                </Panel>
            )}
            {editing && (
                <TaskForm
                    task={editing === 'new' ? null : editing}
                    people={people}
                    url={url}
                    onClose={() => setEditing(null)}
                />
            )}
        </FamilyShell>
    );
}

function TaskForm({
    task,
    people,
    url,
    onClose,
}: {
    task: FamilyTask | null;
    people: Person[];
    url: string;
    onClose: () => void;
}) {
    const form = useForm({
        title: task?.title ?? '',
        note: task?.note ?? '',
        due_on: task?.due_on ?? '',
        assignee_id: task?.assignee?.id ? String(task.assignee.id) : '',
    });
    const { errors } = form;
    const label = 'block text-sm text-[var(--gc-text-2)]';
    const save = () => {
        form.transform((d) => ({
            ...d,
            note: d.note || null,
            due_on: d.due_on || null,
            assignee_id: d.assignee_id ? Number(d.assignee_id) : null,
        }));
        const options = { preserveScroll: true, onSuccess: onClose };
        if (task) form.put(`${url}/${task.id}`, options);
        else form.post(url, options);
    };

    return (
        <Modal
            open
            title={task ? tr('Змінити справу') : tr('Нова справа')}
            onClose={onClose}
        >
            <form
                className="space-y-3"
                onSubmit={(e) => {
                    e.preventDefault();
                    save();
                }}
            >
                <label className={label}>
                    {tr('Що зробити')}
                    <input
                        autoFocus
                        required
                        maxLength={120}
                        value={form.data.title}
                        onChange={(e) => form.setData('title', e.target.value)}
                        className={cn(inputClass, 'mt-1')}
                    />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className={label}>
                        {tr('Кому')}
                        <select
                            value={form.data.assignee_id}
                            onChange={(e) =>
                                form.setData('assignee_id', e.target.value)
                            }
                            className={cn(selectClass, 'mt-1 w-full')}
                        >
                            <option value="">{tr('Хто візьметься')}</option>
                            {people.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={label}>
                        {tr('До коли (за бажанням)')}
                        <input
                            type="date"
                            value={form.data.due_on}
                            onChange={(e) =>
                                form.setData('due_on', e.target.value)
                            }
                            className={cn(inputClass, 'mt-1')}
                        />
                    </label>
                </div>
                <label className={label}>
                    {tr('Коментар (за бажанням)')}
                    <textarea
                        rows={3}
                        maxLength={500}
                        value={form.data.note}
                        onChange={(e) => form.setData('note', e.target.value)}
                        className={cn(textareaClass, 'mt-1')}
                    />
                </label>
                {Object.values(errors)[0] && (
                    <p role="alert" className="text-sm text-red-400">
                        {Object.values(errors)[0]}
                    </p>
                )}
                <div className="flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className={btnGhost}
                    >
                        {tr('Скасувати')}
                    </button>
                    <button
                        type="submit"
                        disabled={form.processing}
                        className={btnPrimary}
                    >
                        {task ? tr('Зберегти') : tr('Додати')}
                    </button>
                </div>
            </form>
        </Modal>
    );
}
