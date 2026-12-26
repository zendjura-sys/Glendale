import { AlarmClock, Moon, Sunrise, X } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api } from '@/lib/api';
import { dayTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { UserCard } from '@/types';

export type SnoozedItem = {
    id: string;
    kind: string;
    text: string;
    excerpt: string | null;
    url: string | null;
    actor: UserCard | null;
    remind_at: string;
};

/** «Нагадати пізніше» під рядком сповіщення: готовий час або свій. */
export function SnoozePicker({
    id,
    onDone,
}: {
    id: string;
    onDone: () => void;
}) {
    const field = useId();
    const [at, setAt] = useState('');
    const [busy, setBusy] = useState(false);
    const send = (data: { preset?: string; at?: string }) => {
        if (busy) return;
        setBusy(true);
        api<{ item: SnoozedItem }>('POST', `/notifications/${id}/snooze`, data)
            .then(({ item }) => {
                toast.success(
                    tr('Нагадаємо {time}', { time: dayTime(item.remind_at) }),
                );
                onDone();
            })
            .catch((e: unknown) => {
                setBusy(false);
                toast.error(
                    e instanceof Error ? e.message : tr('Не вдалося зберегти.'),
                );
            });
    };
    const presets = [
        { id: 'hour', icon: AlarmClock, label: tr('Через годину') },
        { id: 'evening', icon: Moon, label: tr('Увечері') },
        { id: 'tomorrow', icon: Sunrise, label: tr('Завтра вранці') },
    ];

    return (
        <div className="space-y-2 px-2.5 pb-3">
            <div className="flex flex-wrap gap-1.5">
                {presets.map((preset) => (
                    <button
                        key={preset.id}
                        type="button"
                        disabled={busy}
                        onClick={() => send({ preset: preset.id })}
                        className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white transition hover:bg-[var(--gc-l3)] disabled:opacity-60"
                    >
                        <preset.icon className="size-4" />
                        {preset.label}
                    </button>
                ))}
            </div>
            <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (at) send({ at: new Date(at).toISOString() });
                }}
            >
                <label htmlFor={field} className="sr-only">
                    {tr('Свій час')}
                </label>
                <input
                    id={field}
                    type="datetime-local"
                    value={at}
                    onChange={(e) => setAt(e.target.value)}
                    className="gc-field h-9 min-w-0 flex-1"
                />
                <button
                    type="submit"
                    disabled={!at || busy}
                    className="h-9 shrink-0 rounded-xl bg-primary px-3 text-sm font-semibold text-white disabled:opacity-50"
                >
                    {tr('Нагадати')}
                </button>
            </form>
        </div>
    );
}

/** Відкладене сповіщення: коли повернеться і «Скасувати» — одразу назад у список. */
export function SnoozedRow({
    item,
    onCancelled,
}: {
    item: SnoozedItem;
    onCancelled: () => void;
}) {
    const [busy, setBusy] = useState(false);
    const cancel = () => {
        setBusy(true);
        api('DELETE', `/notifications/snoozed/${item.id}`)
            .then(() => {
                toast.success(tr('Сповіщення знову у списку.'));
                onCancelled();
            })
            .catch((e: unknown) => {
                setBusy(false);
                toast.error(
                    e instanceof Error ? e.message : tr('Не вдалося зберегти.'),
                );
            });
    };

    return (
        <div className="flex items-start gap-3 rounded-xl px-2.5 py-2.5">
            {item.actor ? (
                <UserAvatar user={item.actor} size="md" showOnline={false} />
            ) : (
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/5">
                    <AlarmClock className="size-5 text-white/60" />
                </span>
            )}
            <span className="min-w-0 flex-1 text-sm leading-snug break-words">
                {item.actor && (
                    <span className="font-semibold text-white">
                        {item.actor.name}{' '}
                    </span>
                )}
                <span className="text-white/70">{item.text}</span>
                <span className="mt-1 block text-xs text-white/60">
                    {tr('Повернеться {time}', {
                        time: dayTime(item.remind_at),
                    })}
                </span>
            </span>
            <button
                type="button"
                disabled={busy}
                onClick={cancel}
                className="gc-ghost-btn shrink-0"
            >
                <X className="size-4" />
                {tr('Скасувати')}
            </button>
        </div>
    );
}
