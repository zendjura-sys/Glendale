import { Bot, Send, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';

/** Команда «/» бота в бесіді (як на сайті й в Android). */
export type BotOption = {
    name: string;
    type: number;
    description?: string | null;
    required?: boolean;
    choices?: { name: string; value: string | number }[] | null;
};
export type BotCommand = {
    id: number;
    name: string;
    description?: string | null;
    options?: BotOption[] | null;
    bot: { name: string; avatar?: string | null };
};
export type OptionValues = Record<string, string | number | boolean>;

/** Команди, що підходять під введене «/ро…» (до 8). Після пробілу — лише точна назва. */
export function slashMatches(commands: BotCommand[], input: string): BotCommand[] {
    if (!input.startsWith('/') || input.includes('\n')) return [];
    const query = input.slice(1).split(' ')[0].toLowerCase();
    if (input.includes(' ') && !commands.some((c) => c.name === query)) return [];
    return commands.filter((c) => c.name.startsWith(query)).slice(0, 8);
}

/** Значення поля з тексту: числа — числом, «так/ні» — булевим, порожнє — пропуск. */
export function optionValue(option: BotOption, raw: string): string | number | boolean | undefined {
    const value = raw.trim();
    if (value === '') return undefined;
    if (option.type === 5) return value === 'true';
    if (option.type === 4 || option.type === 10) {
        const n = Number(value.replace(',', '.'));
        return Number.isFinite(n) ? (option.type === 4 ? Math.trunc(n) : n) : value;
    }
    return value;
}

/** Чи бракує обов’язкових полів. */
export function missingRequired(options: BotOption[], values: OptionValues): boolean {
    return options.some((o) => o.required && (values[o.name] === undefined || values[o.name] === ''));
}

function BotFace({ bot, size }: { bot: BotCommand['bot']; size: number }) {
    return bot.avatar ? (
        <img src={bot.avatar} alt="" className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size }} />
    ) : (
        <span className="grid shrink-0 place-items-center rounded-lg bg-indigo-500/20 text-indigo-300" style={{ width: size, height: size }}>
            <Bot size={size * 0.55} strokeWidth={1.8} />
        </span>
    );
}

/** Меню команд над полем: мишка або ↑/↓ і Enter/Tab. */
export function BotSlashMenu({ commands, active, onPick, onHover }: { commands: BotCommand[]; active: number; onPick: (c: BotCommand) => void; onHover: (i: number) => void }) {
    return (
        <div role="listbox" aria-label="Команди ботів" className="absolute bottom-12 left-0 right-0 z-10 max-h-64 overflow-y-auto rounded-xl bg-[#171a22] p-1 shadow-xl ring-1 ring-white/10">
            <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold tracking-wider text-white/40 uppercase">Команди ботів</p>
            {commands.map((c, i) => (
                <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => onHover(i)}
                    onClick={() => onPick(c)}
                    className={`no-drag flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left ${i === active ? 'bg-white/[0.08]' : ''}`}
                >
                    <BotFace bot={c.bot} size={26} />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">
                            /{c.name}
                            {(c.options ?? []).map((o) => (
                                <span key={o.name} className="ml-1 font-normal text-white/35">
                                    {o.required ? `<${o.name}>` : `[${o.name}]`}
                                </span>
                            ))}
                        </span>
                        {c.description && <span className="block truncate text-[11px] text-white/45">{c.description}</span>}
                    </span>
                    <span className="shrink-0 text-[11px] text-white/35">{c.bot.name}</span>
                </button>
            ))}
        </div>
    );
}

/** Поля команди (з’являються над полем введення, коли в команди є параметри). */
export function BotCommandForm({ command, busy, onSend, onClose }: { command: BotCommand; busy: boolean; onSend: (values: OptionValues) => void; onClose: () => void }) {
    const options = command.options ?? [];
    const [values, setValues] = useState<OptionValues>({});
    const set = (name: string, value: string | number | boolean | undefined): void =>
        setValues((v) => {
            const next = { ...v };
            if (value === undefined) delete next[name];
            else next[name] = value;
            return next;
        });
    const submit = (e: FormEvent): void => {
        e.preventDefault();
        if (!missingRequired(options, values)) onSend(values);
    };
    const chip = (active: boolean): string => `no-drag rounded-full px-2.5 py-1 text-[12px] ring-1 ${active ? 'bg-neon-violet/70 ring-transparent' : 'ring-white/15 hover:bg-white/5'}`;
    return (
        <form
            onSubmit={submit}
            onKeyDown={(e) => e.key === 'Escape' && onClose()}
            className="absolute bottom-12 left-0 right-0 z-10 space-y-2 rounded-xl bg-[#171a22] p-3 shadow-xl ring-1 ring-white/10"
        >
            <div className="flex items-center gap-2">
                <BotFace bot={command.bot} size={24} />
                <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold">/{command.name}</span>
                    {command.description && <span className="block truncate text-[11px] text-white/45">{command.description}</span>}
                </span>
                <button type="button" aria-label="Скасувати" onClick={onClose} className="no-drag grid h-7 w-7 place-items-center rounded-full text-white/50 hover:text-white">
                    <X size={14} />
                </button>
            </div>
            {options.map((o, i) => (
                <label key={o.name} className="block">
                    <span className="mb-1 block text-[11px] text-white/55">
                        {o.name}
                        {o.required && <span className="text-rose-400"> *</span>}
                        {o.description && <span className="text-white/35"> · {o.description}</span>}
                    </span>
                    {o.type === 5 ? (
                        <span className="flex gap-1.5">
                            {[
                                ['Так', true],
                                ['Ні', false],
                            ].map(([label, v]) => (
                                <button key={String(v)} type="button" className={chip(values[o.name] === v)} onClick={() => set(o.name, v as boolean)}>
                                    {label}
                                </button>
                            ))}
                        </span>
                    ) : o.choices && o.choices.length > 0 ? (
                        <span className="flex flex-wrap gap-1.5">
                            {o.choices.map((c) => (
                                <button key={String(c.value)} type="button" className={chip(values[o.name] === c.value)} onClick={() => set(o.name, c.value)}>
                                    {c.name}
                                </button>
                            ))}
                        </span>
                    ) : (
                        <input
                            autoFocus={i === 0}
                            inputMode={o.type === 4 || o.type === 10 ? 'decimal' : undefined}
                            placeholder={o.type === 6 ? 'ID або нік людини' : undefined}
                            onChange={(e) => set(o.name, optionValue(o, e.target.value))}
                            className="no-drag w-full rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-sm ring-1 ring-white/10 outline-none placeholder:text-white/30 focus:ring-neon-violet/50"
                        />
                    )}
                </label>
            ))}
            <button
                type="submit"
                disabled={busy || missingRequired(options, values)}
                className="no-drag inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-neon-violet/80 py-1.5 text-[13px] font-semibold disabled:opacity-40"
            >
                <Send size={13} strokeWidth={1.8} />
                Надіслати команду
            </button>
        </form>
    );
}
