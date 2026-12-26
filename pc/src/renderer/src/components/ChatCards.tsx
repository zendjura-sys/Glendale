import { ArrowUpRight, Clapperboard, Gamepad2, MessageSquareText, Music2, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Cover } from '@/components/kit';
import { api } from '@/lib/api';
import { useNav } from '@/lib/nav';

export type ChatCard = { kind: string; id: number; title: string; hint: string; href: string; image: string | null; tags?: string[] };
export type CardKind = 'movie' | 'track' | 'game';

const ICONS = { movie: Clapperboard, track: Music2, game: Gamepad2 } as const;

/** Блок у чаті: постер, назва, жанри й кнопка на джерело — замість посилання текстом. */
export function ChatCardBlock({ card, conversationId, onJump }: { card: ChatCard; conversationId?: number; onJump?: (id: number) => void }) {
    const nav = useNav();
    const tall = card.kind === 'movie' || card.kind === 'game';
    const Icon = card.kind === 'message' ? MessageSquareText : (ICONS[card.kind as CardKind] ?? Search);
    return (
        <div className="mb-1 flex gap-2.5 rounded-xl bg-black/20 p-2 ring-1 ring-white/10">
            <Cover
                src={card.image}
                className={`shrink-0 rounded-lg ${tall ? 'h-[72px] w-[50px]' : 'h-[50px] w-[50px]'} ${card.kind === 'profile' ? 'rounded-full' : ''}`}
                fallback={<Icon size={18} strokeWidth={1.6} />}
            />
            <div className="min-w-0 flex-1">
                {card.hint && <p className="truncate text-[11px] text-white/65">{card.hint}</p>}
                <p className="truncate text-[13px] font-semibold">{card.title}</p>
                {!!card.tags?.length && (
                    <div className="mt-1 flex flex-wrap gap-1">
                        {card.tags.map((t) => (
                            <span key={t} className="rounded-full bg-white/10 px-1.5 text-[11px] text-white/70">
                                {t}
                            </span>
                        ))}
                    </div>
                )}
                <button
                    type="button"
                    onClick={() => (onJump && card.href === `/messages/${conversationId}?m=${card.id}` ? onJump(card.id) : nav.go(card.href))}
                    className="no-drag mt-1.5 inline-flex items-center gap-1 rounded-full bg-gc-accent/80 px-2.5 py-0.5 text-[11px] font-semibold"
                >
                    Відкрити <ArrowUpRight size={12} strokeWidth={1.8} />
                </button>
            </div>
        </div>
    );
}

export const CARD_KINDS: { kind: CardKind; label: string; module: string }[] = [
    { kind: 'movie', label: 'Кіно', module: 'cinema' },
    { kind: 'track', label: 'Музика', module: 'music' },
    { kind: 'game', label: 'Гра', module: 'games' },
];

/** Пошук кіно, музики чи гри: обраний ресурс іде в чат блоком, без посилання. */
export function ChatCardPicker({ kind, onPick, onClose }: { kind: CardKind; onPick: (card: ChatCard) => void; onClose: () => void }) {
    const [q, setQ] = useState('');
    const [hits, setHits] = useState<ChatCard[] | null>(null);
    useEffect(() => {
        let alive = true;
        if (q.trim().length < 2) {
            setHits([]);
            return;
        }
        setHits(null);
        const t = setTimeout(() => {
            void api<{ cards: ChatCard[] }>('GET', `/api/v1/messages/cards?kind=${kind}&q=${encodeURIComponent(q.trim())}`)
                .then((r) => alive && setHits(r.cards ?? []))
                .catch(() => alive && setHits([]));
        }, 250);
        return () => {
            alive = false;
            clearTimeout(t);
        };
    }, [kind, q]);
    const label = CARD_KINDS.find((k) => k.kind === kind)?.label ?? '';
    return (
        <div className="absolute inset-x-0 bottom-12 z-10 rounded-2xl bg-gc-pop p-2 shadow-xl ring-1 ring-white/10">
            <div className="mb-1.5 flex items-center gap-2">
                <Search size={14} className="text-white/65" />
                <input
                    autoFocus
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && onClose()}
                    placeholder={`Пошук: ${label.toLowerCase()}`}
                    className="no-drag min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/55"
                />
                <button type="button" onClick={onClose} className="no-drag text-xs text-white/65 hover:text-white">
                    Закрити
                </button>
            </div>
            <ul className="max-h-56 space-y-0.5 overflow-y-auto">
                {(hits ?? []).map((c) => (
                    <li key={`${c.kind}${c.id}`}>
                        <button type="button" onClick={() => onPick(c)} className="no-drag flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white/5">
                            <Cover src={c.image} className="h-9 w-9 shrink-0 rounded-md" />
                            <span className="min-w-0">
                                <span className="block truncate text-[13px] font-semibold">{c.title}</span>
                                <span className="block truncate text-[11px] text-white/65">{c.hint}</span>
                            </span>
                        </button>
                    </li>
                ))}
                {hits !== null && hits.length === 0 && <li className="px-1.5 py-2 text-xs text-white/65">{q.trim().length < 2 ? 'Введіть назву — хоча б дві літери.' : 'Нічого не знайшли.'}</li>}
                {hits === null && <li className="px-1.5 py-2 text-xs text-white/65">Шукаємо…</li>}
            </ul>
        </div>
    );
}
