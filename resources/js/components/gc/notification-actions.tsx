import { router } from '@inertiajs/react';
import { CalendarCheck, LogIn, Repeat, Reply, Send } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { NotificationAction } from '@/types/social';

const ICONS: Record<string, typeof Reply> = {
    reply: Reply,
    join: LogIn,
    going: CalendarCheck,
    take_shift: Repeat,
};

/**
 * Дії просто зі сповіщення: «Відповісти» (поле відповіді тут же), «Піду», «Підмінити».
 * Те саме — кнопками в шторці Android і на годиннику.
 */
export function NotificationActions({
    actions,
}: {
    actions: NotificationAction[];
}) {
    const [done, setDone] = useState<string | null>(null);
    const [open, setOpen] = useState<string | null>(null);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);

    if (done) {
        return (
            <p className="pt-1 pb-2 pl-16 text-xs text-emerald-300">{done}</p>
        );
    }

    const run = async (action: NotificationAction, input?: string) => {
        if (action.method === 'OPEN') {
            router.visit(action.path);
            return;
        }
        setBusy(true);
        try {
            await api(action.method, action.path, {
                ...action.body,
                ...(action.input ? { [action.input]: input ?? '' } : {}),
            });
            setDone(tr(action.done));
        } catch (error) {
            toast.error((error as Error).message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-2 pt-1 pb-2 pl-16">
            <div className="flex flex-wrap gap-1.5">
                {actions.map((action) => {
                    const Icon = ICONS[action.key] ?? Reply;

                    return (
                        <button
                            key={action.key}
                            type="button"
                            disabled={busy}
                            aria-expanded={
                                action.input ? open === action.key : undefined
                            }
                            onClick={() =>
                                action.input
                                    ? setOpen(
                                          open === action.key
                                              ? null
                                              : action.key,
                                      )
                                    : void run(action)
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.06] px-3 text-xs font-semibold text-white/85 ring-1 ring-white/10 transition hover:bg-white/10 disabled:opacity-50"
                        >
                            <Icon className="size-3.5" />
                            {tr(action.label)}
                        </button>
                    );
                })}
            </div>
            {actions
                .filter((action) => action.input && open === action.key)
                .map((action) => (
                    <form
                        key={action.key}
                        className="flex gap-1.5"
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (text.trim()) void run(action, text.trim());
                        }}
                    >
                        <input
                            autoFocus
                            value={text}
                            maxLength={2000}
                            onChange={(event) => setText(event.target.value)}
                            placeholder={tr('Ваша відповідь…')}
                            aria-label={tr('Ваша відповідь')}
                            className="h-9 min-w-0 flex-1 rounded-full bg-white/[0.06] px-3 text-sm text-white ring-1 ring-white/10 outline-none placeholder:text-white/35 focus:ring-[var(--gc-accent)]"
                        />
                        <button
                            type="submit"
                            disabled={busy || !text.trim()}
                            aria-label={tr('Надіслати')}
                            className="inline-flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
                        >
                            <Send className="size-4" />
                        </button>
                    </form>
                ))}
        </div>
    );
}
