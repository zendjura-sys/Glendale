import { BellOff, BellRing } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';

export type ServerSlot = { full: boolean; until: string | null };

/** Повний сервер: «Сповістити, коли буде місце». Одне сповіщення, запит згасає за 3 години. */
export function SlotWait({
    slug,
    slot: initial,
}: {
    slug: string;
    slot: ServerSlot | null;
}) {
    const [slot, setSlot] = useState(initial);
    const [busy, setBusy] = useState(false);
    if (!slot) return null;

    const toggle = async () => {
        setBusy(true);
        try {
            const data = await api<{
                slot: ServerSlot | null;
                message?: string;
            }>(slot.until ? 'DELETE' : 'POST', `/servers/${slug}/slot`);
            setSlot(data.slot);
            if (data.message) toast.success(tr(data.message));
        } catch (error) {
            toast.error(
                error instanceof ApiError
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setBusy(false);
        }
    };
    const Icon = slot.until ? BellOff : BellRing;

    return (
        <div className="space-y-2">
            <p className="text-xs text-white/60">
                {slot.until
                    ? tr('Скажемо, щойно буде місце. Запит діє до {time}', {
                          time: new Date(slot.until).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                          }),
                      })
                    : tr('Місць зараз немає')}
            </p>
            <button
                type="button"
                onClick={toggle}
                disabled={busy}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--gc-l3)] px-3 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
                <Icon className="size-4 shrink-0" />
                {slot.until
                    ? tr('Не чекати')
                    : tr('Сповістити, коли буде місце')}
            </button>
        </div>
    );
}
