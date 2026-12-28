/**
 * Картинки карток розділів сім’ї (public/images/family-sections/*.webp).
 * Кожна — «фото» розділу: розмитий фон із боке, головний предмет зі скла й світла,
 * другорядні предмети не в фокусі. Перегенерувати: node scripts/family-section-art.cjs
 * (потрібні playwright і python3 з Pillow). Будь-яку картинку можна замінити своєю з тією ж назвою.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const vm = require('node:vm');
const { chromium } = require('playwright');

const ICONS = path.join(
    __dirname,
    '../node_modules/lucide-react/dist/esm/icons',
);
const OUT = path.join(__dirname, '../public/images/family-sections');

/** Елементи іконки Lucide у вигляді SVG-розмітки. */
function icon(name) {
    const src = fs.readFileSync(path.join(ICONS, `${name}.js`), 'utf8');
    const body = src.slice(
        src.indexOf('__iconNode = ') + 13,
        src.indexOf('];\nconst') + 1,
    );
    const nodes = vm.runInNewContext(body);
    return nodes
        .map(([tag, attrs]) => {
            const a = Object.entries(attrs)
                .filter(([k]) => k !== 'key')
                .map(([k, v]) => `${k}="${v}"`)
                .join(' ');
            return `<${tag} ${a}/>`;
        })
        .join('');
}

// Розділ: головний предмет, другорядні, відтінки фону (hue) і сяйва.
const SCENES = {
    // Обкладинка огляду сім’ї (коли лідер не завантажив свою): широка, предмет праворуч.
    hero: {
        main: 'crown',
        extra: ['users', 'trophy', 'wallet'],
        hue: 240,
        glow: 255,
        w: 1280,
        h: 400,
    },
    overview: {
        main: 'layout-dashboard',
        extra: ['activity', 'users', 'wallet'],
        hue: 232,
        glow: 250,
    },
    reports: {
        main: 'file-text',
        extra: ['file-plus-2', 'paperclip', 'pen-line'],
        hue: 228,
        glow: 210,
    },
    queue: {
        main: 'clipboard-check',
        extra: ['check', 'clock-3', 'file-text'],
        hue: 205,
        glow: 190,
    },
    bank: {
        main: 'wallet',
        extra: ['coins', 'banknote', 'circle-dollar-sign'],
        hue: 160,
        glow: 145,
    },
    warehouse: {
        main: 'package',
        extra: ['boxes', 'package-open', 'container'],
        hue: 30,
        glow: 38,
    },
    assets: {
        main: 'key-round',
        extra: ['car', 'house', 'building-2'],
        hue: 175,
        glow: 165,
    },
    shifts: {
        main: 'calendar-clock',
        extra: ['clock-3', 'alarm-clock', 'timer'],
        hue: 215,
        glow: 200,
    },
    members: {
        main: 'users',
        extra: ['user-plus', 'user', 'contact'],
        hue: 245,
        glow: 260,
    },
    discipline: {
        main: 'gavel',
        extra: ['triangle-alert', 'shield-alert', 'scale'],
        hue: 350,
        glow: 5,
    },
    events: {
        main: 'calendar-days',
        extra: ['party-popper', 'map-pin', 'flag'],
        hue: 275,
        glow: 290,
    },
    rating: {
        main: 'trophy',
        extra: ['medal', 'chart-column', 'star'],
        hue: 42,
        glow: 48,
    },
    charter: {
        main: 'scale',
        extra: ['scroll-text', 'landmark', 'feather'],
        hue: 28,
        glow: 35,
    },
    wiki: {
        main: 'book-open',
        extra: ['bookmark', 'lightbulb', 'library'],
        hue: 190,
        glow: 180,
    },
    polls: {
        main: 'vote',
        extra: ['circle-check', 'chart-pie', 'hand'],
        hue: 310,
        glow: 320,
    },
    relations: {
        main: 'handshake',
        extra: ['swords', 'shield', 'flag'],
        hue: 0,
        glow: 220,
    },
    history: {
        main: 'history',
        extra: ['hourglass', 'image', 'scroll'],
        hue: 35,
        glow: 28,
    },
    audit: {
        main: 'scroll-text',
        extra: ['search', 'eye', 'list-checks'],
        hue: 220,
        glow: 215,
    },
    settings: {
        main: 'settings',
        extra: ['sliders-horizontal', 'shield-check', 'cog'],
        hue: 230,
        glow: 225,
    },
    talk: {
        main: 'messages-square',
        extra: ['message-circle', 'at-sign', 'reply'],
        hue: 250,
        glow: 240,
    },
    chat: {
        main: 'message-circle',
        extra: ['send', 'smile', 'image'],
        hue: 215,
        glow: 205,
    },
    voice: {
        main: 'mic',
        extra: ['headphones', 'audio-lines', 'volume-2'],
        hue: 150,
        glow: 140,
    },
    listen: {
        main: 'headphones',
        extra: ['music', 'disc-3', 'radio'],
        hue: 300,
        glow: 315,
    },
    // Клани й гільдії: ті самі картки, свої розділи.
    news: {
        main: 'newspaper',
        extra: ['megaphone', 'rss', 'bell'],
        hue: 200,
        glow: 195,
    },
    league: {
        main: 'medal',
        extra: ['swords', 'crown', 'trophy'],
        hue: 8,
        glow: 30,
    },
    // Спільноти: фото й стікери.
    photos: {
        main: 'camera',
        extra: ['image', 'aperture', 'film'],
        hue: 330,
        glow: 345,
    },
    stickers: {
        main: 'sticker',
        extra: ['smile', 'heart', 'sparkles'],
        hue: 265,
        glow: 42,
    },
};

/** Детермінований «випадок»: та сама картинка на кожну генерацію. */
function rng(seed) {
    let s = seed;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function svg(key, scene, seed, light = false) {
    const r = rng(seed);
    const W = scene.w ?? 640;
    const H = scene.h ?? 400;
    const { hue, glow } = scene;
    const bokeh = Array.from({ length: 16 }, () => {
        const x = r() * W;
        const y = r() * H * 0.8;
        const rad = 8 + r() * 34;
        const l = light ? 70 + r() * 25 : 55 + r() * 30;
        const a = light ? 0.25 + r() * 0.4 : 0.12 + r() * 0.35;
        return `<circle cx="${x}" cy="${y}" r="${rad}" fill="hsl(${glow + (r() - 0.5) * 30} 80% ${l}%)" opacity="${a}"/>`;
    }).join('');
    const extras = scene.extra
        .map((name, i) => {
            const pos = [
                [70, 70, 3.4, 4],
                [250, 30, 2.6, 6],
                [40, 220, 3.0, 5],
            ][i];
            return `<g transform="translate(${pos[0]} ${pos[1]}) scale(${pos[2]}) rotate(${(r() - 0.5) * 24} 12 12)" filter="url(#dof${i})" opacity="0.55">
                <g fill="none" stroke="hsl(${glow} ${light ? '55% 50%' : '90% 78%'})" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icon(name)}</g></g>`;
        })
        .join('');
    const main = icon(scene.main);
    const mx = W - 310;
    const my = 70;
    const ms = 10.5;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="hsl(${hue} ${light ? '55% 95%' : '45% 22%'})"/>
    <stop offset="0.55" stop-color="hsl(${hue} ${light ? '45% 89%' : '35% 12%'})"/>
    <stop offset="1" stop-color="hsl(${glow} ${light ? '50% 84%' : '40% 9%'})"/>
  </linearGradient>
  <radialGradient id="halo" cx="0.68" cy="0.42" r="0.5">
    <stop offset="0" stop-color="hsl(${glow} ${light ? '95% 80%' : '90% 62%'})" stop-opacity="${light ? 0.7 : 0.55}"/>
    <stop offset="1" stop-color="hsl(${glow} 90% 40%)" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${light ? `hsl(${glow} 80% 62%)` : '#fff'}" stop-opacity="0.95"/>
    <stop offset="0.5" stop-color="hsl(${glow} ${light ? '75% 52%' : '90% 85%'})" stop-opacity="0.9"/>
    <stop offset="1" stop-color="hsl(${glow} ${light ? '70% 40%' : '80% 65%'})" stop-opacity="${light ? 0.95 : 0.7}"/>
  </linearGradient>
  <filter id="bokeh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
  <filter id="dof0"><feGaussianBlur stdDeviation="1.1"/></filter>
  <filter id="dof1"><feGaussianBlur stdDeviation="1.6"/></filter>
  <filter id="dof2"><feGaussianBlur stdDeviation="0.8"/></filter>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.4"/></filter>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.05 0"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<g filter="url(#bokeh)">${bokeh}</g>
<rect width="${W}" height="${H}" fill="url(#halo)"/>
<ellipse cx="${mx + 12 * ms}" cy="${my + 23 * ms}" rx="150" ry="18" fill="${light ? `hsl(${hue} 40% 40%)` : '#000'}" opacity="${light ? 0.18 : 0.35}" filter="url(#bokeh)"/>
${extras}
<g transform="translate(${mx} ${my}) scale(${ms})" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <g stroke="hsl(${glow} 95% ${light ? 70 : 65}%)" stroke-width="3.2" opacity="${light ? 0.5 : 0.55}" filter="url(#glow)">${main}</g>
  <g stroke="url(#glass)" stroke-width="1.7">${main}</g>
  <g stroke="#fff" stroke-width="0.35" opacity="${light ? 0.95 : 0.8}" transform="translate(-0.25 -0.25)">${main}</g>
</g>
<rect width="${W}" height="${H}" filter="url(#grain)"/>
</svg>`;
}

void (async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await chromium.launch();
    const page = await browser.newPage();
    for (const light of [false, true]) {
        let seed = 7;
        for (const [key, scene] of Object.entries(SCENES)) {
            await page.setContent(
                `<body style="margin:0">${svg(key, scene, (seed += 101), light)}</body>`,
            );
            const png = path.join(OUT, `${key}${light ? '-light' : ''}.png`);
            await page.setViewportSize({
                width: scene.w ?? 640,
                height: scene.h ?? 400,
            });
            await page.screenshot({
                path: png,
                clip: {
                    x: 0,
                    y: 0,
                    width: scene.w ?? 640,
                    height: scene.h ?? 400,
                },
            });
            execFileSync('python3', [
                '-c',
                `from PIL import Image; Image.open('${png}').convert('RGB').save('${png.replace('.png', '.webp')}', quality=82, method=6)`,
            ]);
            fs.unlinkSync(png);
        }
    }
    await browser.close();
})();
