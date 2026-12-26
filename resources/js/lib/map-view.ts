/** Вікно мапи: зсув і збільшення. Мапа за розміром вікна — z = 1. */
export type View = { x: number; y: number; z: number };
export type Size = { w: number; h: number };

export const MAX_ZOOM = 6;

/** Мапа цілком у вікні, без спотворень. */
export function fit(image: Size, stage: Size): Size {
    const k = Math.min(stage.w / image.w, stage.h / image.h);
    return { w: image.w * k, h: image.h * k };
}

/** Менша за вікно — по центру; більша — без порожніх країв. */
export function clampView(view: View, content: Size, stage: Size): View {
    const z = Math.min(MAX_ZOOM, Math.max(1, view.z));
    const axis = (pos: number, size: number, room: number) =>
        size <= room
            ? (room - size) / 2
            : Math.min(0, Math.max(room - size, pos));
    return {
        x: axis(view.x, content.w * z, stage.w),
        y: axis(view.y, content.h * z, stage.h),
        z,
    };
}

/** Збільшення навколо точки вікна: під пальцями чи курсором лишається те саме місце мапи. */
export function zoomAt(
    view: View,
    factor: number,
    at: { x: number; y: number },
): View {
    const z = Math.min(MAX_ZOOM, Math.max(1, view.z * factor));
    const k = z / view.z;
    return { x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k, z };
}

/** Точка вікна → частка мапи 0…1. */
export function toShare(
    at: { x: number; y: number },
    view: View,
    content: Size,
): { x: number; y: number } {
    const share = (v: number) => Math.min(1, Math.max(0, v));
    return {
        x: share((at.x - view.x) / (content.w * view.z)),
        y: share((at.y - view.y) / (content.h * view.z)),
    };
}
