import type { ReactNode } from 'react';

/**
 * Картка модуля: рівне скло з тонкою рамкою, шапка з назвою, кнопками й лічильником. Розмиття власного не має:
 * тло вікна вже м'яке, а десяток розмитих карток навантажує відеокарту під час гри.
 */
export function NotchedCard({
    title,
    subtitle,
    badge,
    badgeWidth = 64,
    badgeHeight = 28,
    header,
    dragHeader = false,
    children,
    className = '',
}: {
    title: ReactNode;
    subtitle?: ReactNode;
    /** Лічильник чи перемикач праворуч у шапці. */
    badge?: ReactNode;
    badgeWidth?: number;
    badgeHeight?: number;
    /** Додаткові кнопки шапки перед лічильником. */
    header?: ReactNode;
    /** Шапка — зона перетягування вікна (micro-header віджета). */
    dragHeader?: boolean;
    children: ReactNode;
    className?: string;
}) {
    return (
        <div className={`pc-card flex h-full min-h-0 flex-col ${className}`}>
            <div className={`flex shrink-0 items-center gap-2 px-4 pt-3.5 pb-2 ${dragHeader ? 'drag' : ''}`}>
                <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[15px] font-semibold text-white">{title}</h2>
                    {subtitle && <div className="truncate text-xs text-white/65">{subtitle}</div>}
                </div>
                {header}
                {badge && (
                    <div className="shrink-0" style={{ width: badgeWidth, height: badgeHeight }}>
                        {badge}
                    </div>
                )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{children}</div>
        </div>
    );
}

/** Лічильник: таблетка з числом / підписом. */
export function NotchBadge({ children, tone = 'cyan' }: { children: ReactNode; tone?: 'cyan' | 'violet' | 'muted' }) {
    const tones = { cyan: 'bg-gc-action text-white', violet: 'bg-gc-action text-white', muted: 'bg-white/[0.08] text-white/70' };
    return <span className={`grid h-full w-full place-items-center rounded-full text-xs font-semibold tabular-nums ${tones[tone]}`}>{children}</span>;
}

/** Перемикач. */
export function NotchToggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={label}
            title={label}
            onClick={() => onChange(!on)}
            className={`no-drag relative h-full w-full rounded-full ring-1 transition ${on ? 'bg-gc-action ring-transparent' : 'bg-white/10 ring-white/20'}`}
        >
            <span
                className={`absolute top-1/2 h-[18px] w-[18px] -translate-y-1/2 rounded-full transition-all ${on ? 'left-[calc(100%-22px)] bg-white' : 'left-1 bg-white/80'}`}
            />
        </button>
    );
}
