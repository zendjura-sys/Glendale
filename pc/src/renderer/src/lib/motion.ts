import { isSaving } from './power';

/**
 * Токени руху ПК — ті самі числа, що на сайті (resources/js/lib/motion.ts) і в застосунку
 * (mobile/lib/core/theme/motion_tokens.dart). CSS-змінні — у styles/foundation.css.
 */
export const DURATION = {
    micro: 120,
    standard: 210,
    exit: 170,
    screen: 270,
    hero: 310,
    crossfade: 110,
} as const;

export const EASE_OUT_CUBIC = 'cubic-bezier(0.33, 1, 0.68, 1)';
export const EASE_EMPHASIZED_DECELERATE = 'cubic-bezier(0.05, 0.7, 0.1, 1)';
export const EASE_EMPHASIZED_ACCELERATE = 'cubic-bezier(0.3, 0, 0.8, 0.15)';

/** Людина просила менше руху або ПК береже батарею — тривалість стає нулем. */
export function reducedMotion(): boolean {
    return (
        isSaving() ||
        (typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true)
    );
}

export function ms(d: keyof typeof DURATION): number {
    return reducedMotion() ? 0 : DURATION[d];
}
