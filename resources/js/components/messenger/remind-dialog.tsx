import { AlarmClock, Moon, Sunrise } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { dayTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { ChatMessage } from '@/types';

/** «Нагадати про це повідомлення»: готовий час або свій. */
export function RemindDialog({
    message,
    conversationId,
    onClose,
}: {
    message: ChatMessage | null;
    conversationId: number;
    onClose: () => void;
}) {
    const [at, setAt] = useState('');
    const [busy, setBusy] = useState(false);
    const send = (data: { preset?: string; at?: string }) => {
        if (!message || busy) return;
        setBusy(true);
        api<{ reminder: { remind_at: string } }>(
            'POST',
            `/messages/${conversationId}/messages/${message.id}/remind`,
            data,
        )
            .then(({ reminder }) => {
                toast.success(
                    tr('Нагадаємо {time}', {
                        time: dayTime(reminder.remind_at),
                    }),
                );
                setAt('');
                onClose();
            })
            .catch((e: unknown) =>
                toast.error(
                    e instanceof Error ? e.message : tr('Не вдалося зберегти.'),
                ),
            )
            .finally(() => setBusy(false));
    };
    const presets = [
        { id: 'hour', icon: AlarmClock, label: tr('Через годину') },
        { id: 'evening', icon: Moon, label: tr('Увечері, о 19:00') },
        { id: 'tomorrow', icon: Sunrise, label: tr('Завтра о 9:00') },
    ];

    return (
        <Dialog
            open={message !== null}
            onOpenChange={(open) => !open && onClose()}
        >
            <DialogContent className="gap-4 sm:max-w-sm">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold text-white">
                        {tr('Нагадати про повідомлення')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/50">
                        {tr('Нагадування бачите лише ви.')}
                    </DialogDescription>
                </div>
                <div className="space-y-1">
                    {presets.map((preset) => (
                        <button
                            key={preset.id}
                            type="button"
                            disabled={busy}
                            onClick={() => send({ preset: preset.id })}
                            className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-white transition hover:bg-[var(--gc-l3)] disabled:opacity-60"
                        >
                            <preset.icon className="size-[18px] text-white/60" />
                            {preset.label}
                        </button>
                    ))}
                </div>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (at) send({ at: new Date(at).toISOString() });
                    }}
                    className="space-y-2"
                >
                    <label
                        htmlFor="remind-at"
                        className="block text-sm text-white/60"
                    >
                        {tr('Свій час')}
                    </label>
                    <div className="flex gap-2">
                        <input
                            id="remind-at"
                            type="datetime-local"
                            value={at}
                            onChange={(e) => setAt(e.target.value)}
                            className="gc-field h-10 min-w-0 flex-1"
                        />
                        <button
                            type="submit"
                            disabled={!at || busy}
                            className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
                        >
                            {tr('Нагадати')}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
