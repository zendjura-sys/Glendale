/**
 * Скелетон = будова справжнього екрана (той самий підхід, що на сайті: resources/js/lib/skeleton-memory.ts).
 * Коли вміст став на місце скелетона, запам'ятовуємо прямокутники карток, рядків, кнопок і картинок без тексту,
 * а наступного разу показуємо саме їх. Для першого відкриття є запасні вигляди в components/Skeletons.tsx.
 */

import { version } from '../../../../package.json';

/** [вид, x ‰, y px, ширина ‰, висота px, радіус px]; вид: 0 картка, 1 слот у картці, 2 вміст. */
export type Shape = [number, number, number, number, number, number];

const KEY = 'gc-pc-skeletons-1';
const MAX_SCREENS = 40;
const MAX_SHAPES = 140;

let memory: Record<string, Shape[]> | null = null;

function all(): Record<string, Shape[]> {
    if (memory) return memory;
    memory = {};
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { v?: string; s?: Record<string, Shape[]> } | null;
        if (saved?.v === version && saved.s && typeof saved.s === 'object') memory = saved.s;
    } catch {
        // Зіпсований запис: працюємо із запасними виглядами.
    }
    return memory;
}

/** Той самий екран у вузькому віджеті й у повному вікні має різну будову. */
export const keyOf = (id: string, width: number): string => `${id}|${Math.round(width / 160)}`;

export function recall(key: string): Shape[] | null {
    const shapes = all()[key];
    return Array.isArray(shapes) && shapes.length > 0 && shapes.every((s) => Array.isArray(s) && s.length === 6 && s.every(Number.isFinite)) ? shapes : null;
}

export function remember(key: string, shapes: Shape[]): void {
    if (shapes.length < 4) return;
    const data = all();
    delete data[key];
    data[key] = shapes;
    for (const old of Object.keys(data).slice(0, -MAX_SCREENS)) delete data[old];
    try {
        localStorage.setItem(KEY, JSON.stringify({ v: version, s: data }));
    } catch {
        // Немає місця: пам'ять діє до закриття програми.
    }
}

/** Лише для тестів: ніби програму відкрили знову. */
export function forget(): void {
    memory = null;
}

const SKIP = 'script,style,template,dialog,[role="dialog"],[role="status"],[hidden],.sr-only';
const MEDIA = new Set(['IMG', 'VIDEO', 'CANVAS', 'IFRAME', 'PICTURE']);
const CONTROL = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'svg']);

type Box = { left: number; top: number; right: number; bottom: number };
/** Видима частина для вкладеного: межі предка, що обрізає, і його заокруглення. */
type Clip = Box & { radius: number; width: number };

const cut = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });

function painted(style: CSSStyleDeclaration): boolean {
    const color = style.backgroundColor;
    return !(color === 'transparent' || /[,/]\s*0\)$/.test(color)) || style.backgroundImage !== 'none';
}

/** Зняти будову вузлів, що стали на місце скелетона; left, top, width — місце самого скелетона. */
export function capture(nodes: Node[], left: number, top: number, width: number): Shape[] {
    const shapes: Shape[] = [];
    const page: Clip = { left, top, right: left + width, bottom: top + Math.max(window.innerHeight, 500), radius: 0, width: 0 };
    const add = (kind: number, rect: Box, radius: number, clip: Clip): void => {
        const box = cut(rect, clip);
        const w = box.right - box.left;
        const h = box.bottom - box.top;
        if (shapes.length >= MAX_SHAPES || w < 6 || h < 4) return;
        // Фото в круглій рамці: круглою є рамка, а не саме фото.
        const framed = clip.width > 0 && Math.abs(clip.width - w) < 3;
        const round = Math.min(framed ? Math.max(radius, clip.radius) : radius, w / 2, h / 2);
        shapes.push([kind, Math.round(((box.left - left) / width) * 1000), Math.round(box.top - top), Math.round((w / width) * 1000), Math.round(h), Math.round(round)]);
    };
    const walk = (node: Node, inside: boolean, clip: Clip): void => {
        if (shapes.length >= MAX_SHAPES) return;
        if (node.nodeType === Node.TEXT_NODE) {
            if (!node.textContent?.trim()) return;
            const range = document.createRange();
            range.selectNodeContents(node);
            let last = -1e4;
            for (const rect of Array.from(range.getClientRects()).slice(0, 6)) {
                if (Math.abs(rect.top - last) < 3) continue;
                last = rect.top;
                const inset = rect.height * 0.24;
                add(2, { left: rect.left, right: rect.right, top: rect.top + inset, bottom: rect.bottom - inset }, 6, clip);
            }
            return;
        }
        if (!(node instanceof Element) || node.matches(SKIP)) return;
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0' || style.position === 'fixed') return;
        let inner = clip;
        if (style.display !== 'contents') {
            const rect = node.getBoundingClientRect();
            if (rect.top > clip.bottom) return;
            const radius = style.borderTopLeftRadius.endsWith('%') ? rect.width / 2 : parseFloat(style.borderTopLeftRadius) || 0;
            if (MEDIA.has(node.nodeName)) return add(2, rect, radius, clip);
            const fill = painted(style);
            if (CONTROL.has(node.nodeName) && node.nodeName !== 'BUTTON') return add(2, rect, node.nodeName === 'svg' ? 6 : radius, clip);
            if (fill && rect.width >= 24 && rect.height >= 16) {
                // Мала заливка (кнопка, мітка, аватар) — цілий брусок; велика — картка, йдемо всередину.
                if (rect.height <= 48 && rect.width < width * 0.7) return add(2, rect, radius, clip);
                add(inside ? 1 : 0, rect, radius, clip);
                inside = true;
            }
            if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
                const box = cut(rect, clip);
                if (box.right - box.left < 4 || box.bottom - box.top < 4) return;
                inner = { ...box, radius, width: rect.width };
            }
        }
        node.childNodes.forEach((child) => walk(child, inside, inner));
    };
    for (const node of nodes) walk(node, false, page);
    return shapes;
}
