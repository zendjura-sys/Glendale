import { BadgeCheck, Check, Send, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    CutoutBadge,
    CutoutCard,
    CutoutHeader,
} from '@/components/gc/cutout-card';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type State = {
    verified: boolean;
    kind: string | null;
    kind_label: string | null;
    can_request: boolean;
    plus: boolean;
    kinds?: Record<string, { label: string; hint: string }>;
    request?: {
        status: string;
        kind_label: string;
        review_note: string | null;
    } | null;
    message?: string;
};

/**
 * «Лобі v2»: значок верифікації сім’ї, клану чи гільдії — окремо від створення, за заявкою власника.
 * Спільнота працює й без нього; GameCon+ дає значок одразу.
 */
export function CommunityVerification({
    type,
    id,
}: {
    type: 'family' | 'clan' | 'guild';
    id: number;
}) {
    const path = `/communities/${type}/${id}/verification`;
    const [state, setState] = useState<State | null>(null);
    const [open, setOpen] = useState(false);
    const [kind, setKind] = useState<string | null>(null);
    const [link, setLink] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api<State>('GET', path)
            .then(setState)
            .catch(() => setState(null));
    }, [path]);

    if (!state || (!state.verified && !state.can_request)) return null;
    const pending = state.request?.status === 'pending';
    const kinds = Object.entries(state.kinds ?? {});
    const chosen =
        kind ??
        (state.plus && state.kinds?.plus
            ? 'plus'
            : (kinds.find(([k]) => k !== 'plus')?.[0] ?? null));

    const submit = async () => {
        if (!chosen) return;
        setBusy(true);
        try {
            const next = await api<State>('POST', path, {
                kind: chosen,
                link: link || undefined,
                note: note || undefined,
            });
            setState((s) => ({ ...(s as State), ...next }));
            setOpen(false);
            toast.success(next.message ?? tr('Готово'));
        } catch (e) {
            toast.error((e as Error).message);
        }
        setBusy(false);
    };

    return (
        <CutoutCard
            className="mb-4"
            badge={
                state.verified ? (
                    <CutoutBadge tone="emerald">{tr('Значок')}</CutoutBadge>
                ) : pending ? (
                    <CutoutBadge tone="amber">{tr('На розгляді')}</CutoutBadge>
                ) : undefined
            }
        >
            <div className="p-4">
                <CutoutHeader>
                    <BadgeCheck
                        className={cn(
                            'size-5 shrink-0',
                            state.verified
                                ? 'text-[var(--gc-accent)]'
                                : 'text-white/45',
                        )}
                    />
                    <h3 className="truncate text-[15px] font-semibold">
                        {state.verified
                            ? tr('Верифіковано')
                            : pending
                              ? tr('Заявку на значок надіслано')
                              : tr('Значок верифікації')}
                    </h3>
                </CutoutHeader>
                <p className="mt-1 text-sm text-[var(--gc-text-2)]">
                    {state.verified
                        ? state.kind_label
                        : pending
                          ? state.request?.kind_label
                          : state.request?.status === 'rejected'
                            ? tr('Відхилено: {r}', {
                                  r: state.request.review_note ?? '',
                              })
                            : tr(
                                  'Необов’язково: сім’я, клан чи гільдія працюють і без значка. Він для стримерів, офіційних спільнот і кіберкоманд; з GameCon+ — одразу.',
                              )}
                </p>

                {!state.verified && !pending && !open && (
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className="mt-3 inline-flex h-9 items-center gap-2 rounded-xl bg-[var(--gc-l2)] px-3.5 text-sm font-medium hover:bg-[var(--gc-l3)]"
                    >
                        <Send className="size-4" />
                        {tr('Подати заявку')}
                    </button>
                )}

                {open && (
                    <div className="mt-4 space-y-2">
                        {kinds.map(([k, v]) => (
                            <button
                                key={k}
                                type="button"
                                onClick={() => setKind(k)}
                                className={cn(
                                    'flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1',
                                    chosen === k
                                        ? 'bg-[var(--gc-accent-soft)] ring-[var(--gc-accent-strong)]/50'
                                        : 'ring-[var(--gc-hairline)] hover:bg-[var(--gc-l2)]',
                                )}
                            >
                                {k === 'plus' ? (
                                    <Sparkles className="size-4 text-[var(--gc-accent)]" />
                                ) : (
                                    <BadgeCheck className="size-4 text-[var(--gc-accent)]" />
                                )}
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-medium">
                                        {tr(v.label)}
                                    </span>
                                    <span className="block text-xs text-[var(--gc-text-2)]">
                                        {tr(v.hint)}
                                    </span>
                                </span>
                                {chosen === k && (
                                    <Check className="size-4 text-[var(--gc-accent)]" />
                                )}
                            </button>
                        ))}
                        {chosen !== 'plus' && (
                            <>
                                <input
                                    value={link}
                                    onChange={(e) => setLink(e.target.value)}
                                    type="url"
                                    aria-label={tr('Посилання')}
                                    placeholder="https://"
                                    className="h-10 w-full rounded-xl bg-[var(--gc-input)] px-3 text-sm ring-1 ring-[var(--gc-hairline)]"
                                />
                                <textarea
                                    value={note}
                                    onChange={(e) => setNote(e.target.value)}
                                    rows={2}
                                    aria-label={tr('Коротко — чому')}
                                    placeholder={tr(
                                        'Коротко — чому (необов’язково)',
                                    )}
                                    className="w-full rounded-xl bg-[var(--gc-input)] px-3 py-2 text-sm ring-1 ring-[var(--gc-hairline)]"
                                />
                            </>
                        )}
                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="h-9 rounded-xl px-3.5 text-sm text-[var(--gc-text-2)] hover:bg-[var(--gc-l2)]"
                            >
                                {tr('Скасувати')}
                            </button>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => void submit()}
                                className="h-9 rounded-xl bg-[var(--gc-accent-strong)] px-3.5 text-sm font-medium text-white hover:brightness-110 disabled:opacity-60"
                            >
                                {chosen === 'plus'
                                    ? tr('Отримати значок')
                                    : tr('Надіслати заявку')}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </CutoutCard>
    );
}
