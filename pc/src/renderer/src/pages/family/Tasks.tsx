import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Field, Input, Loading, Modal, Select, TextArea, useAction, useSite } from '@/components/kit';
import type { FamilyTabProps } from './FamilyPage';

type Task = {
    id: number;
    title: string;
    note: string | null;
    due_on: string | null;
    late: boolean;
    status: 'waiting' | 'taken' | 'done';
    mine: boolean;
    assignee: { id: number; name: string; away: boolean } | null;
    can: Record<'take' | 'drop' | 'done' | 'reopen' | 'edit' | 'delete', boolean>;
};
type Page = { open: Task[]; done: Task[]; people: { id: number; name: string }[] };

const day = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Справи сім’ї: доручення з виконавцем і строком — як на сайті. */
export function FamilyTasks({ slug, shell }: FamilyTabProps) {
    const url = `/f/${slug}/tasks`;
    const page = useSite<Page>(url);
    const { run, busy } = useAction();
    const [editing, setEditing] = useState<Task | 'new' | null>(null);
    if (!page.data) return <Loading id="family.FamilyTasks" like="listPanels" error={page.error} />;
    const d = page.data;
    const act = (t: Task, action: string, done: string) => void run('POST', `${url}/${t.id}/${action}`, {}, done, page.reload);
    const row = (t: Task) => (
        <div key={t.id} className="flex items-center gap-2 border-b border-ink/5 py-2.5 text-sm last:border-0">
            <span className="min-w-0 flex-1">
                <span className="font-semibold">{t.title}</span>
                {t.note && <span className="block whitespace-pre-line text-ink/80">{t.note}</span>}
                <span className="block text-xs text-ink/65">
                    {!t.assignee ? 'Чекає охочого' : t.status === 'taken' ? `${t.assignee.name} робить` : t.status === 'done' ? `Готово · ${t.assignee.name}` : `Чекає: ${t.assignee.name}`}
                    {t.assignee?.away && t.status !== 'done' && ' · у відпустці'}
                    {t.due_on && t.status !== 'done' && (t.late ? <b className="text-amber-300"> · Строк минув {day(t.due_on)}</b> : ` · до ${day(t.due_on)}`)}
                </span>
            </span>
            {t.can.take && (
                <Button small tone="primary" disabled={busy} onClick={() => act(t, 'take', 'Справа ваша.')}>
                    Візьму
                </Button>
            )}
            {t.can.done && t.status === 'taken' && (
                <Button small tone={t.mine ? 'primary' : undefined} disabled={busy} onClick={() => act(t, 'done', 'Готово!')}>
                    Готово
                </Button>
            )}
            {t.can.drop && (
                <Button small disabled={busy} onClick={() => act(t, 'drop', 'Справа знову чекає охочого.')}>
                    Не можу
                </Button>
            )}
            {t.can.reopen && (
                <Button small disabled={busy} onClick={() => act(t, 'reopen', 'Справу відкрито знову.')}>
                    Відкрити знову
                </Button>
            )}
            {t.can.edit && (
                <Button small onClick={() => setEditing(t)}>
                    Змінити
                </Button>
            )}
        </div>
    );
    const groups: [string, Task[]][] = [
        ['Мої справи', d.open.filter((t) => t.mine)],
        ['Чекають охочого', d.open.filter((t) => !t.assignee)],
        ['В інших', d.open.filter((t) => t.assignee && !t.mine)],
        ['Зроблено за місяць', d.done],
    ];
    return (
        <div className="space-y-4">
            {shell.can['tasks.manage'] && (
                <div className="flex justify-end">
                    <Button tone="primary" onClick={() => setEditing('new')}>
                        <Plus size={15} /> Нова справа
                    </Button>
                </div>
            )}
            {d.open.length === 0 && (
                <Card>
                    <p className="text-sm text-ink/65">Відкритих справ немає</p>
                </Card>
            )}
            {groups.map(([title, rows]) => rows.length > 0 && <Card key={title} title={title}>{rows.map(row)}</Card>)}
            {editing && (
                <TaskForm
                    task={editing === 'new' ? null : editing}
                    people={d.people}
                    url={url}
                    onClose={() => setEditing(null)}
                    onDone={async () => {
                        setEditing(null);
                        await page.reload();
                    }}
                />
            )}
        </div>
    );
}

function TaskForm({ task, people, url, onClose, onDone }: { task: Task | null; people: Page['people']; url: string; onClose: () => void; onDone: () => Promise<void> }) {
    const { run, busy } = useAction();
    const [f, setF] = useState({ title: task?.title ?? '', note: task?.note ?? '', due_on: task?.due_on ?? '', assignee_id: task?.assignee ? String(task.assignee.id) : '' });
    const data = { title: f.title.trim(), note: f.note || null, due_on: f.due_on || null, assignee_id: f.assignee_id ? Number(f.assignee_id) : null };
    return (
        <Modal title={task ? 'Змінити справу' : 'Нова справа'} onClose={onClose}>
            <div className="space-y-3">
                <Field label="Що зробити">
                    <Input autoFocus value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Кому">
                        <Select value={f.assignee_id} onChange={(e) => setF({ ...f, assignee_id: e.target.value })}>
                            <option value="">Хто візьметься</option>
                            {people.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="До коли (за бажанням)">
                        <Input type="date" value={f.due_on} onChange={(e) => setF({ ...f, due_on: e.target.value })} />
                    </Field>
                </div>
                <Field label="Коментар (за бажанням)">
                    <TextArea value={f.note} maxLength={500} onChange={(e) => setF({ ...f, note: e.target.value })} />
                </Field>
                <div className="flex justify-between gap-2">
                    {task?.can.delete ? (
                        <Button tone="danger" disabled={busy} onClick={() => window.confirm('Видалити справу?') && void run('DELETE', `${url}/${task.id}`, undefined, 'Справу видалено.', onDone)}>
                            Видалити
                        </Button>
                    ) : (
                        <span />
                    )}
                    <Button tone="primary" disabled={busy || !data.title} onClick={() => void run(task ? 'PUT' : 'POST', task ? `${url}/${task.id}` : url, data, task ? 'Збережено.' : 'Справу додано.', onDone)}>
                        {task ? 'Зберегти' : 'Додати'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
