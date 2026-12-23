import { CalendarClock, Clapperboard, Hourglass } from 'lucide-react';
import { useState } from 'react';
import { Button, Cover, Input, Loading, Modal, useAction, useSite } from '@/components/kit';
import { useNav } from '@/lib/nav';

export type WaitingState = { mine: boolean; label: string | null; release_on: string | null; friends: number; total: number };
type Item = {
    kind: 'movie' | 'game';
    id: number;
    title: string;
    label: string | null;
    cover: string | null;
    href: string;
    type: string;
    release_on: string | null;
    days: number | null;
    friends: number;
    total: number;
};

export function countdown(days: number | null): string {
    if (days === null) return 'Дата ще невідома';
    if (days === 0) return 'Виходить сьогодні';
    if (days === 1) return 'Завтра';
    return `Через ${days} дн.`;
}

/** «Чекаю»: фільми, сезони й ігри з відліком днів і друзями, які теж чекають. */
export function WaitingList({ onClose }: { onClose: () => void }) {
    const nav = useNav();
    const page = useSite<{ items: Item[] }>('/cinema/waiting');
    return (
        <Modal title="Чекаю" onClose={onClose} wide>
            {!page.data && <Loading id="cinema.WaitingList" like="actions" error={page.error} />}
            {page.data && page.data.items.length === 0 && (
                <p className="py-8 text-center text-sm text-white/65">Поки нічого не чекаєте. На сторінці фільму натисніть «Чекати» — нагадаємо в день виходу.</p>
            )}
            <div className="space-y-2">
                {page.data?.items.map((i) => (
                    <button
                        key={`${i.kind}-${i.id}`}
                        type="button"
                        onClick={() => (onClose(), nav.go(i.href))}
                        className="flex w-full items-center gap-3 rounded-xl p-2 text-left ring-1 ring-white/10 hover:bg-white/5"
                    >
                        <Cover src={i.cover} className="h-20 w-14 shrink-0 rounded-lg" fallback={<Clapperboard size={18} />} />
                        <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{i.title}</p>
                            <p className="truncate text-xs text-white/65">{[i.type, i.label].filter(Boolean).join(' · ')}</p>
                            {i.friends > 0 && <p className="mt-1 text-xs font-medium text-gc-accent">Друзів теж чекають: {i.friends}</p>}
                        </div>
                        <span className={`shrink-0 text-sm font-bold ${i.days === 0 ? 'text-gc-accent' : 'text-white/70'}`}>{countdown(i.days)}</span>
                    </button>
                ))}
            </div>
        </Modal>
    );
}

/** Кнопка «Чекати» на сторінці фільму: що чекаєте (наприклад, «2 сезон») і дата виходу. */
export function WaitingButton({ slug, state, onChange }: { slug: string; state: WaitingState; onChange: () => unknown }) {
    const [open, setOpen] = useState(false);
    const [label, setLabel] = useState(state.label ?? '');
    const [date, setDate] = useState(state.release_on ?? '');
    const { run, busy } = useAction();
    const done = async (): Promise<void> => {
        setOpen(false);
        await onChange();
    };
    return (
        <>
            <Button onClick={() => setOpen(true)}>
                <Hourglass size={14} /> {state.mine ? 'Чекаю' : 'Чекати'}
                {state.friends > 0 && <span className="text-white/65">· {state.friends}</span>}
            </Button>
            {open && (
                <Modal title="Чекаю вихід" onClose={() => setOpen(false)}>
                    <p className="mb-3 text-sm text-white/70">Нагадаємо в день виходу й покажемо, хто з друзів теж чекав.</p>
                    <label className="mb-1 block text-xs text-white/65">Що чекаєте (наприклад, «2 сезон»)</label>
                    <Input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
                    <label className="mt-3 mb-1 flex items-center gap-1 text-xs text-white/65">
                        <CalendarClock size={12} /> Дата виходу (необов’язково)
                    </label>
                    <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                    <div className="mt-4 flex justify-end gap-2">
                        {state.mine && (
                            <Button disabled={busy} onClick={() => void run('DELETE', `/cinema/${slug}/waiting`, undefined, undefined, done)}>
                                Більше не чекаю
                            </Button>
                        )}
                        <Button tone="primary" disabled={busy} onClick={() => void run('POST', `/cinema/${slug}/waiting`, { label: label.trim() || null, release_on: date || null }, undefined, done)}>
                            {state.mine ? 'Зберегти' : 'Чекати'}
                        </Button>
                    </div>
                </Modal>
            )}
        </>
    );
}
