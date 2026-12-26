import { thumb } from '@/lib/thumb';
import { Bot, Send, X } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { BotCommandItem } from '@/types/messenger';

export type SlashValues = Record<string, string | number | boolean>;

/** Підходящі команди для тексту «/по…». */
export function slashMatches(
    body: string,
    commands: BotCommandItem[],
): BotCommandItem[] {
    if (!body.startsWith('/') || /\s/.test(body) || commands.length === 0) {
        return [];
    }
    const query = body.slice(1).toLowerCase();

    return commands.filter((c) => c.name.startsWith(query)).slice(0, 8);
}

function BotIcon({ bot }: { bot: BotCommandItem['bot'] }) {
    return bot.avatar ? (
        <img
            src={thumb(bot.avatar, 160)}
            alt=""
            className="size-6 rounded-full"
        />
    ) : (
        <span className="flex size-6 items-center justify-center rounded-full bg-primary/20 text-sky-400">
            <Bot className="size-3.5" />
        </span>
    );
}

export function SlashMenu({
    commands,
    active,
    onPick,
}: {
    commands: BotCommandItem[];
    active: number;
    onPick: (command: BotCommandItem) => void;
}) {
    if (commands.length === 0) return null;

    return (
        <div
            role="listbox"
            aria-label={tr('Команди ботів')}
            className="gc-solid-2 absolute right-0 bottom-full left-0 z-30 mb-2 max-h-72 overflow-y-auto rounded-xl border border-white/10 p-1 shadow-xl"
        >
            <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-white/45 uppercase">
                {tr('Команди ботів')}
            </p>
            {commands.map((command, index) => (
                <button
                    key={command.id}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    onMouseDown={(event) => {
                        event.preventDefault();
                        onPick(command);
                    }}
                    className={cn(
                        'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left',
                        index === active ? 'bg-white/10' : 'hover:bg-white/5',
                    )}
                >
                    <BotIcon bot={command.bot} />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-white">
                            /{command.name}
                            {command.options.map((o) => (
                                <span
                                    key={o.name}
                                    className="ml-1.5 text-xs font-normal text-white/45"
                                >
                                    {o.name}
                                    {o.required ? '' : '?'}
                                </span>
                            ))}
                        </span>
                        <span className="block truncate text-xs text-white/55">
                            {command.description}
                        </span>
                    </span>
                    <span className="shrink-0 text-[11px] text-white/40">
                        {command.bot.name}
                    </span>
                </button>
            ))}
        </div>
    );
}

/** Параметри обраної команди: поля за типом (рядок, число, так/ні, людина). */
export function SlashForm({
    command,
    people,
    onSubmit,
    onCancel,
}: {
    command: BotCommandItem;
    people: { id: number; name: string }[];
    onSubmit: (values: SlashValues) => void;
    onCancel: () => void;
}) {
    const [values, setValues] = useState<SlashValues>({});
    const set = (name: string, value: string | number | boolean) =>
        setValues((current) => ({ ...current, [name]: value }));
    const missing = command.options.some(
        (o) =>
            o.required &&
            (values[o.name] === undefined || values[o.name] === ''),
    );

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!missing) onSubmit(values);
    };

    return (
        <form
            onSubmit={submit}
            className="gc-solid-2 mb-2 rounded-xl border border-white/10 p-3"
        >
            <div className="mb-2 flex items-center gap-2">
                <BotIcon bot={command.bot} />
                <p className="min-w-0 flex-1 truncate text-sm">
                    <span className="font-semibold text-white">
                        /{command.name}
                    </span>{' '}
                    <span className="text-white/50">{command.description}</span>
                </p>
                <button
                    type="button"
                    onClick={onCancel}
                    aria-label={tr('Скасувати')}
                    className="rounded-full p-1 text-white/50 hover:bg-white/10 hover:text-white"
                >
                    <X className="size-4" />
                </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
                {command.options.map((option, index) => (
                    <label key={option.name} className="grid gap-1 text-xs">
                        <span className="text-white/60">
                            {option.name}
                            {option.required && (
                                <span className="text-red-400"> *</span>
                            )}
                            {option.description && (
                                <span className="text-white/35">
                                    {' '}
                                    · {option.description}
                                </span>
                            )}
                        </span>
                        {option.type === 5 ? (
                            <select
                                value={String(values[option.name] ?? '')}
                                onChange={(e) =>
                                    set(option.name, e.target.value === 'true')
                                }
                                className="h-9 rounded-lg border border-white/10 bg-black/30 px-2 text-sm text-white"
                            >
                                <option value="" disabled>
                                    {tr('Оберіть')}
                                </option>
                                <option value="true">{tr('Так')}</option>
                                <option value="false">{tr('Ні')}</option>
                            </select>
                        ) : option.type === 6 ? (
                            <select
                                value={String(values[option.name] ?? '')}
                                onChange={(e) =>
                                    set(option.name, e.target.value)
                                }
                                className="h-9 rounded-lg border border-white/10 bg-black/30 px-2 text-sm text-white"
                            >
                                <option value="" disabled>
                                    {tr('Оберіть людину')}
                                </option>
                                {people.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        ) : option.choices && option.choices.length > 0 ? (
                            <select
                                value={String(values[option.name] ?? '')}
                                onChange={(e) =>
                                    set(option.name, e.target.value)
                                }
                                className="h-9 rounded-lg border border-white/10 bg-black/30 px-2 text-sm text-white"
                            >
                                <option value="" disabled>
                                    {tr('Оберіть')}
                                </option>
                                {option.choices.map((c) => (
                                    <option
                                        key={String(c.value)}
                                        value={c.value}
                                    >
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <input
                                type={
                                    option.type === 4 || option.type === 10
                                        ? 'number'
                                        : 'text'
                                }
                                step={option.type === 10 ? 'any' : 1}
                                autoFocus={index === 0}
                                value={String(values[option.name] ?? '')}
                                onChange={(e) =>
                                    set(
                                        option.name,
                                        (option.type === 4 ||
                                            option.type === 10) &&
                                            e.target.value !== ''
                                            ? Number(e.target.value)
                                            : e.target.value,
                                    )
                                }
                                className="h-9 rounded-lg border border-white/10 bg-black/30 px-2.5 text-sm text-white"
                            />
                        )}
                    </label>
                ))}
            </div>
            <div className="mt-2.5 flex justify-end">
                <button
                    type="submit"
                    disabled={missing}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
                >
                    <Send className="size-4" />
                    {tr('Надіслати команду')}
                </button>
            </div>
        </form>
    );
}
