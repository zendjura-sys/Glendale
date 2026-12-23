import { Link } from '@inertiajs/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types';
import { tr } from '@/lib/i18n';

export function PageHeader({
    title,
    description,
    actions,
}: {
    title: string;
    description?: string;
    actions?: ReactNode;
}) {
    return (
        <div className="mb-6 flex flex-wrap items-end gap-x-4 gap-y-3">
            {/* На телефоні заголовок займає весь рядок, а кнопки переносяться під нього. */}
            <div className="min-w-[min(100%,18rem)] flex-1">
                <h1 className="font-display text-[28px] leading-tight font-bold text-white sm:text-[32px]">
                    {title}
                </h1>
                {description && (
                    <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-white/65">
                        {description}
                    </p>
                )}
            </div>
            {actions && (
                <div className="flex max-w-full flex-wrap items-center gap-2 [&_button]:min-h-10">
                    {actions}
                </div>
            )}
        </div>
    );
}

export function StatCard({
    label,
    value,
    hint,
    icon: Icon,
    delay = 0,
}: {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    icon: LucideIcon;
    /** Колишній колір плитки; лишено для сумісності — плитки тепер в одному акценті. */
    tone?: string;
    delay?: number;
}) {
    return (
        <div
            className="gc-solid group relative animate-rise overflow-hidden rounded-2xl p-4 sm:p-5"
            style={{ animationDelay: `${delay}ms` }}
        >
            <div className="relative flex items-start justify-between gap-2">
                <span className="min-w-0 text-xs font-medium text-white/50 sm:text-[13px]">
                    {label}
                </span>
                <span className="flex size-7 shrink-0 items-center justify-center rounded-[10px] bg-primary/12 text-sky-400 sm:size-9">
                    <Icon className="size-[18px]" />
                </span>
            </div>
            <div className="relative mt-3 font-display text-2xl leading-tight font-bold text-white tabular-nums sm:text-[30px]">
                {value}
            </div>
            {hint && (
                <div className="relative mt-2 text-xs text-white/45">
                    {hint}
                </div>
            )}
        </div>
    );
}

export function Toggle({
    checked,
    onChange,
    disabled,
    label,
}: {
    checked: boolean;
    onChange: (value: boolean) => void;
    disabled?: boolean;
    label?: string;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            disabled={disabled}
            onClick={() => onChange(!checked)}
            className={cn(
                // Перемикач лишається 44×24, а натискати можна на 44×44.
                "relative h-6 w-11 shrink-0 rounded-full transition after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-[''] disabled:cursor-not-allowed disabled:opacity-40",
                checked ? 'bg-sky-500' : 'bg-white/10',
            )}
        >
            <span
                className={cn(
                    'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition',
                    checked && 'translate-x-5',
                )}
            />
        </button>
    );
}

const pillTones = {
    default: ' gc-solid-2 text-white/60',
    blue: 'border-gc-blue/30 bg-gc-blue/10 text-gc-sky',
    violet: 'border-gc-purple/30 bg-gc-purple/10 text-(--gc-accent)',
    gold: ' bg-(--gc-warning)/10 text-(--gc-warning)',
    green: ' bg-emerald-400/10 text-emerald-200',
    red: ' bg-red-400/10 text-red-400',
};

export function Pill({
    tone = 'default',
    children,
    className,
}: {
    tone?: keyof typeof pillTones;
    children: ReactNode;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-xs font-medium whitespace-nowrap',
                pillTones[tone],
                className,
            )}
        >
            {children}
        </span>
    );
}

export function Pagination({ data }: { data: Paginated<unknown> }) {
    if (data.last_page <= 1) {
        return null;
    }

    return (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-white/40">
                {data.from}–{data.to} {tr('з')} {data.total}
            </span>
            <div className="flex flex-wrap gap-1">
                {data.links.map((link, i) => {
                    const label =
                        i === 0 ? (
                            <ChevronLeft className="size-4" />
                        ) : i === data.links.length - 1 ? (
                            <ChevronRight className="size-4" />
                        ) : (
                            link.label
                        );

                    return link.url ? (
                        <Link
                            key={i}
                            href={link.url}
                            preserveScroll
                            aria-label={
                                i === 0
                                    ? tr('Попередня сторінка')
                                    : i === data.links.length - 1
                                      ? tr('Наступна сторінка')
                                      : undefined
                            }
                            aria-current={link.active ? 'page' : undefined}
                            className={cn(
                                'flex h-9 min-w-9 items-center justify-center rounded-xl px-2 transition',
                                link.active
                                    ? 'bg-sky-500 font-semibold text-white'
                                    : 'gc-solid text-white/60 hover:text-white',
                            )}
                        >
                            {label}
                        </Link>
                    ) : (
                        <span
                            key={i}
                            className="flex h-9 min-w-9 items-center justify-center rounded-xl px-2 text-white/20"
                        >
                            {label}
                        </span>
                    );
                })}
            </div>
        </div>
    );
}

export const selectClass =
    'input-glass h-10 rounded-xl px-3 text-sm text-white [color-scheme:dark]';

type CatalogEntry = {
    key: string;
    name: string;
    description: string;
    enabled: boolean;
    group?: string;
};
export function useCatalogFilter<T extends CatalogEntry>(items: T[]) {
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('all');
    const words = query.trim().toLocaleLowerCase().split(/\s+/);
    const visible = items.filter((item) => {
        if (status !== 'all' && item.enabled !== (status === 'on'))
            return false;
        const text = [
            item.key,
            tr(item.name),
            tr(item.description),
            item.group ? tr(item.group) : '',
        ]
            .join(' ')
            .toLocaleLowerCase();
        return words.every((word) => text.includes(word));
    });
    const toolbar = (
        <div className="gc-solid mb-5 flex flex-wrap items-center gap-3 rounded-2xl p-3">
            <input
                type="search"
                className="h-11 min-w-0 flex-1 basis-56 rounded-xl bg-white/5 px-3 text-sm"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr('Назва, ключ або опис')}
                aria-label={tr('Пошук у списку')}
            />
            <select
                aria-label={tr('Стан')}
                className="h-11 rounded-xl bg-[var(--vkui--color_field_background)] px-3 text-sm"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
            >
                <option value="all">{tr('Усі')}</option>
                <option value="on">{tr('Увімкнені')}</option>
                <option value="off">{tr('Вимкнені')}</option>
            </select>
            <span role="status" className="text-sm text-white/70 tabular-nums">
                {visible.length
                    ? visible.length + ' / ' + items.length
                    : tr('Нічого не знайдено')}
            </span>
            {(query || status !== 'all') && (
                <button
                    type="button"
                    onClick={() => {
                        setStatus('all');
                        setQuery('');
                    }}
                    className="min-h-10 px-2 text-sm text-sky-300"
                >
                    {tr('Скинути')}
                </button>
            )}
        </div>
    );
    return { visible, toolbar };
}
