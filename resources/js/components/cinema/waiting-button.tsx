import { Hourglass } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type WaitingState = {
    mine: boolean;
    label: string | null;
    release_on: string | null;
    friends: number;
    total: number;
};

/** «Чекаю» на сторінці тайтлу: сезон і дата виходу (якщо відома), скільки друзів теж чекають. */
export function WaitingButton({
    slug,
    initial,
}: {
    slug: string;
    initial: WaitingState;
}) {
    const [state, setState] = useState(initial);
    const [open, setOpen] = useState(false);
    const [label, setLabel] = useState(initial.label ?? '');
    const [date, setDate] = useState(initial.release_on ?? '');
    const [busy, setBusy] = useState(false);

    const send = async (method: 'POST' | 'DELETE') => {
        setBusy(true);
        try {
            const res = await api<{ message: string; waiting: WaitingState }>(
                method,
                `/cinema/${slug}/waiting`,
                method === 'POST'
                    ? { label: label || null, release_on: date || null }
                    : undefined,
            );
            setState(res.waiting);
            toast.success(res.message);
            setOpen(false);
        } catch (e) {
            toast.error((e as Error).message);
        }
        setBusy(false);
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-pressed={state.mine}
                className={cn(
                    'inline-flex h-11 items-center gap-2 rounded-xl bg-white/[0.08] px-4 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/15',
                    state.mine && 'text-amber-300',
                )}
            >
                <Hourglass className="size-4" />
                {state.mine ? tr('Чекаю') : tr('Чекати')}
                {state.friends > 0 && (
                    <span className="rounded-full bg-white/10 px-1.5 text-xs text-white/70">
                        {tr('друзів: {n}', { n: state.friends })}
                    </span>
                )}
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="gap-3 sm:max-w-md">
                    <div>
                        <DialogTitle className="font-display text-lg font-semibold text-white">
                            {tr('Чекаю')}
                        </DialogTitle>
                        <DialogDescription className="mt-1 text-sm text-white/50">
                            {state.total > 0
                                ? tr(
                                      'Чекають: {total}, з них друзів: {friends}. Нагадаємо в день виходу.',
                                      {
                                          total: state.total,
                                          friends: state.friends,
                                      },
                                  )
                                : tr(
                                      'Нагадаємо в день виходу й покажемо, хто з друзів теж чекає.',
                                  )}
                        </DialogDescription>
                    </div>
                    <label className="space-y-1 text-sm text-white/70">
                        <span>{tr('Що чекаєте (необов’язково)')}</span>
                        <Input
                            value={label}
                            maxLength={60}
                            placeholder={tr('Наприклад, «Сезон 3»')}
                            onChange={(e) => setLabel(e.target.value)}
                        />
                    </label>
                    <label className="space-y-1 text-sm text-white/70">
                        <span>{tr('Дата виходу, якщо відома')}</span>
                        <Input
                            type="date"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                        />
                    </label>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            disabled={busy}
                            onClick={() => void send('POST')}
                        >
                            {state.mine ? tr('Зберегти') : tr('Чекати')}
                        </Button>
                        {state.mine && (
                            <Button
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void send('DELETE')}
                            >
                                {tr('Більше не чекаю')}
                            </Button>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
