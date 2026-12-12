import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Рівні ахроматичного скла (docs/ACHROMATIC_GLASS_DESIGN_SPEC.md, §2):
 *  - bento   — картки й списки: щільна заливка, без розмиття (blur — лише поза довгими списками);
 *  - optical — hero, плаваючі капсули, док, тости, модалки: справжнє розмиття й тінь;
 *  - nested  — пілюлі, круглі кнопки, поля всередині скла: без власного розмиття;
 *  - recessed — заглиблені поля й треки перемикачів.
 */
export type GlassTier = 'bento' | 'optical' | 'nested' | 'recessed';

const TIER: Record<GlassTier, string> = {
    bento: 'gs gs-bento',
    optical: 'gs gs-optical',
    nested: 'gs gs-nested',
    recessed: 'gs gs-recessed',
};

/** Радіуси за рівнем; вкладений = max(8, зовнішній − відступ). */
const RADIUS: Record<GlassTier, string> = {
    bento: 'rounded-[var(--glass-radius-card)]',
    optical: 'rounded-[var(--glass-radius-panel)]',
    nested: 'rounded-[var(--glass-radius-control)]',
    recessed: 'rounded-[var(--glass-radius-control)]',
};

/** Внутрішній радіус за правилом концентричних кутів. */
export function innerRadius(outer: number, padding: number): number {
    return Math.max(8, outer - padding);
}

type Props<T extends ElementType> = {
    as?: T;
    tier?: GlassTier;
    /** Bento з розмиттям — лише для окремих блоків, не для довгих списків. */
    blur?: boolean;
    /** Пружний відгук натиску й наведення (для кнопок і карток-посилань). */
    interactive?: boolean;
    /** Безбарвний шум проти бандингу (Tier 2). */
    grain?: boolean;
    /** Свій радіус (класом), якщо стандартний не підходить. */
    radius?: string;
    className?: string;
    children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'className' | 'children'>;

/** Базова скляна поверхня сайту: рівень + направлена світлова грань + доступні запасні варіанти. */
export function GlassSurface<T extends ElementType = 'div'>({
    as,
    tier = 'bento',
    blur = false,
    interactive = false,
    grain = false,
    radius,
    className,
    children,
    ...rest
}: Props<T>) {
    const Tag: ElementType = as ?? 'div';
    return (
        <Tag
            className={cn(
                TIER[tier],
                radius ?? RADIUS[tier],
                blur && 'gs-blur',
                interactive && 'gs-interactive',
                grain && 'gs-grain',
                className,
            )}
            {...rest}
        >
            {children}
        </Tag>
    );
}
