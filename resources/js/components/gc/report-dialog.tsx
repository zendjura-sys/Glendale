import { usePage } from '@inertiajs/react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const REASONS = () => [
    { value: 'spam', label: tr('Спам або реклама') },
    { value: 'abuse', label: tr('Образи, цькування') },
    { value: 'impersonation', label: tr('Видає себе за іншого') },
    { value: 'fake', label: tr('Фейкова сторінка') },
    { value: 'scam', label: tr('Шахрайство') },
    { value: 'cheat', label: tr('Читерство') },
    {
        value: 'child_safety',
        label: tr('Загроза дитині, сексуальна експлуатація'),
    },
    { value: 'other', label: tr('Інше') },
];

export type ReportTarget =
    | { type: 'user'; username: string; name: string }
    | {
          type:
              | 'post'
              | 'comment'
              | 'photo'
              | 'moment'
              | 'community'
              | 'community_file'
              | 'voice_sound'
              | 'tactic_board';
          id: number;
      };

const titleOf = (target: ReportTarget) => {
    switch (target.type) {
        case 'user':
            return tr('Скарга на {name}', { name: target.name });
        case 'post':
            return tr('Скарга на запис');
        case 'comment':
            return tr('Скарга на коментар');
        case 'photo':
            return tr('Скарга на фото');
        case 'moment':
            return tr('Скарга на кліп');
        case 'voice_sound':
            return tr('Скарга на звук входу');
        case 'tactic_board':
            return tr('Скарга на тактичну дошку');
        case 'community':
            return tr('Скарга на спільноту');
        case 'community_file':
            return tr('Скарга на файл');
    }
};

/** Одна скарга для всього сайту: людина, запис, коментар, фото, кліп, спільнота. */
export function ReportDialog({
    target,
    open,
    onOpenChange,
    initial,
}: {
    target: ReportTarget;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Уже відома причина (попередження про двійника): людині лишається підтвердити. */
    initial?: { reason: string; comment: string };
}) {
    const [reason, setReason] = useState(initial?.reason ?? '');
    const [comment, setComment] = useState(initial?.comment ?? '');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        event.stopPropagation();
        setBusy(true);
        setError(null);
        void api<{ message: string }>(
            'POST',
            target.type === 'user' ? `/report/${target.username}` : '/report',
            target.type === 'user'
                ? { reason, comment }
                : { type: target.type, id: target.id, reason, comment },
        )
            .then((reply) => {
                toast.success(reply.message);
                onOpenChange(false);
                setReason('');
                setComment('');
            })
            .catch((e: unknown) =>
                setError(
                    e instanceof Error
                        ? e.message
                        : tr('Не вдалося. Спробуйте ще раз.'),
                ),
            )
            .finally(() => setBusy(false));
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="glass-strong rounded-dialog p-6 text-white sm:max-w-md">
                <DialogTitle className="font-display text-lg">
                    {titleOf(target)}
                </DialogTitle>
                <DialogDescription className="text-sm text-white/60">
                    {tr(
                        'Людина не дізнається, хто поскаржився. Рішення буде в «Моїх скаргах».',
                    )}
                </DialogDescription>
                <form onSubmit={submit} className="space-y-3">
                    <div
                        role="radiogroup"
                        aria-label={tr('Причина')}
                        className="grid gap-1"
                    >
                        {REASONS().map((item) => (
                            <label
                                key={item.value}
                                className={cn(
                                    'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm transition',
                                    reason === item.value
                                        ? 'bg-gc-indigo/20 text-white'
                                        : 'text-white/75 hover:bg-[var(--gc-l3)]',
                                )}
                            >
                                <input
                                    type="radio"
                                    name="reason"
                                    value={item.value}
                                    checked={reason === item.value}
                                    onChange={() => setReason(item.value)}
                                    className="accent-gc-indigo"
                                />
                                {item.label}
                            </label>
                        ))}
                    </div>
                    <textarea
                        value={comment}
                        onChange={(event) => setComment(event.target.value)}
                        rows={2}
                        maxLength={1000}
                        aria-label={tr('Що сталося (необов’язково)')}
                        placeholder={tr('Що сталося (необов’язково)')}
                        className="input-glass w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/45 focus:outline-none"
                    />
                    {error && (
                        <p role="alert" className="text-sm text-red-400">
                            {error}
                        </p>
                    )}
                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={busy || reason === ''}
                            className="btn-glow h-11 rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
                        >
                            {tr('Надіслати скаргу')}
                        </button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Чи показувати «Поскаржитися»: лише тим, хто увійшов, і не на своє. */
export function useCanReport(ownerId: number | null | undefined): boolean {
    const me = usePage().props.auth.user;

    return me != null && ownerId != null && me.id !== ownerId;
}
