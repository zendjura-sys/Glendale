import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from '@/components/ui';
import { api } from '@/lib/api';
import { useEscape } from '@/lib/escape';
import { useNav } from '@/lib/nav';

type Person = { id: number; username: string; name: string; avatar_url: string | null; reaction: string; friend: boolean };
type Page = { people: Person[]; next: number | null };

/** Емоції записів приходять ключами, повідомлень — самими емодзі. */
const GLYPHS: Record<string, string> = { like: '❤️', fire: '🔥', laugh: '😂', gg: '🎮', sad: '😢', love: '😍', wow: '😮', clap: '👏', skull: '💀', crown: '👑' };
export const reactionGlyph = (key: string): string => GLYPHS[key] ?? key;

const WIDTH = 260;
const HEIGHT = 280;

/** Де відкрити список: над кнопкою, а якщо там тісно — під нею; завжди в межах вікна. */
export function placeList(rect: { left: number; top: number; bottom: number }, view: { width: number; height: number }): { left: number; top?: number; bottom?: number; maxHeight: number } {
    const left = Math.max(8, Math.min(rect.left, view.width - WIDTH - 8));
    const above = rect.top - 14;
    const below = view.height - rect.bottom - 14;
    return above >= Math.min(HEIGHT, below) ? { left, bottom: view.height - rect.top + 6, maxHeight: Math.min(HEIGHT, above) } : { left, top: rect.bottom + 6, maxHeight: Math.min(HEIGHT, below) };
}

/** Наведіть на реакцію (або станьте на неї з клавіатури) — побачите, хто її поставив. Друзі вгорі, по 50 людей. */
export function Reactors({ path, reaction, disabled = false, children }: { path: string; reaction?: string; disabled?: boolean; children: ReactNode }) {
    const nav = useNav();
    const box = useRef<HTMLSpanElement>(null);
    const timer = useRef<number | null>(null);
    const asked = useRef(0);
    const [place, setPlace] = useState<ReturnType<typeof placeList> | null>(null);
    const [people, setPeople] = useState<Person[]>([]);
    const [next, setNext] = useState<number | null>(null);
    const [note, setNote] = useState<string | null>(null);

    const load = (page: number): void => {
        const mine = ++asked.current;
        const query = new URLSearchParams({ page: String(page), ...(reaction ? { reaction } : {}) });
        api<Page>('GET', `/api/v1/site${path}?${query}`)
            .then((data) => {
                if (mine !== asked.current) return;
                setPeople((now) => (page === 1 ? data.people : [...now, ...data.people]));
                setNext(data.next);
                setNote(data.people.length || page > 1 ? null : 'Реакцій ще немає.');
            })
            .catch((e: Error) => mine === asked.current && setNote(e.message));
    };
    const wait = (ms: number, run: () => void): void => {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(run, ms);
    };
    const open = (): void => {
        if (disabled) return;
        wait(350, () => {
            if (place !== null || !box.current) return;
            setPeople([]);
            setNote('Завантажуємо…');
            setPlace(placeList(box.current.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }));
            load(1);
        });
    };
    const close = (): void => {
        asked.current++;
        setPlace(null);
    };
    useEscape(close, place !== null);
    useEffect(
        () => () => {
            if (timer.current) window.clearTimeout(timer.current);
        },
        [],
    );

    return (
        <span ref={box} className="inline-flex" onMouseEnter={open} onMouseLeave={() => wait(180, close)} onFocus={open} onBlur={() => wait(180, close)}>
            {children}
            {place &&
                createPortal(
                    <div role="dialog" aria-label="Хто поставив реакцію" style={{ ...place, width: WIDTH }} className="fixed z-50 overflow-y-auto rounded-xl bg-gc-pop p-1.5 text-sm text-ink ring-1 ring-ink/10">
                        {note && <p className="px-2 py-1.5 text-ink/65">{note}</p>}
                        {people.map((p) => (
                            <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                    close();
                                    nav.go(`/u/${p.username}`);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-ink/[0.07]"
                            >
                                <Avatar user={p} size={26} />
                                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                                {p.friend && <span className="text-xs text-ink/65">друг</span>}
                                <span>{reactionGlyph(p.reaction)}</span>
                            </button>
                        ))}
                        {next !== null && (
                            <button type="button" onClick={() => load(next)} className="w-full rounded-lg px-2 py-2 text-center text-ink/75 hover:bg-ink/[0.07]">
                                Показати ще
                            </button>
                        )}
                    </div>,
                    document.body,
                )}
        </span>
    );
}
