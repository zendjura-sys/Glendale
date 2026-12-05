import type { LucideIcon } from 'lucide-react';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { money } from '@/components/kit';

// Картинки розділів — ті самі, що на сайті (scripts/family-section-art.cjs).
const art = import.meta.glob<string>('../../assets/family-sections/*.webp', { eager: true, query: '?url', import: 'default' });
export const sectionArt = (key: string): string | undefined => art[`../../assets/family-sections/${key}.webp`];

export type SectionCard = {
    id: string;
    label: string;
    icon: LucideIcon;
    /** Що зараз у розділі: головне число чи подія. */
    value?: string | null;
    note: string;
    hot?: boolean;
    wide?: boolean;
    /** Назва картинки, якщо інша, ніж [id] (внески клану → bank). */
    art?: string;
};

/** Ряди по [cols] колонок завжди повні: бракує — ширшими стають гарячі, потім решта. */
export function fillRows<T extends SectionCard>(cards: T[], cols = 6): T[] {
    const units = () => cards.reduce((sum, c) => sum + (c.wide ? 2 : 1), 0);
    for (const c of [...cards.filter((c) => c.hot), ...cards]) {
        if (units() % cols === 0) break;
        c.wide = true;
    }
    for (const c of [...cards].reverse()) {
        if (units() % cols === 0) break;
        if (c.wide) c.wide = false;
    }
    return cards;
}

/**
 * Розділи сім’ї як бенто з живих карток-картинок, як на сайті: картинка на всю картку,
 * назва внизу на розмитті, у куті — що зараз. Клік розкриває розділ просто тут: решта
 * карток стискаються до квадратиків 1:1 (текст плавно зникає), розкриту закриває неоновий ×.
 */
export function SectionCards({ cards, open, onOpen, children }: { cards: SectionCard[]; open: string | null; onOpen: (id: string | null) => void; children: ReactNode }) {
    const openRef = useRef<HTMLElement>(null);
    useEffect(() => {
        if (open) openRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [open]);
    const opened = cards.find((c) => c.id === open);
    return (
        <div className={`pc-family-tiles ${opened ? 'is-open' : ''}`}>
            {cards.map((c) =>
                c.id === open ? (
                    <section key={c.id} ref={openRef} className="pc-family-card pc-family-card--open" aria-label={c.label}>
                        <div className="pc-family-card__banner">
                            <Art id={c.art ?? c.id} />
                            <span className="pc-family-card__foot">
                                <span className="pc-family-card__title">
                                    <c.icon size={20} />
                                    {c.label}
                                </span>
                                <span className="pc-family-card__note">{[c.value, c.note].filter(Boolean).join(' · ')}</span>
                            </span>
                            <button type="button" className="pc-neon-close" aria-label="Закрити розділ" title="Закрити розділ" onClick={() => onOpen(null)}>
                                <X size={22} />
                            </button>
                        </div>
                        <div className="pc-family-card__body">{children}</div>
                    </section>
                ) : (
                    <button
                        key={c.id}
                        type="button"
                        onClick={() => onOpen(c.id)}
                        title={opened ? c.label : undefined}
                        aria-expanded={false}
                        className={`pc-family-card ${c.hot ? 'is-hot' : ''} ${!opened && c.wide ? 'is-wide' : ''}`}
                    >
                        <Art id={c.art ?? c.id} />
                        {c.value && <span className="pc-family-card__value">{c.value}</span>}
                        <span className="pc-family-card__foot">
                            <span className="pc-family-card__title">
                                <c.icon size={16} />
                                <span className="truncate">{c.label}</span>
                            </span>
                            <span className="pc-family-card__note">{c.note}</span>
                        </span>
                    </button>
                ),
            )}
        </div>
    );
}

function Art({ id }: { id: string }) {
    const src = sectionArt(id);
    return src ? <img src={src} alt="" className="pc-family-card__art" draggable={false} /> : null;
}

export type FamilyHero = { week_reports: number; week_reward: number; active: number; days: number[]; score: number; place: number | null; age_days: number };

/** Обкладинка огляду: місце в сезоні, очки, вік сім’ї, головні числа тижня й активність по днях. */
export function FamilyHeroCard({ hero, treasury }: { hero: FamilyHero; treasury: number | null }) {
    const max = Math.max(1, ...hero.days);
    const chips = [hero.place ? `#${hero.place} у сезоні` : null, `${hero.score} очок`, `${hero.age_days} дн. разом`].filter(Boolean);
    const stats: [string, string][] = [
        ...(treasury !== null ? [['Скарбниця', money(treasury)] as [string, string]] : []),
        ['Виплачено за тиждень', money(hero.week_reward)],
        ['Звітів схвалено', String(hero.week_reports)],
        ['Активні', String(hero.active)],
    ];
    return (
        <section className="pc-family-hero">
            <Art id="hero" />
            <div className="pc-family-hero__body">
                <div className="flex flex-wrap gap-1.5">
                    {chips.map((c) => (
                        <span key={c} className="pc-family-hero__chip">
                            {c}
                        </span>
                    ))}
                </div>
                <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                    {stats.map(([label, value]) => (
                        <div key={label}>
                            <div className="text-xl font-bold leading-tight">{value}</div>
                            <div className="text-[11px] text-white/65">{label}</div>
                        </div>
                    ))}
                    <div className="ml-auto flex h-10 items-end gap-1" aria-label="Звіти по днях за тиждень">
                        {hero.days.map((v, i) => (
                            <span key={i} className="w-2.5 rounded-sm bg-white/80" style={{ height: `${Math.max(8, (v / max) * 100)}%`, opacity: 0.35 + (0.65 * v) / max }} />
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}
