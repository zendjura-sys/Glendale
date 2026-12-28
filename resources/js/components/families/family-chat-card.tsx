import { formatText } from '@/components/gc/inline-format';
import { ChevronDown, MessageSquareText, ScrollText } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { TextSkeleton } from '@/components/gc/skeletons';
import { api, ApiError } from '@/lib/api';
import { plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type FamilyChatData = {
    id: number;
    today: number;
    latest: { id: number; name: string; body: string; at: string | null }[];
    ai: boolean;
};

const NAME_TONES = [
    'text-[var(--gc-accent)]',
    'text-[var(--gc-text)]',
    'text-[var(--gc-text-2)]',
];

/** Сталий колір імені: той самий автор — той самий тон. */
function nameTone(name: string): string {
    let sum = 0;
    for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
    return NAME_TONES[sum % NAME_TONES.length];
}

const time = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleTimeString('uk-UA', {
              hour: '2-digit',
              minute: '2-digit',
          })
        : '';

/**
 * Чат сім'ї на огляді штабу: скільки написали сьогодні, кнопка «Зробити ШІ-підсумок»
 * (розгортає 3–6 пунктів про домовленості) і останні повідомлення.
 */
export function FamilyChatCard({
    chat,
    tag,
}: {
    chat: FamilyChatData;
    tag: string;
}) {
    const reduce = useReducedMotion();
    const [open, setOpen] = useState(false);
    const [summary, setSummary] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const toggle = () => {
        const next = !open;
        setOpen(next);
        if (!next || summary || busy) return;
        setBusy(true);
        setError(null);
        void api<{ summary: string }>('POST', `/messages/${chat.id}/ai/summary`)
            .then((data) => setSummary(data.summary))
            .catch((e: unknown) =>
                setError(
                    e instanceof ApiError
                        ? e.message
                        : tr('ШІ зараз недоступний.'),
                ),
            )
            .finally(() => setBusy(false));
    };

    const points = (summary ?? '')
        .split('\n')
        .map((line) => line.replace(/^[\s•\-*]+/, '').trim())
        .filter(Boolean);

    return (
        <section className="gc-solid rounded-[22px] p-4 sm:p-5">
            <div className="mb-4 flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--gc-accent-strong)]/15">
                    <MessageSquareText className="size-5 text-[var(--gc-accent)]" />
                </span>
                <div className="min-w-0 flex-1">
                    <h2 className="font-display text-[15px] font-bold break-words text-white sm:text-base">
                        {tr('Чат сім’ї {tag}', { tag })}
                    </h2>
                    <p
                        className={cn(
                            'mt-0.5 text-xs font-semibold',
                            chat.today > 0
                                ? 'text-[var(--gc-accent)]'
                                : 'text-white/50',
                        )}
                    >
                        {chat.today > 0
                            ? tr('{n} {word} сьогодні', {
                                  n: chat.today,
                                  word: plural(chat.today, [
                                      tr('повідомлення'),
                                      tr('повідомлення'),
                                      tr('повідомлень'),
                                  ]),
                              })
                            : tr('Сьогодні ще тихо')}
                    </p>
                </div>
            </div>

            {chat.ai && (
                <>
                    <button
                        type="button"
                        onClick={toggle}
                        aria-expanded={open}
                        className="flex w-full items-center gap-3 rounded-2xl bg-[var(--gc-accent-strong)]/10 px-4 py-3 text-left transition hover:bg-[var(--gc-accent-strong)]/15"
                    >
                        <ScrollText className="size-5 shrink-0 text-[var(--gc-accent)]" />
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm font-bold text-[var(--gc-accent)]">
                                {tr('Зробити ШІ-підсумок чату')}
                            </span>
                            <span className="block text-xs text-white/55">
                                {tr(
                                    'Останні ~80 повідомлень коротко: про що домовились',
                                )}
                            </span>
                        </span>
                        <ChevronDown
                            className={cn(
                                'size-4 shrink-0 text-[var(--gc-accent)] transition',
                                open && 'rotate-180',
                            )}
                        />
                    </button>
                    <AnimatePresence initial={false}>
                        {open && (
                            <m.div
                                initial={
                                    reduce ? false : { opacity: 0, height: 0 }
                                }
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={
                                    reduce
                                        ? undefined
                                        : { opacity: 0, height: 0 }
                                }
                                className="overflow-hidden"
                            >
                                <div className="gc-solid-2 mt-3 rounded-2xl p-4">
                                    <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[var(--gc-accent)]">
                                        <ScrollText className="size-3.5" />
                                        {tr('Коротке зведення від ШІ')}
                                    </p>
                                    {busy ? (
                                        <TextSkeleton lines={3} />
                                    ) : error ? (
                                        <p className="text-sm text-red-400">
                                            {error}
                                        </p>
                                    ) : (
                                        <ul className="space-y-1.5 text-sm leading-relaxed text-white/80">
                                            {points.map((point, i) => (
                                                <li
                                                    key={i}
                                                    className="flex gap-2"
                                                >
                                                    <span className="text-white/40">
                                                        •
                                                    </span>
                                                    <span>{point}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                    <p className="mt-2 text-[11px] text-white/40">
                                        {tr('ШІ може помилятися.')}
                                    </p>
                                </div>
                            </m.div>
                        )}
                    </AnimatePresence>
                </>
            )}

            {chat.latest.length > 0 && (
                <div className="gc-solid-2 mt-3 divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
                    {chat.latest.map((msg) => (
                        <div key={msg.id} className="px-4 py-3">
                            <div className="flex items-start justify-between gap-2">
                                <span
                                    className={cn(
                                        'min-w-0 text-sm font-bold break-words',
                                        nameTone(msg.name),
                                    )}
                                >
                                    {msg.name}
                                </span>
                                <span className="shrink-0 text-xs text-white/40">
                                    {time(msg.at)}
                                </span>
                            </div>
                            <p className="mt-1 text-sm leading-snug break-words text-white/80">
                                {formatText(msg.body)}
                            </p>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
