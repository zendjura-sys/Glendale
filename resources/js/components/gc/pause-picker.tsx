import { router, usePage } from '@inertiajs/react';
import { BellOff } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { PAUSES, pauseActive, pauseLabel } from '@/lib/pause';
import type { PauseFor } from '@/lib/pause';
import { usePlugin } from '@/lib/plugins';

/** Пауза сповіщень одразу на всіх пристроях: вибір строку або «Увімкнути» просто зараз. */
export function PausePicker() {
    const on = usePlugin('notify_pause');
    const until = usePage().props.auth.user?.paused_until;
    const [busy, setBusy] = useState(false);
    if (!on) return null;
    const save = (duration: PauseFor) => {
        setBusy(true);
        api('PUT', '/me/pause', { duration })
            .then(() => router.reload({ only: ['auth'] }))
            .catch(() => toast.error(tr('Не вдалося змінити паузу.')))
            .finally(() => setBusy(false));
    };

    if (pauseActive(until)) {
        return (
            <div className="flex items-center gap-2 text-sm">
                <BellOff
                    className="size-4 shrink-0 text-amber-400"
                    aria-hidden
                />
                <span className="min-w-0 flex-1">
                    {tr('Сповіщення на паузі')} {pauseLabel(until)}
                </span>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => save('off')}
                    className="h-8 shrink-0 rounded-lg bg-[var(--gc-l3)] px-3 text-xs font-semibold disabled:opacity-50"
                >
                    {tr('Увімкнути')}
                </button>
            </div>
        );
    }

    return (
        <div role="group" aria-label={tr('Пауза сповіщень')}>
            <p className="mb-1.5 text-xs font-medium text-white/60">
                {tr('Пауза сповіщень')}
            </p>
            <div className="flex flex-wrap gap-1.5">
                {PAUSES.map((p) => (
                    <button
                        key={p.key}
                        type="button"
                        disabled={busy}
                        onClick={() => save(p.key)}
                        className="gc-solid-2 h-8 rounded-lg px-2.5 text-xs font-semibold text-white/75 transition hover:text-white disabled:opacity-50"
                    >
                        {p.label()}
                    </button>
                ))}
            </div>
        </div>
    );
}
