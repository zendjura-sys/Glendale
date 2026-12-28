import type { Scene, Source } from './engine';

/**
 * Шаблони сцен GameCon у фірмовому стилі: фон «Скоро почнемо», рамка камери, плашка з назвою ефіру,
 * екран «Перерва» й «Кінець». Графіка — SVG у data:-посиланнях (джерела «Картинка»), тож шаблон
 * не тягне файлів і однаково чіткий у 720p і 1440p. Чисті функції: зручно тестувати й показувати в майстрі.
 */
/**
 * Тема оформлення: кольори й (для своїх тем стримерів) власні картинки фону, рамки камери й плашки,
 * шрифт і темний/світлий текст на акценті. Свою тему завантажують файлом `.gctheme.json` або збирають у студії.
 */
export type Theme = {
    id: string;
    name: string;
    accent: string;
    second: string;
    bg: [string, string];
    /** Колір тексту на акценті (мітка LIVE, знак GC). */
    onAccent?: string;
    font?: string;
    /** Свої картинки (data:image/…): замінюють намальовані фон, рамку камери й плашку. */
    images?: { background?: string; frame?: string; plate?: string };
    custom?: boolean;
};

export const TEMPLATE_STYLES: Theme[] = [
    { id: 'graphite', name: 'Графіт', accent: '#6b8afd', second: '#8fa6ff', bg: ['#131313', '#22252c'] },
    { id: 'neon', name: 'Неон', accent: '#22d3ee', second: '#e879f9', bg: ['#0b0d17', '#1a1030'] },
    { id: 'minimal', name: 'Мінімал', accent: '#f5f5f5', second: '#a3a3a3', bg: ['#0e0e0e', '#1b1b1b'], onAccent: '#111111' },
];

/** Межа для картинок теми (усі разом) — тема зберігається в налаштуваннях студії. */
export const THEME_MAX_BYTES = 12 * 1024 * 1024;
const HEX = /^#[0-9a-f]{6}$/i;
const IMAGE = /^data:image\/(png|jpeg|webp|gif|svg\+xml)(;charset=[\w-]+)?(;base64)?,/;

/** Перевірка теми з файлу: лише відомі поля, кольори #rrggbb, картинки — data:image. Помилка — українською. */
export function parseTheme(raw: unknown, makeId: () => string): Theme {
    const t = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (t.format !== 'gamecon-theme') throw new Error('Це не файл теми GameCon (.gctheme.json).');
    const color = (v: unknown, field: string): string => {
        if (typeof v !== 'string' || !HEX.test(v)) throw new Error(`У темі неправильний колір «${field}» — потрібно #rrggbb.`);
        return v.toLowerCase();
    };
    const bg = Array.isArray(t.bg) ? t.bg : [];
    const images: Theme['images'] = {};
    let bytes = 0;
    const imgs = (t.images && typeof t.images === 'object' ? t.images : {}) as Record<string, unknown>;
    for (const key of ['background', 'frame', 'plate'] as const) {
        const v = imgs[key];
        if (v == null || v === '') continue;
        if (typeof v !== 'string' || !IMAGE.test(v)) throw new Error(`Картинка «${key}» у темі має бути PNG, JPEG, WebP, GIF чи SVG.`);
        bytes += v.length;
        images[key] = v;
    }
    if (bytes > THEME_MAX_BYTES) throw new Error('Картинки теми завеликі — разом до 12 МБ.');
    const name = typeof t.name === 'string' && t.name.trim() ? t.name.trim().slice(0, 40) : 'Моя тема';
    const font = typeof t.font === 'string' && /^[\w \-]{1,40}$/.test(t.font) ? t.font : undefined;
    return {
        id: makeId(),
        name,
        accent: color(t.accent, 'accent'),
        second: color(t.second ?? t.accent, 'second'),
        bg: [color(bg[0] ?? '#131313', 'bg'), color(bg[1] ?? bg[0] ?? '#22252c', 'bg')],
        onAccent: t.onAccent === undefined ? undefined : color(t.onAccent, 'onAccent'),
        font,
        images: Object.keys(images).length ? images : undefined,
        custom: true,
    };
}

/** Тема у файл — щоб поділитися з іншими стримерами чи перенести на інший ПК. */
export function exportTheme(t: Theme): string {
    const { id: _id, custom: _custom, ...rest } = t;
    return JSON.stringify({ format: 'gamecon-theme', version: 1, ...rest }, null, 2);
}

/** Чорний чи білий текст на кольорі (за яскравістю). */
export function contrastOn(hex: string): string {
    const n = parseInt(hex.slice(1), 16);
    const l = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    return l > 160 ? '#111111' : '#ffffff';
}

export type TemplateOptions = {
    theme: Theme;
    /** Назва ефіру на плашці й заставці. */
    title: string;
    /** Нік або посилання для плашки «Кінець». */
    handle?: string;
    /** Екран для сцени «Гра» (якщо вже відомий). */
    captureId?: string;
    /** Камера (якщо є) — з рамкою в «Грі» та «Перерві». */
    cameraId?: string | null;
};

const svg = (w: number, h: number, body: string): string =>
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;

export function styleOf(id: unknown, custom: Theme[] = []): Theme {
    return [...TEMPLATE_STYLES, ...custom].find((s) => s.id === id) ?? TEMPLATE_STYLES[0];
}

const onAccent = (s: Theme): string => s.onAccent ?? contrastOn(s.accent);
const fontOf = (s: Theme): string => s.font ?? 'Segoe UI';

/** Фон на весь кадр: градієнт, м’яке світло акценту й ледь помітна сітка. */
export function backgroundSvg(s: Theme, w: number, h: number): string {
    const cell = Math.round(w / 24);
    return svg(
        w,
        h,
        `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s.bg[0]}"/><stop offset="1" stop-color="${s.bg[1]}"/></linearGradient>` +
            `<radialGradient id="l" cx="0.8" cy="0.15" r="0.6"><stop offset="0" stop-color="${s.accent}" stop-opacity="0.28"/><stop offset="1" stop-color="${s.accent}" stop-opacity="0"/></radialGradient>` +
            `<radialGradient id="m" cx="0.1" cy="0.95" r="0.5"><stop offset="0" stop-color="${s.second}" stop-opacity="0.16"/><stop offset="1" stop-color="${s.second}" stop-opacity="0"/></radialGradient>` +
            `<pattern id="p" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><path d="M ${cell} 0 L 0 0 0 ${cell}" fill="none" stroke="#ffffff" stroke-opacity="0.035" stroke-width="1"/></pattern></defs>` +
            `<rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#p)"/><rect width="100%" height="100%" fill="url(#l)"/><rect width="100%" height="100%" fill="url(#m)"/>`,
    );
}

/** Рамка камери: заокруглений контур акценту зі світінням і мітка «LIVE» у куті. */
export function cameraFrameSvg(s: Theme, w: number, h: number): string {
    const r = Math.round(h * 0.08);
    const sw = Math.max(4, Math.round(h * 0.022));
    const tag = Math.round(h * 0.11);
    return svg(
        w,
        h,
        `<defs><filter id="f" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${sw}"/></filter></defs>` +
            `<rect x="${sw}" y="${sw}" width="${w - sw * 2}" height="${h - sw * 2}" rx="${r}" fill="none" stroke="${s.accent}" stroke-width="${sw}" opacity="0.55" filter="url(#f)"/>` +
            `<rect x="${sw}" y="${sw}" width="${w - sw * 2}" height="${h - sw * 2}" rx="${r}" fill="none" stroke="${s.accent}" stroke-width="${sw}"/>` +
            `<rect x="${sw * 4}" y="${sw * 4}" width="${tag * 2.6}" height="${tag}" rx="${tag / 2}" fill="${s.accent}"/>` +
            `<text x="${sw * 4 + tag * 1.3}" y="${sw * 4 + tag * 0.68}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="700" font-size="${tag * 0.55}" fill="${onAccent(s)}">LIVE</text>`,
    );
}

/** Плашка під назву: скляна смуга з акцентною лінією й знаком GC ліворуч. */
export function plateSvg(s: Theme, w: number, h: number): string {
    const r = Math.round(h / 2);
    return svg(
        w,
        h,
        `<defs><linearGradient id="a" x1="0" x2="1"><stop offset="0" stop-color="${s.accent}"/><stop offset="1" stop-color="${s.second}"/></linearGradient></defs>` +
            `<rect width="${w}" height="${h}" rx="${r}" fill="#0d0f14" fill-opacity="0.78"/>` +
            `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${r}" fill="none" stroke="#ffffff" stroke-opacity="0.08"/>` +
            `<circle cx="${r}" cy="${r}" r="${r * 0.68}" fill="url(#a)"/>` +
            `<text x="${r}" y="${r * 1.24}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="${r * 0.7}" fill="${onAccent(s)}">GC</text>` +
            `<rect x="${r * 2.2}" y="${h - Math.max(3, h * 0.06)}" width="${w * 0.35}" height="${Math.max(3, h * 0.06)}" rx="2" fill="url(#a)"/>`,
    );
}

let seq = 0;
const id = (): string => `t${Date.now().toString(36)}${(seq++).toString(36)}`;

function source(kind: Source['kind'], name: string, x: number, y: number, w: number, h: number, props: Source['props']): Source {
    return { id: id(), kind, name, visible: true, locked: kind === 'image', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), props };
}

/** Набір сцен: «Скоро почнемо», «Гра», «Перерва», «Кінець» під розмір виходу. */
export function buildTemplate(out: { width: number; height: number }, o: TemplateOptions): Scene[] {
    const { width: W, height: H } = out;
    const k = W / 1920;
    const s = o.theme;
    const font = fontOf(s);
    const img = s.images ?? {};
    const title = o.title.trim() || 'Ефір на GameCon';
    const bg = (): Source => source('image', 'Фон GameCon', 0, 0, W, H, { src: img.background ?? backgroundSvg(s, W, H), fit: 'cover' });
    const text = (name: string, value: string, y: number, size: number, color = '#ffffff', h = size * 1.6): Source =>
        source('text', name, W * 0.1, y, W * 0.8, h, { text: value, color, size: Math.round(size), bold: true, font });
    const camera = (x: number, y: number, w: number): Source[] => {
        if (o.cameraId === null) return [];
        const h = (w * 9) / 16;
        const pad = Math.round(10 * k);
        return [
            source('camera', 'Камера', x + pad, y + pad, w - pad * 2, h - pad * 2, { deviceId: o.cameraId, mirror: true, fit: 'cover' }),
            source('image', 'Рамка камери', x, y, w, h, { src: img.frame ?? cameraFrameSvg(s, Math.round(w), Math.round(h)), fit: img.frame ? 'cover' : 'contain' }),
        ];
    };
    const plate = (y: number): Source[] => {
        const pw = 760 * k;
        const ph = 92 * k;
        return [
            source('image', 'Плашка', 48 * k, y, pw, ph, { src: img.plate ?? plateSvg(s, Math.round(pw), Math.round(ph)), fit: img.plate ? 'cover' : 'contain' }),
            source('text', 'Назва на плашці', 48 * k + ph * 1.1, y, pw - ph * 1.3, ph, { text: title, color: '#ffffff', size: Math.round(36 * k), bold: true, font }),
        ];
    };

    const camW = 480 * k;
    const soon: Scene = {
        id: id(),
        name: 'Скоро почнемо',
        sources: [
            bg(),
            text('Назва ефіру', title, H * 0.3, 92 * k),
            source('timer', 'Відлік', W * 0.25, H * 0.48, W * 0.5, 130 * k, { mode: 'down', duration: 300, startedAt: null, pausedAt: null, text: 'Початок через {t}', color: s.second, size: Math.round(64 * k), bold: true, font }),
            ...plate(H - 140 * k),
        ],
        transitionKind: 'fade',
    };
    const game: Scene = {
        id: id(),
        name: 'Гра',
        sources: [
            ...(o.captureId ? [source('screen', 'Екран', 0, 0, W, H, { captureId: o.captureId, fit: 'contain' })] : [bg(), text('Підказка', 'Додайте «Екран» або «Вікно» з грою', H * 0.45, 48 * k, '#ffffff99')]),
            ...camera(W - camW - 40 * k, H - (camW * 9) / 16 - 40 * k, camW),
            ...plate(40 * k),
        ],
    };
    const pause: Scene = {
        id: id(),
        name: 'Перерва',
        sources: [bg(), text('Напис', 'Скоро повернемось', H * 0.22, 96 * k), ...camera((W - 720 * k) / 2, H * 0.42, 720 * k), ...plate(H - 140 * k)],
        transitionKind: 'fade',
    };
    const end: Scene = {
        id: id(),
        name: 'Кінець',
        sources: [bg(), text('Подяка', 'Дякую, що були з нами!', H * 0.36, 96 * k), text('Підпис', o.handle?.trim() || 'Підписуйтесь на GameCon', H * 0.52, 48 * k, s.second)],
        transitionKind: 'fade',
    };
    return [soon, game, pause, end];
}
