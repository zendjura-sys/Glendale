// Малює оформлення Системи: рамки, значки навичок і речей, магічне коло, значок застосунку.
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
<radialGradient id="orb"><stop offset="0" stop-color="#43367f"/><stop offset="1" stop-color="#130f30"/></radialGradient>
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

const line = (d, w = 5) => `<path d="${d}" fill="none" stroke="#fff3d0" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const solid = (d, o = 1) => `<path d="${d}" fill="#fff3d0" opacity="${o}"/>`;
const ring = (x, y, r, w = 5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff3d0" stroke-width="${w}"/>`;
const word = (x, y, size, t) => `<text x="${x}" y="${y}" font-family="Georgia,serif" font-weight="700" font-size="${size}" text-anchor="middle" fill="#fff3d0">${t}</text>`;
const skills = {
    truck: ['ex', line('M16 64V34H54V64 M54 44H70L82 55V64H16') + ring(32, 68, 7) + ring(68, 68, 7) + `<path d="M18 84L84 20" stroke="#ff6f7d" stroke-width="8" stroke-linecap="round"/>`],
    magnet: ['ex', `<path d="M28 20V52a22 22 0 0 0 44 0V20" fill="none" stroke="#fff3d0" stroke-width="13"/><path d="M28 14V28M72 14V28" stroke="#ff7fa8" stroke-width="13"/><path d="M50 52q-14 -11 -8 -19q5 -5 8 1q3 -6 8 -1q6 8 -8 19Z" fill="#ff7fa8"/>`],
    luck: ['ex', `<g transform="rotate(14 50 50)"><rect x="24" y="24" width="52" height="52" rx="10" fill="none" stroke="#fff3d0" stroke-width="5"/>${[[38, 38], [62, 38], [50, 50], [38, 62], [62, 62]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#fff3d0"/>`).join('')}</g>` + solid('M82 12l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z')],
    blade: ['ex', solid('M50 10L59 24V60H41V24Z', 0.95) + line('M32 62H68 M50 62V84') + `<ellipse cx="50" cy="16" rx="24" ry="7" fill="none" stroke="#ffd36b" stroke-width="4"/>`],
    storage: ['ex', line('M36 28Q50 38 64 28 M36 28L30 18H70L64 28 Q86 50 76 74 Q50 90 24 74 Q14 50 36 28') + line('M50 60q-7 -9 -14 0q7 9 14 0q7 -9 14 0q-7 9 -14 0', 4)],
    sync: ['ex', ring(50, 28, 11) + ring(28, 66, 11) + ring(72, 66, 11) + line('M44 38L34 56 M56 38L66 56 M40 66H60', 4)],
    dash: ['sss', solid('M58 10L30 54H48L40 90L74 42H54Z') + line('M12 34H28 M8 50H22 M12 66H26', 4)],
    language: ['sss', line('M14 20H58V48H34L24 58V48H14Z M66 38H86V68H78V78L66 68H44V58') + line('M24 34H48', 4)],
    shield: ['sss', line('M50 12L80 22V48Q78 74 50 88Q22 74 20 48V22Z') + word(50, 64, 42, '!')],
    chef: ['sss', line('M30 54Q12 50 18 34Q24 22 38 28Q50 10 62 28Q76 22 82 34Q88 50 70 54V80H30Z M30 68H70')],
    hidden: ['sss', line('M14 36Q32 26 50 38Q68 26 86 36Q86 66 66 66Q56 66 50 54Q44 66 34 66Q14 66 14 36Z') + solid('M26 46q8 -7 16 2q-9 6 -16 -2Z M74 46q-8 -7 -16 2q9 6 16 -2Z')],
    flurry: ['sss', [0, 1, 2, 3, 4].map((i) => solid(`M${18 + i * 14} ${84 - i * 3}Q${24 + i * 14} 50 ${34 + i * 13} ${14 + i * 3}Q${44 + i * 13} 52 ${18 + i * 14} ${84 - i * 3}Z`, 0.55 + i * 0.1)).join('')],
    tea: ['sss', line('M20 46H70V60Q68 82 45 82Q22 82 20 60Z M70 50Q86 50 82 62Q78 70 68 68') + line('M34 36q-6 -8 0 -16 M50 36q-6 -8 0 -16', 4)],
    detector: ['sss', line('M10 50Q50 12 90 50Q50 88 10 50Z') + ring(50, 50, 14) + solid('M50 44a6 6 0 1 0 .1 0Z')],
    double: ['sss', word(50, 62, 46, '×2') + line('M30 28L50 12L70 28 M34 78H66', 5)],
    spirit: ['sss', line('M24 82V44Q26 14 50 14Q74 14 76 44V82L66 72L58 82L50 72L42 82L34 72Z') + solid('M40 40a5 6 0 1 0 .1 0Z M60 40a5 6 0 1 0 .1 0Z') + line('M42 60Q50 54 58 60', 4)],
    charm: ['sss', ring(50, 50, 34) + solid('M38 40a4 5 0 1 0 .1 0Z M62 40a4 5 0 1 0 .1 0Z') + line('M34 58Q50 74 66 58') + `<path d="M22 60q6 -4 10 0 M68 60q6 -4 10 0" stroke="#ff9db8" stroke-width="5" fill="none"/>`],
    dragon: ['sss', solid('M50 10Q74 34 72 60Q70 86 50 88Q30 86 28 62Q28 48 38 40Q38 52 46 52Q54 36 50 10Z', 0.9) + `<path d="M50 56Q62 66 58 76Q54 84 50 84Q42 82 42 74Q42 66 50 56Z" fill="#5a2b7a"/>`],
};
const items = {
    bag: line('M36 30V22a14 14 0 0 1 28 0V30 M22 34H78L84 82H16Z M22 50H78') + ring(50, 58, 6),
    sword: solid('M76 14L84 22L46 62L38 54Z') + line('M30 48L52 70 M38 62L20 80'),
    ring: ring(50, 58, 24, 7) + solid('M50 14L62 24L50 38L38 24Z'),
    potion: line('M42 14H58 M44 16V36L26 68Q22 86 40 86H60Q78 86 74 68L56 36V16') + `<path d="M32 62H68L74 74Q74 84 60 84H40Q26 84 26 74Z" fill="#ff7f95"/>`,
    fang: solid('M34 14Q60 16 66 40Q68 66 44 90Q48 56 34 40Q26 26 34 14Z'),
    map: line('M14 26L38 16L62 26L86 16V74L62 84L38 74L14 84Z M38 16V74 M62 26V84', 4) + `<path d="M24 60q10 -20 26 -8t26 -14" stroke="#ff9d6b" stroke-width="5" stroke-dasharray="7 7" fill="none"/>`,
    pass: line('M20 18H80V82H20Z M32 36H68 M32 50H56', 4) + `<circle cx="64" cy="68" r="10" fill="#e0566b"/>`,
    coin: ring(50, 50, 32, 6) + solid('M50 28L56 44H72L59 54L64 70L50 60L36 70L41 54L28 44H44Z'),
    bite: line('M20 30L32 52L42 30L52 54L62 30L72 52L82 30 M26 72L36 54 M46 74L52 58 M66 74L70 56'),
    leap: line('M14 76Q40 6 76 58') + solid('M84 72L62 64L82 46Z'),
    lock: line('M26 46H74V84H26Z M36 46V32a14 14 0 0 1 28 0V46'),
};
const orb = (glyph, rank) => [160, 160, `<circle cx="80" cy="80" r="70" fill="url(#orb)" stroke="url(#${rank})" stroke-width="7"/><circle cx="80" cy="80" r="60" fill="none" stroke="url(#${rank})" stroke-width="1.5" opacity=".7"/><g transform="translate(35 35) scale(.9)">${glyph}</g>`];

const rune = (i) => ['M0 -14V14M0 -14L9 -5M0 0L9 9', 'M-7 -14V14M7 -14V14M-7 -4L7 4', 'M0 -14V14M-9 -4L0 -14L9 -4', 'M-8 -14L8 0L-8 14', 'M-8 -14V14M-8 -14L8 -4L-8 4', 'M-8 -14L8 14M8 -14L-8 14', 'M0 -14L9 0L0 14L-9 0Z', 'M-6 14V-14L8 -2'][i % 8];
const circle = () => {
    const at = (n, r, f) => Array.from({ length: n }, (_, i) => f(i, (360 / n) * i, r)).join('');
    const star = (n, k, r) => Array.from({ length: n }, (_, i) => { const a = (((i * k) % n) / n) * 2 * Math.PI; return `${i ? 'L' : 'M'}${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`; }).join('') + 'Z';
    return [1000, 1000, `<g transform="translate(500 500)" fill="none" stroke="url(#gold)" stroke-width="3"><circle r="484" stroke-width="5"/><circle r="468"/><circle r="398"/><circle r="386" stroke-width="1.5"/><path d="${star(8, 3, 386)}"/><path d="${star(3, 1, 250)}"/><path d="${star(3, 1, 250)}" transform="rotate(180)"/><circle r="252"/><circle r="150"/><circle r="138" stroke-width="1.5"/>${at(24, 433, (i, a, r) => `<path d="${rune(i * 5 + (i % 3))}" transform="rotate(${a}) translate(0 ${-r}) scale(1.35)" stroke-linecap="round"/>`)}${at(72, 460, (i, a, r) => `<path d="M0 ${-r}V${-r + (i % 6 ? 6 : 14)}" transform="rotate(${a})" stroke-width="2"/>`)}${at(8, 318, (i, a, r) => `<circle cx="0" cy="${-r}" r="20" transform="rotate(${a})" fill="#120e2c"/>`)}</g>`];
};

// Гоблін тимчасовий, поки не намальовано справжнього.
const goblin = `<ellipse cx="260" cy="430" rx="120" ry="130" fill="#7a5a35"/><path d="M150 330Q40 270 20 200Q130 200 190 270Z M370 330Q480 270 500 200Q390 200 330 270Z" fill="#6f9440"/><ellipse cx="260" cy="290" rx="112" ry="96" fill="#7fa84a"/><circle cx="216" cy="286" r="20" fill="#fff2a0"/><circle cx="304" cy="286" r="20" fill="#fff2a0"/><circle cx="222" cy="288" r="8"/><circle cx="298" cy="288" r="8"/><path d="M212 340Q260 366 312 336" stroke="#33441c" stroke-width="8" fill="none"/><path d="M160 226L180 90H340L360 226Q260 252 160 226Z" fill="#9aa3ad"/><path d="M176 122Q260 142 344 122" stroke="#6c747e" stroke-width="8" fill="none"/><path d="M350 200Q420 120 340 92" stroke="#6c747e" stroke-width="8" fill="none"/><path d="M360 380Q500 330 520 470Q520 590 400 580Q320 540 360 380Z" fill="#b89a62"/><path d="M372 388Q430 400 470 372" stroke="#6b5230" stroke-width="10" fill="none"/>`;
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
    // Ці значки вже намальовані, їх вирізає tools/cutout.py … icon.
    const drawn = ['truck', 'dash', 'bag', 'bite'];
    for (const [key, [rank, glyph]] of Object.entries(skills)) if (!drawn.includes(key)) add(`images/skill/${key}.png`, orb(glyph, rank));
    for (const [key, glyph] of Object.entries(items)) if (!drawn.includes(key)) add(`images/item/${key}.png`, orb(glyph, 'gold'));
    add('images/magic_circle.png', circle());
    add('images/spark.png', [40, 40, '<circle cx="20" cy="20" r="20" fill="url(#soft)"/>']);
    add('images/slash.png', [900, 500, '<path d="M20 470Q420 330 880 20Q560 330 20 470Z" fill="#fff" opacity=".95"/><path d="M20 470Q420 330 880 20Q560 330 20 470Z" fill="none" stroke="#8ce0ff" stroke-width="16" filter="url(#b6)"/>']);
    // Затінення ліворуч під назвою в головному меню.
    add('gui/shade.png', [1920, 1080, '<linearGradient id="m"><stop offset="0" stop-color="#120d2e" stop-opacity=".92"/><stop offset=".4" stop-color="#120d2e" stop-opacity=".6"/><stop offset=".72" stop-color="#120d2e" stop-opacity="0"/></linearGradient><rect width="1920" height="1080" fill="url(#m)"/>']);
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
    // Значок застосунку: вікно Системи з кривим німбом.
    add('../android-icon_foreground.png', [432, 432, '<g transform="translate(216 226)"><path d="M-74 -70H74L92 -52V62L74 80H-74L-92 62V-52Z" fill="url(#glass)" stroke="url(#gold)" stroke-width="10"/><path d="M-74 -52H74V62H-74Z" fill="none" stroke="#6fd0ff" stroke-width="3" opacity=".7"/><path d="M0 -44L13 -8L50 5L13 18L0 54L-13 18L-50 5L-13 -8Z" fill="#8fe0ff"/><ellipse cx="34" cy="-92" rx="62" ry="17" transform="rotate(14 34 -92)" fill="none" stroke="url(#gold)" stroke-width="13"/></g>']);
    add('../android-icon_background.png', [432, 432, '<radialGradient id="i"><stop offset="0" stop-color="#5a3fb0"/><stop offset="1" stop-color="#150f36"/></radialGradient><rect width="432" height="432" fill="url(#i)"/><g fill="#ffe9b0">' + Array.from({ length: 26 }, (_, n) => `<circle cx="${(n * 137) % 432}" cy="${(n * 211 + 40) % 432}" r="${2 + (n % 3)}" opacity=".7"/>`).join('') + '</g>']);
    add('images/goblin.png', [540, 600, goblin]);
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
