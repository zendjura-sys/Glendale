import { Bot, CornerDownLeft, ImageUp, LoaderCircle, Search, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/me';
import { useNav } from '@/lib/nav';

type Action = { id: string; label: string; hint: string; href: string; icon: string };
type Hit = { kind: string; title: string; hint: string; href: string };
type Item = { id: string; label: string; hint: string; href: string; action: boolean; ai?: boolean };
/** Відповідь ШІ-помічника: текст із [Назва](/шлях), кнопки дій режиму й статті довідки. */
type Answer = { answer: string; actions?: { label: string; href: string }[]; sources?: { title: string; url: string }[] };

/** Подія, якою кнопка пошуку в шапці відкриває цю панель. */
export const PALETTE_OPEN = 'gc-palette-open';

/** Розбиває відповідь на текст і посилання [Назва](/шлях). */
export function answerParts(text: string): ({ text: string } | { label: string; href: string })[] {
    return text
        .split(/(\[[^\]]+\]\(\/[^)\s]+\))/g)
        .filter(Boolean)
        .map((part) => {
            const link = part.match(/^\[([^\]]+)\]\((\/[^)\s]+)\)$/);
            return link ? { label: link[1], href: link[2] } : { text: part.replace(/\*\*/g, '') };
        });
}

/** Сайтове посилання людини («/нік») — у програмі сторінка профілю «/u/нік». */
export function pcPath(hit: { kind?: string; href: string }): string {
    return hit.kind === 'user' && /^\/[^/]+$/.test(hit.href) ? `/u${hit.href}` : hit.href;
}

/**
 * Командний пошук Ctrl+K, як на сайті: люди, ігри, сервери, сім’ї, кіно та дії режиму
 * («Почати ефір», «Знайти паті»…). Список дій — з сервера, лише з розділів поточного режиму.
 */
export function CommandPalette() {
    const nav = useNav();
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState('');
    const [items, setItems] = useState<Item[]>([]);
    const [active, setActive] = useState(0);
    const [ai, setAi] = useState<{ q: string; busy: boolean; res?: Answer } | null>(null);
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent): void => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setOpen((v) => !v);
            }
        };
        const onOpen = (): void => setOpen(true);
        window.addEventListener('keydown', onKey, true);
        window.addEventListener(PALETTE_OPEN, onOpen);
        return () => {
            window.removeEventListener('keydown', onKey, true);
            window.removeEventListener(PALETTE_OPEN, onOpen);
        };
    }, []);

    useEffect(() => {
        if (!open) return;
        setQ('');
        setActive(0);
        setAi(null);
        requestAnimationFrame(() => input.current?.focus());
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const query = q.trim();
        const timer = window.setTimeout(() => {
            api<{ actions?: Action[]; hits?: Hit[] }>('GET', `/api/v1/site/search/quick?q=${encodeURIComponent(query)}`)
                .then((r) => {
                    setItems([
                        ...(r.actions ?? []).map((a) => ({ id: `a-${a.id}`, label: a.label, hint: a.hint, href: a.href, action: true })),
                        // «Що нового в друзів?», «знайди паті в CS2 на вечір» — питання ШІ-помічнику.
                        ...(query.length >= 2 ? [{ id: 'ask-ai', label: 'Спитати ШІ-помічника', hint: query, href: '', action: false, ai: true }] : []),
                        ...(query.length >= 2 ? (r.hits ?? []).slice(0, 8) : []).map((h, i) => ({ id: `h-${i}`, label: h.title, hint: h.hint, href: pcPath(h), action: false })),
                    ]);
                    setActive(0);
                })
                .catch(() => setItems([]));
        }, 160);
        return () => window.clearTimeout(timer);
    }, [q, open]);

    const { me } = useMe();
    const shotOn = !!me?.plugins?.screenshot_search;
    const [shot, setShot] = useState<string | null>(null);
    if (!open) return null;
    const ask = (question: string): void => {
        setAi({ q: question, busy: true });
        api<Answer>('POST', '/api/v1/site/help-assistant', { question })
            .then((res) => setAi({ q: question, busy: false, res }))
            .catch(() => setAi({ q: question, busy: false, res: { answer: 'Не вдалося отримати відповідь. Спробуйте ще раз.' } }));
    };
    /** Пошук за скріншотом: ШІ впізнає гру, сервер чи фільм. Можна вставити Ctrl+V прямо в поле. */
    const byScreenshot = async (file: File): Promise<void> => {
        setShot('Впізнаємо скріншот…');
        try {
            const r = await api<{ found: boolean; message: string; href?: string | null; name?: string }>('POST', '/api/v1/site/search/screenshot', {
                __form: true,
                fields: {},
                files: [{ field: 'image', name: file.name || 'screenshot.png', type: file.type, data: await file.arrayBuffer() }],
            });
            setShot(r.message);
            if (r.href) go(r.href);
            else if (r.found && r.name) setQ(r.name);
        } catch (e) {
            setShot((e as Error).message);
        }
    };
    const go = (href: string): void => {
        setOpen(false);
        nav.go(pcPath({ href }));
    };
    const run = (item: Item | undefined): void => {
        if (!item) return;
        if (item.ai) {
            ask(item.hint);
            return;
        }
        go(item.href);
    };
    return (
        <div className="absolute inset-0 z-[60] flex items-start justify-center bg-black/45 pt-[12vh] backdrop-blur-sm" onClick={() => setOpen(false)}>
            <div role="dialog" aria-label="Командний пошук" className="no-drag w-[560px] max-w-[92%] overflow-hidden rounded-2xl bg-gc-pop ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-2.5 border-b border-white/10 px-4">
                    <Search size={17} className="text-white/65" />
                    <input
                        ref={input}
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                setActive((i) => Math.min(items.length - 1, i + 1));
                            } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                setActive((i) => Math.max(0, i - 1));
                            } else if (e.key === 'Enter') {
                                e.preventDefault();
                                if (ai && q.trim().length >= 2) ask(q.trim());
                                else run(items[active]);
                            } else if (e.key === 'Escape') {
                                e.stopPropagation();
                                setOpen(false);
                            }
                        }}
                        onPaste={(e) => {
                            const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
                            if (shotOn && file) {
                                e.preventDefault();
                                void byScreenshot(file);
                            }
                        }}
                        placeholder="Люди, ігри, сім’ї, кіно чи дія…"
                        aria-label="Що шукаємо"
                        className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-white/55"
                    />
                    {shotOn && (
                        <label title="Пошук за скріншотом: ШІ впізнає гру, сервер чи фільм (або вставте Ctrl+V)" className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-white/65 hover:bg-white/10 hover:text-white">
                            <ImageUp size={16} />
                            <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void byScreenshot(e.target.files[0])} />
                        </label>
                    )}
                    <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-white/65">Esc</kbd>
                </div>
                {shot && <p className="border-b border-white/10 px-4 py-2 text-xs text-white/70">{shot}</p>}
                {ai ? (
                    <div className="max-h-[55vh] overflow-y-auto p-4 text-sm" aria-live="polite">
                        <p className="mb-2 flex items-center gap-2 text-xs text-white/65">
                            <Bot size={14} className="text-gc-accent" /> ШІ-помічник GameCon · «{ai.q}»
                        </p>
                        {ai.busy ? (
                            <p className="flex items-center gap-2 text-white/65">
                                <LoaderCircle size={15} className="animate-spin" /> Думаю…
                            </p>
                        ) : (
                            <>
                                <p className="leading-relaxed whitespace-pre-line text-white/85">
                                    {answerParts(ai.res?.answer ?? '').map((part, i) =>
                                        'href' in part ? (
                                            <button key={i} type="button" onClick={() => go(part.href)} className="text-gc-accent hover:underline">
                                                {part.label}
                                            </button>
                                        ) : (
                                            <span key={i}>{part.text}</span>
                                        ),
                                    )}
                                </p>
                                <div className="mt-3 flex flex-wrap gap-1.5">
                                    {(ai.res?.actions ?? []).map((a) => (
                                        <button key={a.href} type="button" onClick={() => go(a.href)} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-gc-accent/20 px-2.5 text-xs font-medium text-white hover:bg-gc-accent/30">
                                            <Zap size={13} className="text-gc-accent" /> {a.label}
                                        </button>
                                    ))}
                                    {(ai.res?.sources ?? []).map((s) => (
                                        <button key={s.url} type="button" onClick={() => go(s.url)} className="inline-flex h-8 items-center rounded-lg bg-white/[0.06] px-2.5 text-xs text-white/70 hover:text-white">
                                            {s.title}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                ) : (
                <ul role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
                    {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-white/65">{q.trim().length >= 2 ? 'Нічого не знайшли' : 'Почніть вводити'}</li>}
                    {items.map((item, i) => (
                        <li key={item.id} role="option" aria-selected={i === active}>
                            <button
                                type="button"
                                onMouseEnter={() => setActive(i)}
                                onClick={() => run(item)}
                                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${i === active ? 'bg-gc-accent/20 text-white' : 'text-white/75'}`}
                            >
                                {item.ai ? <Bot size={15} className="text-gc-accent" /> : item.action ? <Zap size={15} className="text-gc-accent" /> : <Search size={15} className="text-white/65" />}
                                <span className="flex-1 truncate">{item.label}</span>
                                <span className="text-xs text-white/65">{item.hint}</span>
                                {i === active && <CornerDownLeft size={13} className="text-white/65" />}
                            </button>
                        </li>
                    ))}
                </ul>
                )}
            </div>
        </div>
    );
}
