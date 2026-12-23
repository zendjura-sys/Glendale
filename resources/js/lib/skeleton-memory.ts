/**
 * Скелетон = будова справжньої сторінки. Після показу сторінки запам'ятовуємо, де на ній картки, рядки,
 * кнопки й картинки (лише прямокутники, без тексту), і наступного разу показуємо саме їх. Тому скелетон
 * сам змінюється разом із дизайном і з лобі, яке людина зібрала під себе.
 * Для першого візиту є готові зліпки: resources/js/data/skeletons.json (scripts/skeletons.mjs).
 */

/** [вид, x ‰, y px, ширина ‰, висота px, радіус px]; вид: 0 картка, 1 слот у картці, 2 вміст. */
export type Shape = [number, number, number, number, number, number];
export type Memory = {
    /** Адреса чи її шаблон (/clans/*) → компонент сторінки. */
    routes: Record<string, string>;
    /** «компонент|d» і «компонент|m» → форми. */
    shapes: Record<string, Shape[]>;
};

const KEY = 'gc-skeletons-2';
const MAX_PAGES = 40;
const MAX_SHAPES = 140;
const MAX_ROUTES = 120;

let own: Memory | null = null;
let bundled: Memory = { routes: {}, shapes: {} };

function memory(): Memory {
    if (own) return own;
    own = { routes: {}, shapes: {} };
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
        if (saved?.routes && saved?.shapes) own = saved as Memory;
    } catch {
        // Приватний режим чи зіпсований запис: працюємо з готовими зліпками.
    }

    return own;
}

/** Готові зліпки окремим файлом, щоб не збільшувати перше завантаження. */
export async function loadBundled(): Promise<void> {
    if (Object.keys(bundled.shapes).length > 0) return;
    bundled = (await import('@/data/skeletons.json'))
        .default as unknown as Memory;
}

function screen(): 'd' | 'm' {
    return window.innerWidth < 768 ? 'm' : 'd';
}

function clean(path: string): string {
    return path.replace(/\/+$/, '') || '/';
}

/** Шаблони адреси від точного до загального: /c/ua/members → /c/ua/members, /c/{*}/members, /c/*. */
export function patterns(path: string): string[] {
    const parts = clean(path).split('/').slice(1);
    if (parts.length === 1) return [clean(path), '/*'];
    const masked = ['', parts[0], '*', ...parts.slice(2)].join('/');

    return [
        clean(path),
        masked,
        ['', ...parts.slice(0, -1), '*'].join('/'),
        `/${parts[0]}/*`,
    ];
}

/** Одна сторінка з двома різними виглядами: список бесід і відкрита бесіда. */
export function variant(component: string, path: string): string {
    return component === 'messages/index' && clean(path).split('/').length > 2
        ? `${component}#open`
        : component;
}

/** Який компонент стоїть за адресою, якщо ми її вже бачили або знаємо шаблон. */
function componentFor(path: string): string | null {
    for (const pattern of patterns(path)) {
        const name = memory().routes[pattern] ?? bundled.routes[pattern];
        if (name) return name;
    }

    return null;
}

export function shapesOf(component: string): Shape[] | null {
    const key = `${component}|${screen()}`;

    return memory().shapes[key] ?? bundled.shapes[key] ?? null;
}

export function shapesFor(path: string): Shape[] | null {
    const component = componentFor(path);

    return component ? shapesOf(component) : null;
}

function save(): void {
    const data = memory();
    const pages = Object.keys(data.shapes);
    for (const key of pages.slice(0, Math.max(0, pages.length - MAX_PAGES))) {
        delete data.shapes[key];
    }
    const routes = Object.keys(data.routes);
    for (const key of routes.slice(
        0,
        Math.max(0, routes.length - MAX_ROUTES),
    )) {
        delete data.routes[key];
    }
    try {
        localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
        // Немає місця: пам'ять діє до закриття вкладки.
    }
}

/** Запам'ятати сторінку. Нове ставимо в кінець, щоб старе випадало першим. */
export function remember(path: string, page: string, shapes: Shape[]): void {
    if (shapes.length < 4) return;
    const component = variant(page, path);
    const data = memory();
    const key = `${component}|${screen()}`;
    delete data.shapes[key];
    data.shapes[key] = shapes;
    const [exact, masked] = patterns(path);
    delete data.routes[exact];
    data.routes[exact] = component;
    // Загальний шаблон пишемо, лише коли готового немає: /clans/create не має підмінити /clans/*.
    if (masked && !bundled.routes[masked] && !data.routes[masked]) {
        data.routes[masked] = component;
    }
    save();
}

const SKIP =
    'script,style,template,dialog,[role="dialog"],[role="status"],[aria-busy="true"],[hidden],.sr-only,.santa-hat,.gc-nav-skeleton,.gc-site-footer';
const MEDIA = new Set(['IMG', 'VIDEO', 'CANVAS', 'IFRAME', 'PICTURE']);
const CONTROL = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'svg']);

function painted(style: CSSStyleDeclaration): boolean {
    const color = style.backgroundColor;
    const clear =
        color === 'transparent' ||
        /,\s*0\)$/.test(color) ||
        /\/\s*0\)$/.test(color);

    return !clear || style.backgroundImage !== 'none';
}

type Box = { left: number; top: number; right: number; bottom: number };
/** Видима частина для вкладеного: межі предка, що обрізає, і його заокруглення. */
type Clip = Box & { radius: number; width: number };

function cut(a: Box, b: Box): Box {
    return {
        left: Math.max(a.left, b.left),
        top: Math.max(a.top, b.top),
        right: Math.min(a.right, b.right),
        bottom: Math.min(a.bottom, b.bottom),
    };
}

/**
 * Зняти будову блоку: що видно в межах першого екрана. Лобі ширше за колонку, тому x буває від'ємним;
 * межа — вікно, а не колонка.
 */
export function capture(
    root: HTMLElement,
    left: number,
    top: number,
    width: number,
): Shape[] {
    const shapes: Shape[] = [];
    const height = Math.max(window.innerHeight, 700) * 1.15;
    const page: Clip = {
        left: 0,
        top,
        right: document.documentElement.clientWidth,
        bottom: top + height,
        radius: 0,
        width: 0,
    };
    const add = (kind: number, rect: Box, radius: number, clip: Clip) => {
        const box = cut(rect, clip);
        const w = box.right - box.left;
        const h = box.bottom - box.top;
        if (shapes.length >= MAX_SHAPES || w < 6 || h < 4) return;
        // Фото в круглій рамці: круглою є рамка, а не саме фото.
        const framed = clip.width > 0 && Math.abs(clip.width - w) < 3;
        shapes.push([
            kind,
            Math.round(((box.left - left) / width) * 1000),
            Math.round(box.top - top),
            Math.round((w / width) * 1000),
            Math.round(h),
            Math.round(
                Math.min(
                    framed ? Math.max(radius, clip.radius) : radius,
                    w / 2,
                    h / 2,
                ),
            ),
        ]);
    };

    const walk = (node: Node, inside: boolean, clip: Clip) => {
        if (shapes.length >= MAX_SHAPES) return;
        if (node.nodeType === Node.TEXT_NODE) {
            if (!node.textContent?.trim()) return;
            const range = document.createRange();
            range.selectNodeContents(node);
            // Рядок тексту: смужка на половину висоти рядка, як її бачить око.
            let last = -1e4;
            for (const rect of Array.from(range.getClientRects()).slice(0, 6)) {
                if (Math.abs(rect.top - last) < 3) continue;
                last = rect.top;
                const inset = rect.height * 0.24;
                add(
                    2,
                    {
                        left: rect.left,
                        right: rect.right,
                        top: rect.top + inset,
                        bottom: rect.bottom - inset,
                    },
                    6,
                    clip,
                );
            }

            return;
        }
        if (!(node instanceof Element) || node.matches(SKIP)) return;
        const style = getComputedStyle(node);
        if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.opacity === '0' ||
            style.position === 'fixed'
        ) {
            return;
        }
        let inner = clip;
        if (style.display !== 'contents') {
            const rect = node.getBoundingClientRect();
            if (rect.top > clip.bottom) return;
            const radius = style.borderTopLeftRadius.endsWith('%')
                ? rect.width / 2
                : parseFloat(style.borderTopLeftRadius) || 0;
            if (MEDIA.has(node.nodeName)) return add(2, rect, radius, clip);
            const fill = painted(style);
            if (
                CONTROL.has(node.nodeName) &&
                (fill || node.nodeName === 'svg')
            ) {
                return add(2, rect, node.nodeName === 'svg' ? 6 : radius, clip);
            }
            if (fill && rect.width >= 24 && rect.height >= 16) {
                // Мала заливка (кнопка-посилання, мітка, аватар) — цілий брусок; велика — картка, йдемо всередину.
                if (rect.height <= 60 && rect.width < width * 0.7) {
                    return add(2, rect, radius, clip);
                }
                add(inside ? 1 : 0, rect, radius, clip);
                inside = true;
            }
            if (
                style.overflowX !== 'visible' ||
                style.overflowY !== 'visible'
            ) {
                const box = cut(rect, clip);
                if (box.right - box.left < 4 || box.bottom - box.top < 4) {
                    return;
                }
                inner = { ...box, radius, width: rect.width };
            }
        }
        node.childNodes.forEach((child) => walk(child, inside, inner));
    };
    root.childNodes.forEach((child) => walk(child, false, page));

    return shapes;
}
