import type { LucideIcon } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { useContext, useId, type ReactNode } from 'react';
import { EmbedTitleContext } from '@/components/families/embed-title';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { LOCALE } from '@/lib/i18n';

export const btnPrimary =
    'btn-glow inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50 sm:h-10 sm:px-4 sm:text-sm';
export const btnGhost =
    'gc-solid-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium text-white/75 transition hover:text-white disabled:opacity-50 sm:h-10 sm:px-3.5 sm:text-sm';
// Тоновані кнопки дій (як «Виплатити з казни» / «Видати догану»): суцільний тон без рамок.
export const btnDanger =
    'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-red-500/15 px-3 text-xs font-semibold text-red-400 transition hover:bg-red-500/25 disabled:opacity-50 sm:h-10 sm:text-sm';
export const btnSuccess =
    'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-400 transition hover:bg-emerald-500/25 disabled:opacity-50 sm:h-10 sm:text-sm';
export const textareaClass =
    'input-glass w-full rounded-xl px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none sm:px-3.5 sm:py-2.5 sm:text-sm';

/**
 * Картка розділу: кольорова іконка, жирний заголовок, дія чи лічильник праворуч;
 * суцільна поверхня без рамок (вкладені елементи — gc-solid-2).
 */
export function Panel({
    title,
    icon: Icon,
    tone = 'text-[var(--gc-accent)]',
    actions,
    children,
    className,
    padded = true,
    flat = false,
}: {
    title?: ReactNode;
    icon?: LucideIcon;
    /** Колір іконки заголовка. */
    tone?: string;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    padded?: boolean;
    /** Усередині живого блоку лобі — без власної підкладки (картка в картці не потрібна). */
    flat?: boolean;
}) {
    const section = useContext(EmbedTitleContext);
    const heading = title === section ? null : title;

    return (
        <section
            className={cn(
                !flat && 'gc-solid rounded-2xl',
                padded && 'p-3 sm:p-3.5',
                className,
            )}
        >
            {(heading || actions) && (
                <div
                    className={cn(
                        'mb-2.5 flex flex-wrap items-center gap-2',
                        !padded && 'px-3 pt-3 sm:px-3.5 sm:pt-3.5',
                    )}
                >
                    {heading && (
                        <h2 className="flex min-w-0 flex-1 items-center gap-2 font-display text-sm font-semibold tracking-tight text-white">
                            {Icon && (
                                <Icon className={cn('size-4 shrink-0', tone)} />
                            )}
                            {heading}
                        </h2>
                    )}
                    {actions}
                </div>
            )}
            {children}
        </section>
    );
}

export function Metric({
    label,
    value,
    hint,
    tone = 'text-white',
    icon: Icon,
}: {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    tone?: string;
    icon?: LucideIcon;
}) {
    return (
        // Плитка-показник: підпис, велике число в тоні, підказка нижче («+$1.4M за тиждень»).
        <div className="gc-metric gc-solid relative overflow-hidden rounded-2xl px-4 py-3">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-white/60">
                <span className="min-w-0">{label}</span>
                {Icon && <Icon className={cn('size-3.5 shrink-0', tone)} />}
            </div>
            <div
                className={cn(
                    'mt-1 truncate font-display text-xl leading-tight font-extrabold tabular-nums sm:text-[22px]',
                    tone,
                )}
            >
                {value}
            </div>
            {hint && (
                <div className="mt-0.5 text-[11px] leading-tight text-white/45">
                    {hint}
                </div>
            )}
        </div>
    );
}

const rankTones = [
    'bg-[var(--gc-l2)] text-[var(--gc-text-2)]',
    'bg-[var(--gc-active)] text-[var(--gc-text)]',
    'bg-[var(--gc-active)] text-[var(--gc-text)]',
    'bg-[var(--gc-own)] text-[var(--gc-text)]',
];

export function RankBadge({
    rank,
    title,
    className,
}: {
    rank: number;
    title?: string | null;
    className?: string;
}) {
    const tone =
        rank >= 10
            ? 'bg-amber-400/20 text-amber-400'
            : rankTones[Math.min(3, Math.floor((rank - 1) / 3))];

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                tone,
                className,
            )}
        >
            <span className="tabular-nums">{rank}</span>
            {title && <span className="font-medium">{title}</span>}
        </span>
    );
}

export function Segmented<T extends string>({
    value,
    options,
    onChange,
    className,
}: {
    value: T;
    options: {
        value: T;
        label: ReactNode;
        badge?: number;
        className?: string;
    }[];
    onChange: (value: T) => void;
    className?: string;
}) {
    const reduce = useReducedMotion();
    const layoutId = useId();

    return (
        <div
            className={cn(
                'gc-solid-2 relative flex max-w-full [scrollbar-width:none] overflow-x-auto rounded-xl p-1 text-sm',
                className,
            )}
        >
            {options.map((o) => {
                const on = value === o.value;
                return (
                    <button
                        key={o.value}
                        type="button"
                        onClick={() => onChange(o.value)}
                        className={cn(
                            'relative inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors',
                            on
                                ? 'text-[var(--gc-l1)]'
                                : 'text-white/60 hover:text-white',
                            o.className,
                        )}
                    >
                        {on && (
                            <m.span
                                layoutId={`seg-${layoutId}`}
                                className="absolute inset-0 rounded-lg bg-[var(--gc-text)]"
                                transition={
                                    reduce
                                        ? { duration: 0 }
                                        : {
                                              type: 'spring',
                                              stiffness: 420,
                                              damping: 34,
                                              mass: 0.8,
                                          }
                                }
                                aria-hidden
                            />
                        )}
                        <span className="relative">{o.label}</span>
                        {!!o.badge && (
                            <span className="relative rounded-full bg-red-600 px-1.5 text-[11px] leading-4 text-white">
                                {o.badge}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

export function Modal({
    open,
    onClose,
    title,
    description,
    children,
    footer,
    wide,
}: {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    description?: ReactNode;
    children: ReactNode;
    footer?: ReactNode;
    wide?: boolean;
}) {
    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent
                className={cn(
                    'glass-strong max-h-[92dvh] gap-0 overflow-y-auto rounded-dialog p-5 text-white sm:p-6',
                    wide ? 'sm:max-w-2xl' : 'sm:max-w-md',
                )}
            >
                <DialogTitle className="font-display text-lg">
                    {title}
                </DialogTitle>
                <DialogDescription
                    className={cn(
                        'mt-1 text-sm text-white/50',
                        !description && 'sr-only',
                    )}
                >
                    {description ?? title}
                </DialogDescription>
                <div className="mt-4 space-y-4">{children}</div>
                {footer && (
                    <div className="mt-5 flex flex-wrap justify-end gap-2">
                        {footer}
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

export function Empty({
    icon: Icon,
    text,
}: {
    icon: LucideIcon;
    text: string;
}) {
    return (
        <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-white/40">
            <Icon className="size-7 text-white/20" />
            {text}
        </div>
    );
}

export function Amount({
    value,
    className,
}: {
    value: number;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'font-semibold whitespace-nowrap tabular-nums',
                value > 0
                    ? 'text-emerald-400'
                    : value < 0
                      ? 'text-red-400'
                      : 'text-white/50',
                className,
            )}
        >
            {formatSigned(value)}
        </span>
    );
}

const whole = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });

function formatSigned(minor: number): string {
    const text = `${whole.format(Math.abs(minor) / 100)} ₴`;

    return minor > 0 ? `+${text}` : minor < 0 ? `−${text}` : text;
}

export const kyivDateTime = (iso: string) =>
    new Date(iso).toLocaleString(LOCALE, {
        timeZone: 'Europe/Kyiv',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });

export const kyivDate = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'long',
    });
