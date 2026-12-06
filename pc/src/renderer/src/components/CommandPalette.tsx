import { CornerDownLeft, Search, Zap } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useNav } from '@/lib/nav';

type Action = { id: string; label: string; hint: string; href: string; icon: string };
type Hit = { kind: string; title: string; hint: string; href: string };
type Item = { id: string; label: string; hint: string; href: string; action: boolean };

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
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent): void => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setOpen((v) => !v);
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, []);

    useEffect(() => {
        if (!open) return;
        setQ('');
        setActive(0);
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
                        ...(query.length >= 2 ? (r.hits ?? []).slice(0, 8) : []).map((h, i) => ({ id: `h-${i}`, label: h.title, hint: h.hint, href: pcPath(h), action: false })),
                    ]);
                    setActive(0);
                })
                .catch(() => setItems([]));
        }, 160);
        return () => window.clearTimeout(timer);
    }, [q, open]);

    if (!open) return null;
    const run = (item: Item | undefined): void => {
        if (!item) return;
        setOpen(false);
        nav.go(item.href);
    };
    return (
        <div className="absolute inset-0 z-[60] flex items-start justify-center bg-black/45 pt-[12vh] backdrop-blur-sm" onClick={() => setOpen(false)}>
            <div role="dialog" aria-label="Командний пошук" className="no-drag w-[560px] max-w-[92%] overflow-hidden rounded-2xl bg-obsidian-solid/95 ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-2.5 border-b border-white/10 px-4">
                    <Search size={17} className="text-white/45" />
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
                                run(items[active]);
                            } else if (e.key === 'Escape') {
                                e.stopPropagation();
                                setOpen(false);
                            }
                        }}
                        placeholder="Люди, ігри, сім’ї, кіно чи дія…"
                        aria-label="Що шукаємо"
                        className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-white/35"
                    />
                    <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/45">Esc</kbd>
                </div>
                <ul role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
                    {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-white/40">{q.trim().length >= 2 ? 'Нічого не знайшли' : 'Почніть вводити'}</li>}
                    {items.map((item, i) => (
                        <li key={item.id} role="option" aria-selected={i === active}>
                            <button
                                type="button"
                                onMouseEnter={() => setActive(i)}
                                onClick={() => run(item)}
                                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${i === active ? 'bg-[#6b8afd]/20 text-white' : 'text-white/75'}`}
                            >
                                {item.action ? <Zap size={15} className="text-[#6b8afd]" /> : <Search size={15} className="text-white/40" />}
                                <span className="flex-1 truncate">{item.label}</span>
                                <span className="text-xs text-white/40">{item.hint}</span>
                                {i === active && <CornerDownLeft size={13} className="text-white/40" />}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
