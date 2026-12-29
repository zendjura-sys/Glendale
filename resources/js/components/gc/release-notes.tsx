import { Link } from '@inertiajs/react';
import { ArrowRight, Globe, Monitor, Smartphone } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type ChangelogPlatform = 'site' | 'android' | 'pc';
export type ChangelogRelease = {
    id: string;
    date: string;
    title: string;
    cards: {
        title: string;
        text: string;
        image: string | null;
        href: string | null;
        on: ChangelogPlatform[];
    }[];
    more: { text: string; on: ChangelogPlatform[] }[];
};

export const CHANGELOG_PLATFORMS: Record<
    ChangelogPlatform,
    { label: () => string; icon: LucideIcon }
> = {
    site: { label: () => tr('Сайт'), icon: Globe },
    android: { label: () => 'Android', icon: Smartphone },
    pc: { label: () => tr('ПК'), icon: Monitor },
};

/** Де працює нововведення. Скрізь — позначка не потрібна. */
function Where({ on }: { on: ChangelogPlatform[] }) {
    if (on.length >= 3) return null;

    return (
        <span className="mt-2.5 flex flex-wrap gap-1.5">
            {on.map((key) => {
                const { icon: Icon, label } = CHANGELOG_PLATFORMS[key];

                return (
                    <span
                        key={key}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--gc-l3)] px-2 py-0.5 text-xs font-medium text-[var(--gc-text-2)]"
                    >
                        <Icon aria-hidden className="size-3" />
                        {label()}
                    </span>
                );
            })}
        </span>
    );
}

/** Скільки дрібних змін видно одразу: довгі старі списки розгортаються на прохання. */
const SHOWN = 6;

/** Одне оновлення: головне — картками з картинкою, решта — коротким списком. */
export function ReleaseNotes({
    entry,
    compact = false,
    onNavigate,
}: {
    entry: ChangelogRelease;
    /** У вікні: одна колонка, без зайвих відступів. */
    compact?: boolean;
    onNavigate?: () => void;
}) {
    const [all, setAll] = useState(false);
    const more = all ? entry.more : entry.more.slice(0, SHOWN);
    const hidden = entry.more.length - more.length;

    return (
        <section aria-labelledby={`release-${entry.id}`}>
            <p className="text-sm text-[var(--gc-text-2)]">
                {formatDate(entry.date)}
            </p>
            <h2
                id={`release-${entry.id}`}
                className={cn(
                    'font-display font-bold text-[var(--gc-text)]',
                    compact ? 'text-lg' : 'text-xl',
                )}
            >
                {entry.title || tr('Оновлення')}
            </h2>
            {entry.cards.length > 0 && (
                <ul
                    className={cn(
                        'mt-3 grid gap-3',
                        !compact && 'sm:grid-cols-2',
                    )}
                >
                    {entry.cards.map((card, i) => (
                        <li
                            key={card.title}
                            className={cn(
                                'flex flex-col overflow-hidden rounded-2xl',
                                compact ? 'gc-solid-2' : 'gc-solid',
                                // Перша зміна — головна: на всю ширину.
                                !compact && i === 0 && 'sm:col-span-2',
                            )}
                        >
                            {card.image && (
                                <img
                                    src={card.image}
                                    alt=""
                                    width={1200}
                                    height={675}
                                    loading="lazy"
                                    className="aspect-video w-full object-cover"
                                />
                            )}
                            <div className="flex flex-1 flex-col items-start p-4">
                                <h3 className="font-semibold text-[var(--gc-text)]">
                                    {card.title}
                                </h3>
                                <p className="mt-1 text-sm leading-relaxed text-[var(--gc-text-2)]">
                                    {card.text}
                                </p>
                                <Where on={card.on} />
                                {/* Картка лише про застосунок веде на його екран — на сайті такої сторінки немає. */}
                                {card.href && card.on.includes('site') && (
                                    <Link
                                        href={card.href}
                                        onClick={onNavigate}
                                        aria-label={tr('Спробувати: {name}', {
                                            name: card.title,
                                        })}
                                        className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-2 text-sm font-semibold text-[var(--gc-accent)] hover:underline"
                                    >
                                        {tr('Спробувати')}
                                        <ArrowRight
                                            aria-hidden
                                            className="size-4"
                                        />
                                    </Link>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {more.length > 0 && (
                <ul
                    className={cn(
                        'mt-3 divide-y divide-[var(--gc-hairline)] rounded-2xl px-4',
                        compact ? 'gc-solid-2' : 'gc-solid',
                    )}
                >
                    {more.map((item) => (
                        <li
                            key={item.text}
                            className="py-3 text-[15px] leading-relaxed text-[var(--gc-text)]"
                        >
                            {item.text}
                            <Where on={item.on} />
                        </li>
                    ))}
                </ul>
            )}
            {hidden > 0 && (
                <button
                    type="button"
                    onClick={() => setAll(true)}
                    className="gc-soft-btn mt-3 h-11 rounded-xl px-4 text-sm font-semibold"
                >
                    {tr('Показати ще {n}', { n: hidden })}
                </button>
            )}
        </section>
    );
}
