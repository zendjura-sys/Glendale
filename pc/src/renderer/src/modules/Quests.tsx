import { Check, Flame, Target } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { NotchBadge, NotchedCard } from '@/components/NotchedCard';
import { Skeleton } from '@/components/Skeletons';
import { Empty } from '@/components/ui';
import { api, useLive } from '@/lib/api';

type Quest = { key: string; title: string; target: number; progress: number; xp: number; done: boolean; claimed: boolean };
type Board = { quests: Quest[]; weekly?: Quest[] | { quests?: Quest[] }; resets_at?: string; season?: { me?: { place: number | null; points: number } } };

/** Завдання дня й тижня з прогресом і кнопкою «забрати XP» — спільне для модуля й сторінки. */
export function useQuests() {
    const { data, error, reload } = useLive<Board>('/api/v1/site/quests', 60_000, ['quests']);
    const [busy, setBusy] = useState<string | null>(null);
    const daily = data?.quests ?? [];
    const weekly = Array.isArray(data?.weekly) ? data.weekly : (data?.weekly?.quests ?? []);
    const done = daily.filter((q) => q.done).length;
    const claim = async (q: Quest, week: boolean): Promise<void> => {
        setBusy(q.key);
        try {
            await api('POST', `/api/v1/site/quests/${week ? 'week/' : ''}${q.key}/claim`);
        } catch {
            // Помилку покаже повторне завантаження (кнопка лишиться).
        }
        await reload();
        setBusy(null);
    };
    const list = (items: Quest[], week: boolean): ReactNode =>
        items.map((q) => (
            <li key={`${week}:${q.key}`} className="rounded-xl px-2 py-2">
                <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm">{q.title}</span>
                    {q.claimed ? (
                        <Check size={16} className="text-emerald-400" />
                    ) : q.done ? (
                        <button type="button" disabled={busy === q.key} onClick={() => void claim(q, week)} className="no-drag rounded-full bg-gc-accent/20 px-2.5 py-0.5 text-xs font-semibold text-gc-accent ring-1 ring-gc-accent/50 disabled:opacity-50">
                            +{q.xp} XP
                        </button>
                    ) : (
                        <span className="text-xs text-white/65">
                            {q.progress}/{q.target}
                        </span>
                    )}
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                    <div className={`h-full rounded-full ${q.done ? 'bg-emerald-400' : 'bg-gc-action'}`} style={{ width: `${Math.min(100, (q.progress / Math.max(1, q.target)) * 100)}%` }} />
                </div>
            </li>
        ));
    return { data, error, daily, weekly, done, list };
}

/** «Завдання»: завдання дня й виклики тижня з прогресом; виконане — забрати XP одним натиском. */
export function QuestsModule({ header }: { header?: ReactNode }) {
    const { data, error, daily, weekly, done, list } = useQuests();
    return (
        <NotchedCard title="Завдання" subtitle="Щодня й щотижня — за XP сезону" header={header} badge={<NotchBadge tone={done === daily.length && daily.length ? 'cyan' : 'muted'}>{`${done}/${daily.length}`}</NotchBadge>} badgeWidth={52}>
            {!data && (error ? <Empty>{error}</Empty> : <Skeleton id="widget.quests" like="quests" />)}
            {data && (
                <>
                    <h3 className="mb-1 flex items-center gap-1.5 px-1 text-[13px] font-semibold text-white/70">
                        <Target size={12} /> Сьогодні
                    </h3>
                    <ul>{list(daily, false)}</ul>
                    {weekly.length > 0 && (
                        <>
                            <h3 className="mt-3 mb-1 flex items-center gap-1.5 px-1 text-[13px] font-semibold text-white/70">
                                <Flame size={12} /> Виклики тижня
                            </h3>
                            <ul>{list(weekly, true)}</ul>
                        </>
                    )}
                </>
            )}
        </NotchedCard>
    );
}
