import type { Transition } from 'motion/react';

/**
 * Єдина мова руху сайту (бібліотека motion). Еталон — налаштування й вхід:
 *  - SNAP: індикатор вибраного «перетікає» між варіантами (layoutId) — вкладки, меню, перемикачі;
 *  - POP: позначка вибору «вистрибує» (галочка, бейдж);
 *  - SWAP: великі блоки міняються місцями (layout) — половини картки входу, колонки;
 *  - BLUR_IN / BLUR_OUT: вміст зникає з розмиттям і проявляється знову (зміна екрана всередині картки);
 *  - RISE: поява панелей знизу (панель змін, тости, шторки).
 * Завжди перевіряйте useReducedMotion(): тоді — без руху (instant), лише зміна стану.
 */

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/*
 * Токени руху (docs/MOTION_ZERO_LOADING_SPEC.md, §2). Дзеркало — CSS-змінні --motion-* у
 * resources/css/foundation.css і lib/core/theme/motion_tokens.dart у застосунку. Магічних чисел
 * у компонентах не пишемо — лише ці назви.
 */

/** Тривалості, секунди (motion приймає секунди). */
export const DURATION = {
    /** Наведення, натиск, чекбокс, бейдж. */
    micro: 0.12,
    /** Вкладки, капсули, підказки, фільтри. */
    standard: 0.21,
    /** Закриття шторок, модалок, тостів — завжди швидше за вхід. */
    exit: 0.17,
    /** Перехід на екран, діалоги, бічні панелі. */
    screen: 0.27,
    /** Картка → повний екран, переліт медіа. */
    hero: 0.31,
    /** «Менше руху»: замість пружин — м'яка зміна прозорості. */
    crossfade: 0.11,
} as const;

export const EASE_OUT_CUBIC = [0.33, 1, 0.68, 1] as const;
export const EASE_EMPHASIZED_DECELERATE = [0.05, 0.7, 0.1, 1] as const;
export const EASE_EMPHASIZED_ACCELERATE = [0.3, 0, 0.8, 0.15] as const;

/** Пружини без мультяшного відскоку (загасання ζ ≈ 0.8–0.9). */
export const SPRING_SNAPPY: Transition = {
    type: 'spring',
    stiffness: 450,
    damping: 34,
    mass: 1,
};
export const SPRING_SMOOTH: Transition = {
    type: 'spring',
    stiffness: 320,
    damping: 30,
    mass: 1,
};
export const SPRING_GENTLE: Transition = {
    type: 'spring',
    stiffness: 220,
    damping: 26,
    mass: 1,
};

/** Вихід: прискорення, коротше за вхід. */
export const EXIT: Transition = {
    duration: DURATION.exit,
    ease: EASE_EMPHASIZED_ACCELERATE,
};

/** Зміна без руху для «менше руху». */
export const CROSSFADE: Transition = {
    duration: DURATION.crossfade,
    ease: 'linear',
};

// Старі назви ведуть у нові пресети, щоб увесь сайт рухався однаково.
/** Індикатор вибраного «перетікає» (layoutId): вкладки, меню, перемикачі. */
export const SNAP: Transition = SPRING_SNAPPY;
/** Позначка вибору з'являється (галочка, бейдж) — без відскоку. */
export const POP: Transition = SPRING_SNAPPY;
/** Великі блоки міняються місцями (layout). */
export const SWAP: Transition = SPRING_GENTLE;
/** Поява панелей знизу (панель змін, тости, шторки). */
export const RISE: Transition = SPRING_SMOOTH;
export const INSTANT: Transition = { duration: 0 };

/** Перехід з урахуванням «зменшити рух» у системі. */
export function motionOr(
    reduce: boolean | null,
    transition: Transition,
): Transition {
    return reduce ? INSTANT : transition;
}

/** Зникнення й поява зі зсувом (для AnimatePresence mode="wait"). Без filter: blur — анімоване
 * розмиття тексту на планшетах змушувало браузер перемальовувати шар, і текст блимав. */
export function blurSwap(reduce: boolean | null) {
    return reduce
        ? {
              initial: false as const,
              animate: { opacity: 1 },
              exit: { opacity: 1 },
          }
        : {
              initial: { opacity: 0, y: 8 },
              animate: {
                  opacity: 1,
                  y: 0,
                  transition: { duration: 0.4, ease: EASE_OUT, delay: 0.12 },
              },
              exit: {
                  opacity: 0,
                  y: -6,
                  transition: { duration: 0.22, ease: EASE_OUT },
              },
          };
}
