import { Bot, Loader2, RotateCcw, Send, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BotEmbeds } from '@/components/messenger/bot-message';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { BotComponentRow, BotEmbed } from '@/types/messenger';

export type SimInput = {
    kind: 'text' | 'button' | 'welcome' | 'schedule';
    text?: string;
};

export type SimResult = {
    status: 'reply' | 'deleted' | 'none' | 'idle';
    note: string | null;
    reply: {
        content: string;
        embeds: BotEmbed[];
        components: BotComponentRow[];
        ephemeral: boolean;
        ai: boolean;
        update: boolean;
    } | null;
    /** Недороблене в чернетці: «commands.0.name» → що виправити. */
    issues: Record<string, string>;
};

export type SimChip = { label: string; input: SimInput; fill?: string };

type Entry = { id: number; said: string | null; result: SimResult };

const BUTTON: Record<number, string> = {
    1: 'bg-primary text-primary-foreground',
    2: 'gc-soft-btn',
    3: 'bg-emerald-600 text-white',
    4: 'bg-red-600 text-white',
};

/**
 * Пробний чат: людина пише або тисне підказку — бот відповідає тим самим кодом, що й у справжній групі.
 * Нічого не зберігається й нікуди не надсилається. Коли змінюється version (чернетка), остання відповідь оновлюється.
 */
export function BotSimulator({
    name,
    chips,
    ask,
    version,
    onIssues,
    className,
}: {
    name: string;
    chips: SimChip[];
    ask: (input: SimInput) => Promise<SimResult>;
    version?: string;
    onIssues?: (issues: Record<string, string>) => void;
    className?: string;
}) {
    const [log, setLog] = useState<Entry[]>([]);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const last = useRef<SimInput | null>(null);
    const turn = useRef(0);
    const list = useRef<HTMLDivElement>(null);
    const field = useRef<HTMLInputElement>(null);

    const run = async (input: SimInput, said: string | null) => {
        const mine = ++turn.current;
        setBusy(true);
        setError(null);
        last.current = input;
        try {
            const result = await ask(input);
            if (mine !== turn.current) return;
            onIssues?.(result.issues);
            setLog((entries) => {
                const next = { id: mine, said, result };

                // Кнопка «замінити повідомлення» змінює попередню відповідь, а не пише нову.
                return result.reply?.update && entries.length > 0
                    ? [
                          ...entries.slice(0, -1),
                          { ...next, said: entries[entries.length - 1].said },
                      ]
                    : [...entries.slice(-19), next];
            });
        } catch (e) {
            if (mine === turn.current)
                setError(
                    e instanceof Error ? e.message : tr('Не вдалося. Ще раз?'),
                );
        } finally {
            if (mine === turn.current) setBusy(false);
        }
    };

    // Чернетка змінилась: перевіряємо її й оновлюємо останню відповідь.
    const refresh = useRef<() => void>(() => {});
    useEffect(() => {
        refresh.current = () => {
            const input = last.current ?? { kind: 'text', text: '' };
            const mine = ++turn.current;
            ask(input)
                .then((result) => {
                    if (mine !== turn.current) return;
                    setBusy(false);
                    onIssues?.(result.issues);
                    if (last.current)
                        setLog((entries) =>
                            entries.map((entry, i) =>
                                i === entries.length - 1
                                    ? { ...entry, result }
                                    : entry,
                            ),
                        );
                })
                .catch(() => {
                    // Без мережі лишається попередня відповідь; «Зберегти» скаже про помилку.
                });
        };
    });
    useEffect(() => {
        if (version === undefined) return;
        const timer = window.setTimeout(() => refresh.current(), 600);

        return () => window.clearTimeout(timer);
    }, [version]);
    useEffect(() => {
        list.current?.scrollTo({ top: list.current.scrollHeight });
    }, [log]);

    const press = (chip: SimChip) => {
        if (chip.fill !== undefined) {
            setText(chip.fill);
            field.current?.focus();

            return;
        }
        void run(chip.input, chip.label);
    };

    return (
        <section
            aria-label={tr('Пробний чат')}
            className={cn('gc-solid-2 flex flex-col rounded-2xl', className)}
        >
            <header className="flex items-center gap-2 px-3.5 pt-3 pb-2">
                <span className="grid size-8 place-items-center rounded-full bg-primary/15 text-primary">
                    <Bot className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                        {name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                        {tr('Пробний чат: бачите лише ви')}
                    </p>
                </div>
                {log.length > 0 && (
                    <button
                        type="button"
                        onClick={() => {
                            last.current = null;
                            setLog([]);
                        }}
                        aria-label={tr('Почати чат спочатку')}
                        title={tr('Почати чат спочатку')}
                        className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:text-foreground"
                    >
                        <RotateCcw className="size-4" />
                    </button>
                )}
            </header>
            <div
                ref={list}
                aria-live="polite"
                className="max-h-[420px] min-h-44 flex-1 space-y-3 overflow-y-auto px-3.5 py-2"
            >
                {log.length === 0 && (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                        {chips.length > 0
                            ? tr(
                                  'Натисніть підказку нижче або напишіть щось — бот відповість так, як у групі.',
                              )
                            : tr(
                                  'Додайте команду чи автовідповідь — і спробуйте її тут.',
                              )}
                    </p>
                )}
                {log.map((entry) => (
                    <Turn
                        key={entry.id}
                        entry={entry}
                        name={name}
                        onButton={(id, label) =>
                            void run({ kind: 'button', text: id }, label)
                        }
                    />
                ))}
                {error && (
                    <p role="alert" className="text-sm text-destructive">
                        {error}
                    </p>
                )}
            </div>
            {chips.length > 0 && (
                <div className="flex flex-wrap gap-1.5 px-3.5 pb-2">
                    {chips.map((chip) => (
                        <button
                            key={chip.input.kind + chip.label}
                            type="button"
                            onClick={() => press(chip)}
                            className="gc-soft-btn max-w-full truncate rounded-full px-3 py-1.5 text-xs font-medium"
                        >
                            {chip.label}
                        </button>
                    ))}
                </div>
            )}
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    const value = text.trim();
                    if (!value || busy) return;
                    setText('');
                    void run({ kind: 'text', text: value }, value);
                }}
                className="flex gap-2 p-3 pt-1"
            >
                <input
                    ref={field}
                    value={text}
                    maxLength={2000}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={tr('Напишіть боту…')}
                    aria-label={tr('Повідомлення боту')}
                    className="input-glass h-10 min-w-0 flex-1 rounded-xl border border-foreground/10 px-3 text-sm"
                />
                <button
                    type="submit"
                    disabled={busy || !text.trim()}
                    aria-label={tr('Надіслати')}
                    className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50"
                >
                    {busy ? (
                        <Loader2 className="size-4 animate-spin" />
                    ) : (
                        <Send className="size-4" />
                    )}
                </button>
            </form>
        </section>
    );
}

function Turn({
    entry: { said, result },
    name,
    onButton,
}: {
    entry: Entry;
    name: string;
    onButton: (id: string, label: string) => void;
}) {
    const { reply } = result;

    return (
        <div className="space-y-1.5">
            {said && (
                <p
                    className={cn(
                        'ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3 py-1.5 text-sm break-words text-primary-foreground',
                        result.status === 'deleted' &&
                            'line-through opacity-50',
                    )}
                >
                    {said}
                </p>
            )}
            {result.note && (
                <p className="text-xs text-muted-foreground">
                    {tr(result.note)}
                </p>
            )}
            {reply && (
                <div className="gc-solid w-fit max-w-[92%] rounded-2xl rounded-bl-md px-3 py-2">
                    <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-primary">
                        {name}
                        {reply.ephemeral && (
                            <span className="font-normal text-muted-foreground">
                                {tr('Бачить лише той, хто викликав')}
                            </span>
                        )}
                    </p>
                    {reply.ai ? (
                        <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
                            <Sparkles className="mt-0.5 size-3.5 shrink-0" />
                            {tr(
                                'Тут ШІ напише відповідь за вашою інструкцією. У пробному чаті його не викликаємо, щоб не витрачати ліміт.',
                            )}
                        </p>
                    ) : (
                        reply.content && (
                            <p className="mt-0.5 text-sm break-words whitespace-pre-wrap text-foreground">
                                {reply.content}
                            </p>
                        )
                    )}
                    {reply.embeds.length > 0 && (
                        <BotEmbeds embeds={reply.embeds} />
                    )}
                    {reply.components.map((row, r) => (
                        <div key={r} className="mt-2 flex flex-wrap gap-1.5">
                            {row.components.map((button, b) =>
                                button.url ? (
                                    <a
                                        key={b}
                                        href={button.url}
                                        target="_blank"
                                        rel="noopener noreferrer nofollow"
                                        className="gc-soft-btn inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-medium"
                                    >
                                        {button.label} ↗
                                    </a>
                                ) : (
                                    <button
                                        key={b}
                                        type="button"
                                        onClick={() =>
                                            onButton(
                                                (
                                                    button.custom_id ?? ''
                                                ).replace(/^gcb:/, ''),
                                                button.label ?? '',
                                            )
                                        }
                                        className={cn(
                                            'inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-medium',
                                            BUTTON[button.style ?? 2],
                                        )}
                                    >
                                        {button.label}
                                    </button>
                                ),
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

/** Підказки пробного чату з налаштувань бота: команди, слова, привітання, пости за розкладом. */
export function chipsFor(config: {
    commands?: { name: string; options?: { name: string }[] }[];
    keywords?: { text: string }[];
    schedule?: { time: string }[];
    welcome?: unknown;
    filter?: { words: string[] } | null;
}): SimChip[] {
    const text = (value: string): SimChip => ({
        label: value,
        input: { kind: 'text', text: value },
    });
    const word = config.filter?.words.find((w) => w.trim() !== '');

    return [
        ...(config.commands ?? [])
            .filter((c) => c.name)
            .map((c) =>
                (c.options ?? []).length > 0
                    ? // Є параметри — людина дописує їх сама.
                      { ...text(`/${c.name}`), fill: `/${c.name} ` }
                    : text(`/${c.name}`),
            ),
        ...(config.keywords ?? [])
            .filter((k) => k.text.trim())
            .map((k) => text(k.text)),
        ...(word ? [text(word)] : []),
        ...(config.welcome
            ? [
                  {
                      label: tr('Привітання'),
                      input: { kind: 'welcome' } as const,
                  },
              ]
            : []),
        ...(config.schedule ?? []).map((post, i) => ({
            label: tr('Пост о {time}', { time: post.time }),
            input: { kind: 'schedule', text: String(i) } as const,
        })),
    ].slice(0, 12);
}
