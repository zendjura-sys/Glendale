// Додаткові значки Android-застосунку: один опис → векторні шари adaptive icon і прев’ю для налаштувань.
// Запуск: node scripts/app-icons.mjs (потрібен Playwright для прев’ю).
// Новий значок: запис у ICONS, activity-alias у src/phone/AndroidManifest.xml і рядок у mobile/lib/app_icon.dart.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const G =
    'M395 111C384 150 355 167 317 167H255C196 167 175 191 175 255S196 342 255 342H334Q341 342 341 335V318C341 271 281 297 263 229H357Q396 229 396 270V357Q396 398 355 398H255C155 398 117 355 117 255S155 111 255 111Z';
// Знак 279 одиниць завширшки → 41 dp із 108 (у безпечному колі будь-якої маски), по центру.
const SCALE = 41 / 279;
const AT = [54 - 256.5 * SCALE, 54 - 254.5 * SCALE];

const dot = (x, y, r, fill, alpha = 1) => ({
    d: `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`,
    fill,
    alpha,
});
const snow = [
    [26, 34, 1.5],
    [34, 37, 1],
    [77, 38, 1.4],
    [86, 40, 1],
    [22, 62, 1],
    [84, 70, 1.6],
    [30, 84, 1.3],
    [58, 90, 1],
    [76, 88, 1.1],
    [25, 50, 0.9],
].map(([x, y, r]) => dot(x, y, r, '#FFFFFF', 0.85));
const lights = [
    [32, 27.6, '#FFD166'],
    [43, 30.1, '#7BE0FF'],
    [54, 30.9, '#FFFFFF'],
    [65, 30.1, '#FFD166'],
    [76, 27.6, '#7BE0FF'],
];

/** bg — шари тла; g — заливка знака [від, до]; rim — обвід знака. Градієнти йдуть з лівого низу в правий верх. */
const ICONS = {
    white: {
        bg: [{ rect: ['#E9F1FF', '#FFFFFF'] }],
        g: ['#1B3FD6', '#14B4F2'],
    },
    glass_light: {
        bg: [
            { rect: ['#C9D5E8', '#F6F9FF'] },
            {
                d: 'M0 0H108V30C78 34 40 46 0 78Z',
                fill: '#FFFFFF',
                alpha: 0.55,
            },
        ],
        g: ['#2C3850', '#56657F'],
        rim: ['#FFFFFF', 0.9],
    },
    glass_dark: {
        bg: [
            { rect: ['#0B0F18', '#36415A'] },
            {
                d: 'M0 0H108V30C78 34 40 46 0 78Z',
                fill: '#FFFFFF',
                alpha: 0.08,
            },
        ],
        g: ['#A9B6CC', '#FFFFFF'],
        rim: ['#FFFFFF', 1],
    },
    mono: {
        bg: [{ rect: ['#000000', '#000000'] }],
        g: ['#FFFFFF', '#FFFFFF'],
    },
    festive: {
        bg: [
            { rect: ['#7A0C22', '#D3233F'] },
            ...snow,
            { d: 'M10 17C36 33 72 33 98 17', stroke: '#4A0715', width: 1.1 },
            ...lights.map(([x, y, c]) => dot(x, y, 1.9, c)),
        ],
        g: ['#FFE9C7', '#FFFFFF'],
        low: 3,
    },
};

const argb = (hex, alpha = 1) =>
    `#${Math.round(alpha * 255)
        .toString(16)
        .padStart(2, '0')
        .toUpperCase()}${hex.slice(1)}`;

const gradientXml = ([from, to], size, pad) => `
        <aapt:attr name="android:fillColor">
            <gradient android:type="linear" android:startX="${pad}" android:startY="${size - pad}" android:endX="${size - pad}" android:endY="${pad}" android:startColor="${argb(from)}" android:endColor="${argb(to)}" />
        </aapt:attr>`;

function layerXml(l) {
    if (l.rect)
        return `    <path android:pathData="M0 0H108V108H0Z">${gradientXml(l.rect, 108, 12)}\n    </path>`;
    if (l.stroke)
        return `    <path android:pathData="${l.d}" android:strokeColor="${argb(l.stroke)}" android:strokeWidth="${l.width}" />`;

    return `    <path android:pathData="${l.d}" android:fillColor="${argb(l.fill, l.alpha)}" />`;
}

const vector = (body) => `<?xml version="1.0" encoding="utf-8"?>
<!-- Згенеровано scripts/app-icons.mjs -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
${body}
</vector>
`;

const markXml = ({ g, rim, low = 0 }) =>
    vector(`    <group android:scaleX="${SCALE.toFixed(5)}" android:scaleY="${SCALE.toFixed(5)}" android:translateX="${AT[0].toFixed(3)}" android:translateY="${(AT[1] + low).toFixed(3)}">
        <path android:pathData="${G}"${rim ? ` android:strokeColor="${argb(rim[0], rim[1])}" android:strokeWidth="8"` : ''}>${gradientXml(g, 512, 117)}
        </path>
    </group>`);

const svg = ({ bg, g, rim, low = 0 }) => {
    const grad = (id, [a, b], s, p) =>
        `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${p}" y1="${s - p}" x2="${s - p}" y2="${p}"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
    const shape = (l) =>
        l.rect
            ? '<path d="M0 0H108V108H0Z" fill="url(#bg)"/>'
            : l.stroke
              ? `<path d="${l.d}" fill="none" stroke="${l.stroke}" stroke-width="${l.width}"/>`
              : `<path d="${l.d}" fill="${l.fill}" fill-opacity="${l.alpha ?? 1}"/>`;

    // Лаунчер показує середні 72 із 108 dp.
    return `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="18 18 72 72"><defs>${grad('bg', bg[0].rect, 108, 12)}${grad('g', g, 512, 117)}<clipPath id="m"><rect x="18" y="18" width="72" height="72" rx="20"/></clipPath></defs><g clip-path="url(#m)">${bg.map(shape).join('')}<path transform="translate(${AT[0]} ${AT[1] + low}) scale(${SCALE})" d="${G}" fill="url(#g)" ${rim ? `stroke="${rim[0]}" stroke-opacity="${rim[1]}" stroke-width="8"` : ''}/></g></svg>`;
};

const res = 'mobile/android/app/src/phone/res';
const out = 'public/images/app-icons';
for (const d of [`${res}/drawable`, `${res}/mipmap-anydpi-v26`, out])
    mkdirSync(d, { recursive: true });

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 192, height: 192 } });
for (const [name, icon] of Object.entries(ICONS)) {
    writeFileSync(
        `${res}/drawable/icon_${name}_bg.xml`,
        vector(icon.bg.map(layerXml).join('\n')),
    );
    writeFileSync(`${res}/drawable/icon_${name}_mark.xml`, markXml(icon));
    writeFileSync(
        `${res}/mipmap-anydpi-v26/ic_launcher_${name}.xml`,
        `<?xml version="1.0" encoding="utf-8"?>
<!-- Згенеровано scripts/app-icons.mjs -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/icon_${name}_bg" />
    <foreground android:drawable="@drawable/icon_${name}_mark" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`,
    );
    const webp = await page.evaluate(async (source) => {
        const image = new Image();
        image.src = `data:image/svg+xml;utf8,${encodeURIComponent(source)}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 192;
        canvas.getContext('2d').drawImage(image, 0, 0, 192, 192);

        return canvas.toDataURL('image/webp', 0.9);
    }, svg(icon));
    writeFileSync(
        `${out}/${name}.webp`,
        Buffer.from(webp.split(',')[1], 'base64'),
    );
}
await browser.close();
