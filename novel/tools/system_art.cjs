// Малює оформлення Системи: рамки, кнопки, магічне коло, візерунки переходів.
// NODE_PATH=$(npm root -g) node tools/system_art.cjs game
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const game = process.argv[2];

const defs = `
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1c4"/><stop offset=".45" stop-color="#dfb04f"/><stop offset=".7" stop-color="#9a6a22"/><stop offset="1" stop-color="#f3d58a"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#231c4d"/><stop offset="1" stop-color="#0e0b24"/></linearGradient>
<linearGradient id="blood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b0d12"/><stop offset="1" stop-color="#160406"/></linearGradient>
<linearGradient id="ex" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset=".35" stop-color="#ffb25e"/><stop offset=".65" stop-color="#ff6fa6"/><stop offset="1" stop-color="#8ce8ff"/></linearGradient>
<linearGradient id="sss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9c6ff"/><stop offset=".5" stop-color="#8f6bff"/><stop offset="1" stop-color="#5cc8ff"/></linearGradient>
<radialGradient id="soft"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".25" stop-color="#ffe9b0" stop-opacity=".7"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>
<filter id="b6" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="b30" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="30"/></filter>`;

// Рамка на дев'ять частин: кути з завитком не тягнуться, боки — прості лінії.
const panel = (line, fill, gem) => {
    const s = 300;
    const corner = `<path d="M44 14 Q44 44 14 44" fill="none" stroke="${line}" stroke-width="3"/><path d="M58 24 q26 -4 34 10 q3 12 -9 11 q-9 -3 -3 -10 M24 58 q-4 26 10 34 q12 3 11 -9 q-3 -9 -10 -3" fill="none" stroke="${line}" stroke-width="3" stroke-linecap="round"/><path d="M30 16 L44 30 L30 44 L16 30Z" fill="${gem}" stroke="${line}" stroke-width="3"/><path d="M30 21 L38 30 L30 30Z" fill="#fff" opacity=".6"/>`;
    const flip = [[0, 0, 1, 1], [s, 0, -1, 1], [0, s, 1, -1], [s, s, -1, -1]].map(([x, y, a, b]) => `<g transform="translate(${x} ${y}) scale(${a} ${b})">${corner}</g>`).join('');
    return [s, s, `<path d="M44 14 H256 Q256 44 286 44 V256 Q256 256 256 286 H44 Q44 256 14 256 V44 Q44 44 44 14Z" fill="url(#${fill})" fill-opacity=".95" stroke="${line}" stroke-width="4"/><path d="M60 24 H240 M60 276 H240 M24 60 V240 M276 60 V240" stroke="${line}" stroke-width="1.5" opacity=".6"/>${flip}`];
};
// Кнопка з гострими боками й самоцвітом.
const plate = (w, h, fill, line, gem, glow) => {
    const m = h / 2;
    const d = `M${m * 0.8 + 6} 6 H${w - m * 0.8 - 6} L${w - 6} ${m} L${w - m * 0.8 - 6} ${h - 6} H${m * 0.8 + 6} L6 ${m}Z`;
    const g = (x) => `<path d="M${x} ${m - 11} L${x + 9} ${m} L${x} ${m + 11} L${x - 9} ${m}Z" fill="${gem}" stroke="${line}" stroke-width="2"/>`;
    return [w, h, `${glow ? `<path d="${d}" fill="none" stroke="${glow}" stroke-width="8" filter="url(#b6)"/>` : ''}<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="3"/>${g(m * 0.8 + 4)}${g(w - m * 0.8 - 4)}`];
};
const card = (rank, on) => [300, 214, `${on ? '<rect x="8" y="8" width="284" height="198" rx="18" fill="none" stroke="#ffe9a8" stroke-width="12" filter="url(#b6)"/>' : ''}<path d="M26 6 H274 L294 26 V188 L274 208 H26 L6 188 V26Z" fill="${on ? '#3a2d75' : '#1a1538'}" fill-opacity=".97" stroke="url(#${on ? 'gold' : rank})" stroke-width="${on ? 6 : 3}"/><path d="M30 16 H270 M30 198 H270" stroke="url(#${rank})" stroke-width="1.5" opacity=".5"/>`];


const rune = (i) => ['M0 -14V14M0 -14L9 -5M0 0L9 9', 'M-7 -14V14M7 -14V14M-7 -4L7 4', 'M0 -14V14M-9 -4L0 -14L9 -4', 'M-8 -14L8 0L-8 14', 'M-8 -14V14M-8 -14L8 -4L-8 4', 'M-8 -14L8 14M8 -14L-8 14', 'M0 -14L9 0L0 14L-9 0Z', 'M-6 14V-14L8 -2'][i % 8];
const circle = () => {
    const at = (n, r, f) => Array.from({ length: n }, (_, i) => f(i, (360 / n) * i, r)).join('');
    const star = (n, k, r) => Array.from({ length: n }, (_, i) => { const a = (((i * k) % n) / n) * 2 * Math.PI; return `${i ? 'L' : 'M'}${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`; }).join('') + 'Z';
    return [1000, 1000, `<g transform="translate(500 500)" fill="none" stroke="url(#gold)" stroke-width="3"><circle r="484" stroke-width="5"/><circle r="468"/><circle r="398"/><circle r="386" stroke-width="1.5"/><path d="${star(8, 3, 386)}"/><path d="${star(3, 1, 250)}"/><path d="${star(3, 1, 250)}" transform="rotate(180)"/><circle r="252"/><circle r="150"/><circle r="138" stroke-width="1.5"/>${at(24, 433, (i, a, r) => `<path d="${rune(i * 5 + (i % 3))}" transform="rotate(${a}) translate(0 ${-r}) scale(1.35)" stroke-linecap="round"/>`)}${at(72, 460, (i, a, r) => `<path d="M0 ${-r}V${-r + (i % 6 ? 6 : 14)}" transform="rotate(${a})" stroke-width="2"/>`)}${at(8, 318, (i, a, r) => `<circle cx="0" cy="${-r}" r="20" transform="rotate(${a})" fill="#120e2c"/>`)}</g>`];
};

const W = 1920;

(async () => {
    const browser = await chromium.launch();
    const context = await browser.newContext();
    const jobs = [];
    const add = (name, [w, h, svg]) => jobs.push({ name, w, h, svg });
    add('gui/sys/panel.png', panel('url(#gold)', 'glass', '#6fd0ff'));
    add('gui/sys/panel_alien.png', panel('#ff5a4d', 'blood', '#ffb03b'));
    for (const rank of ['ex', 'sss']) { add(`gui/sys/card_${rank}.png`, card(rank, false)); add(`gui/sys/card_${rank}_on.png`, card(rank, true)); }
    for (const [state, fill, stroke, gem, glow] of [['idle', '#1b1640', '#a98440', '#4aa8dc', ''], ['hover', '#3a2c78', '#ffe3a0', '#ff8fb4', '#ffcf6b'], ['insensitive', '#17142b', '#544b5e', '#39364c', '']]) {
        add(`gui/sys/plate_${state}.png`, plate(260, 84, fill, stroke, gem, glow));
        for (const [dir, w] of [['gui/button', 1185], ['gui/phone/button', 1500]]) if (state !== 'insensitive') add(`${dir}/choice_${state}_background.png`, plate(w, 96, fill + 'ee', stroke, gem, glow));
    }
    // Поле тексту: нічне скло, золота нитка й самоцвіт посередині.
    for (const [dir, h] of [['gui', 340], ['gui/phone', 420]]) {
        const wing = (k) => `<g transform="translate(960 34) scale(${k} 1)" fill="none" stroke="url(#gold)" stroke-width="4" stroke-linecap="round"><path d="M34 0H900Q920 0 922 22"/><path d="M60 0q30 -26 66 -10q22 14 2 22q-18 2 -14 -12 M150 0q24 16 50 6" /><path d="M70 9H890" stroke-width="1.5" opacity=".6"/></g>`;
        add(`${dir}/textbox.png`, [W, h, `<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1542" stop-opacity=".88"/><stop offset="1" stop-color="#0a0820" stop-opacity=".97"/></linearGradient><path d="M38 34H1882V${h}H38Z" fill="url(#t)"/><path d="M38 34V${h}M1882 34V${h}" stroke="url(#gold)" stroke-width="3" opacity=".7"/>${wing(1)}${wing(-1)}<path d="M960 6L982 34L960 62L938 34Z" fill="#6fd0ff" stroke="url(#gold)" stroke-width="5"/><path d="M960 14L974 34H960Z" fill="#fff" opacity=".7"/>`]);
    }
    add('gui/frame.png', panel('url(#gold)', 'glass', '#6fd0ff'));
    add('images/magic_circle.png', circle());
    add('images/spark.png', [40, 40, '<circle cx="20" cy="20" r="20" fill="url(#soft)"/>']);
    add('images/slash.png', [900, 500, '<path d="M20 470Q420 330 880 20Q560 330 20 470Z" fill="#fff" opacity=".95"/><path d="M20 470Q420 330 880 20Q560 330 20 470Z" fill="none" stroke="#8ce0ff" stroke-width="16" filter="url(#b6)"/>']);
    // Затінення ліворуч під назвою в головному меню.
    add('gui/shade.png', [1920, 1080, '<linearGradient id="m"><stop offset="0" stop-color="#120d2e" stop-opacity=".9"/><stop offset=".2" stop-color="#120d2e" stop-opacity=".72"/><stop offset=".42" stop-color="#120d2e" stop-opacity="0"/></linearGradient><rect width="1920" height="1080" fill="url(#m)"/>']);
    // Портрет у колі: маска й золоте кільце.
    add('gui/sys/medal_mask.png', [236, 236, '<circle cx="118" cy="118" r="108" fill="#fff"/>']);
    add('gui/sys/medal.png', [236, 236, '<circle cx="118" cy="118" r="110" fill="none" stroke="url(#gold)" stroke-width="6"/><circle cx="118" cy="118" r="102" fill="none" stroke="#dfb04f" stroke-opacity=".5" stroke-width="1.5"/><path d="M118 220L128 228L118 236L108 228Z" fill="#6fd0ff" stroke="#dfb04f" stroke-width="2"/>']);
    // Візерунки переходу між розділами: світле зникає першим. Плавні, тож вистачає чверті розміру.
    const html = (css) => `<foreignObject width="1920" height="1080"><div xmlns="http://www.w3.org/1999/xhtml" style="width:1920px;height:1080px;background:${css}"></div></foreignObject>`;
    add('gui/turn/clock.png', [480, 270, html('conic-gradient(from 0deg at 50% 48%, #fff, #000)')]);
    add('gui/turn/page.png', [480, 270, html('linear-gradient(108deg, #000, #fff)')]);
    const star = (r, turn) => `<path d="${Array.from({ length: 16 }, (_, n) => { const a = ((n / 16) * 360 + turn) * Math.PI / 180; const d = n % 2 ? r * 0.72 : r; return `${n ? 'L' : 'M'}${960 + d * Math.sin(a)} ${520 - d * Math.cos(a)}`; }).join('')}Z"`;
    add('gui/turn/portal.png', [480, 270, '<rect width="1920" height="1080"/>' + Array.from({ length: 64 }, (_, n) => `${star(1700 * (1 - n / 64), n * 1.4)} fill="rgb(${Array(3).fill(Math.round((n + 1) * 3.98)).join()})"/>`).join('')]);
    add('gui/turn/flame.png', [480, 270, '<filter id="f" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".006 .003" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.6 0 0 0 -.85"/></filter><linearGradient id="u" x1="0" y1="0" x2="0" y2="1"><stop offset="0"/><stop offset="1" stop-color="#fff"/></linearGradient><rect width="1920" height="1080" fill="url(#u)"/><rect width="1920" height="1080" filter="url(#f)" opacity=".62"/>']);
    add('gui/turn/line.png', [900, 40, '<g fill="none" stroke="#dfb04f" stroke-width="3" stroke-linecap="round"><path d="M20 20H400M500 20H880"/><path d="M400 20q14 -16 28 0t-14 10M500 20q-14 -16 -28 0t14 10"/></g><path d="M450 4L464 20L450 36L436 20Z" fill="#6fd0ff" stroke="#dfb04f" stroke-width="3"/><circle cx="14" cy="20" r="5" fill="#dfb04f"/><circle cx="886" cy="20" r="5" fill="#dfb04f"/>']);
    // М'яка тінь під чудовиськами.
    add('images/shadow.png', [820, 130, '<radialGradient id="d"><stop offset="0" stop-color="#1a1030" stop-opacity=".62"/><stop offset=".55" stop-color="#1a1030" stop-opacity=".4"/><stop offset="1" stop-color="#1a1030" stop-opacity="0"/></radialGradient><ellipse cx="410" cy="65" rx="410" ry="65" fill="url(#d)"/>']);
    await Promise.all(Array.from({ length: 4 }, async () => {
        const page = await context.newPage();
        for (let job; (job = jobs.shift()); ) {
            const file = path.join(game, job.name);
            fs.mkdirSync(path.dirname(file), { recursive: true });
            await page.setViewportSize({ width: job.w, height: job.h });
            await page.setContent(`<style>*{margin:0}body{overflow:hidden}</style><svg xmlns="http://www.w3.org/2000/svg" width="${job.w}" height="${job.h}" viewBox="0 0 ${job.w * (job.w === 480 ? 4 : 1)} ${job.h * (job.w === 480 ? 4 : 1)}" style="display:block"><defs>${defs}</defs>${job.svg}</svg>`);
            await page.screenshot({ path: file, omitBackground: true });
        }
    }));
    await browser.close();
})();
