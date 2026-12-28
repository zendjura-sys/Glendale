// Тимчасові малюнки проби: тла, силуети, туман. NODE_PATH=$(npm root -g) node art.cjs <тека images>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const out = process.argv[2];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const W = 1920, H = 1080;

const defs = `
<filter id="b4"><feGaussianBlur stdDeviation="4"/></filter>
<filter id="b14" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
<filter id="b40" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="40"/></filter>
<radialGradient id="glow"><stop offset="0" stop-color="#ffe2a6"/><stop offset=".18" stop-color="#f7b95e" stop-opacity=".75"/><stop offset=".5" stop-color="#d98238" stop-opacity=".22"/><stop offset="1" stop-color="#d98238" stop-opacity="0"/></radialGradient>
<linearGradient id="ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c475b"/><stop offset="1" stop-color="#0f1d2a"/></linearGradient>`;

const sky = (id, ...stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const ridge = (y, amp, step, color, op = 1) => {
    let d = `M-40 ${H} L-40 ${y}`;
    for (let x = -40; x <= W + step; x += step) {
        const ny = y + (rnd() - 0.5) * amp;
        d += ` S${x + step * 0.4} ${ny} ${x + step} ${y + (rnd() - 0.5) * amp}`;
    }
    return `<path d="${d} L${W + 200} ${H} Z" fill="${color}" opacity="${op}"/>`;
};
const mist = (y, h, color, op) => {
    let s = '';
    for (let i = 0; i < 9; i++) s += `<ellipse cx="${rnd() * W}" cy="${y + (rnd() - 0.5) * h}" rx="${260 + rnd() * 380}" ry="${24 + rnd() * h * 0.45}" fill="${color}" opacity="${op * (0.4 + rnd() * 0.6)}" filter="url(#b40)"/>`;
    return s;
};
const lantern = (x, y, s = 1, lit = true) => `<g transform="translate(${x} ${y}) scale(${s})">
${lit ? '<circle r="330" fill="url(#glow)" opacity=".85"/>' : ''}
<path d="M-6 60 L-10 560 L10 560 L6 60Z M0 -64 q34 0 34 30 M-46 -34 L46 -34 L34 -52 L-34 -52Z M-36 58 L36 58 L30 72 L-30 72Z" fill="#0b151f"/>
<path d="M-32 -32 L32 -32 L28 58 L-28 58Z" fill="${lit ? '#ffd58a' : '#1d2c3a'}"/><path d="M-32 -32 L-28 58 M32 -32 L28 58 M0 -32 L0 58" stroke="#0b151f" stroke-width="7"/>
${lit ? '<path d="M0 46 q-20 -22 0 -58 q20 36 0 58Z" fill="#fff6dc"/>' : ''}</g>`;
const pines = (y, n, min, max, color) => {
    let s = '';
    for (let i = 0; i < n; i++) {
        const x = (i + rnd()) * (W / n), h = min + rnd() * (max - min), w = h * 0.2;
        s += `<path d="M${x} ${y - h} l${w * 0.5} ${h * 0.36} l${-w * 0.22} -8 l${w * 0.55} ${h * 0.34} l${-w * 0.3} -10 l${w * 0.6} ${h * 0.36} L${x - w * 1.13} ${y + 10} l${w * 0.6} ${-h * 0.36} l${-w * 0.3} 10 l${w * 0.55} ${-h * 0.34} l${-w * 0.22} 8Z" fill="${color}"/>`;
    }
    return s;
};
const stones = (y, n, c) => Array.from({ length: n }, () => `<ellipse cx="${rnd() * W}" cy="${y + rnd() * (H - y)}" rx="${14 + rnd() * 52}" ry="${7 + rnd() * 18}" fill="${c}" opacity="${0.35 + rnd() * 0.5}"/>`).join('');

const scenes = {
    shore: () => `${sky('s', [0, '#152c40'], [0.42, '#47738a'], [0.55, '#c9b79a'], [0.56, '#2d5568'], [1, '#132838'])}
<rect width="${W}" height="${H}" fill="url(#s)"/><circle cx="1320" cy="560" r="420" fill="url(#glow)" opacity=".5"/>
<rect y="596" width="${W}" height="250" fill="#2a5366"/>${Array.from({ length: 60 }, () => { const y = 604 + rnd() * 220; return `<rect x="${rnd() * W}" y="${y}" width="${50 + (y - 590) * 1.1 * rnd()}" height="${1.5 + (y - 600) / 60}" rx="2" fill="#dcd2ba" opacity="${0.12 + rnd() * 0.32}"/>`; }).join('')}
${mist(590, 120, '#cfdadd', 0.55)}<path d="M0 846 Q420 770 900 826 T1920 780 V1080 H0Z" fill="#1c303d"/><path d="M0 846 Q420 770 900 826 T1920 780 V796 Q1400 860 900 842 T0 864Z" fill="#b9cbcf" opacity=".55"/>
${stones(860, 90, '#0e1b26')}<path d="M130 900 Q160 770 330 744 Q520 716 690 790 Q600 850 440 872 Q250 900 130 900Z" fill="#0f1f2b"/><path d="M150 880 Q340 830 660 794 M200 818 Q360 780 590 764" stroke="#29475a" stroke-width="6" fill="none"/><path d="M560 770 L760 700 L770 712 L590 790Z" fill="#0c1822"/>
${lantern(1520, 440, 0.86)}${mist(800, 90, '#aebfc6', 0.3)}`,
    bridge: () => `${sky('s', [0, '#122638'], [0.6, '#4a7081'], [1, '#1a3140'])}<rect width="${W}" height="${H}" fill="url(#s)"/>
${ridge(520, 130, 240, '#2c4c5e', 0.8)}${pines(660, 22, 160, 330, '#1b3444')}${mist(640, 170, '#c4d2d6', 0.6)}
<path d="M-40 700 Q960 560 1960 700 L1960 770 Q960 640 -40 770Z" fill="#0d1a25"/><path d="M-40 1080 L-40 860 Q960 700 1960 860 L1960 1080Z" fill="#162834"/>
${Array.from({ length: 17 }, (_, i) => { const x = i * 120, y = 700 - 70 * Math.sin((x / W) * Math.PI); return `<path d="M${x} ${y - 6} l0 ${170 - 0.0 * i} l22 0 l0 -176Z" fill="#0d1a25"/>`; }).join('')}
${Array.from({ length: 26 }, (_, i) => `<path d="M${960 + (i - 13) * 62} 800 L${960 + (i - 13) * 122} 1080" stroke="#0c1821" stroke-width="6" opacity=".8"/>`).join('')}
${lantern(300, 420, 0.7)}${lantern(1650, 420, 0.7, false)}${mist(960, 120, '#9fb4bd', 0.35)}`,
    road: () => `${sky('s', [0, '#0e1f2f'], [0.55, '#3b6172'], [1, '#13242f'])}<rect width="${W}" height="${H}" fill="url(#s)"/>
${pines(720, 26, 260, 520, '#264556')}${mist(660, 200, '#b9cad0', 0.6)}${pines(800, 12, 420, 720, '#132938')}
<path d="M880 700 Q1010 740 960 800 T700 1080 L1420 1080 Q1200 860 1060 790 T980 700Z" fill="#54707a"/><path d="M0 800 Q500 740 900 780 L700 1080 H0Z M1920 790 Q1500 740 1060 780 Q1220 880 1420 1080 H1920Z" fill="#0e1c26"/>
${lantern(1250, 560, 0.52)}${lantern(610, 560, 0.62)}${lantern(1015, 640, 0.22)}${lantern(1700, 500, 0.98, false)}${mist(850, 130, '#a9bdc5', 0.4)}`,
    gate: () => `${sky('s', [0, '#152437'], [0.5, '#476377'], [1, '#141f2b'])}<rect width="${W}" height="${H}" fill="url(#s)"/>
<path d="M0 300 H300 V210 H380 V300 H640 V150 H720 V110 H760 V150 H1160 V110 H1200 V150 H1280 V300 H1540 V210 H1620 V300 H1920 V860 H0Z" fill="#1b2d3c"/>
${Array.from({ length: 150 }, () => `<rect x="${rnd() * W}" y="${330 + rnd() * 480}" width="${40 + rnd() * 50}" height="20" rx="3" fill="#2a4152" opacity="${0.25 + rnd() * 0.4}"/>`).join('')}
<path d="M790 860 V480 Q960 280 1130 480 V860Z" fill="#0a141d"/><path d="M806 860 V488 Q880 392 954 384 V860Z M966 860 V384 Q1040 392 1114 488 V860Z" fill="#2c1f18"/>
${[560, 660, 760].map((y) => `<rect x="806" y="${y}" width="308" height="14" fill="#0d1115"/>`).join('')}<rect x="954" y="384" width="12" height="476" fill="#cfe0e4" opacity=".55" filter="url(#b4)"/>
${lantern(700, 520, 0.6)}${lantern(1220, 520, 0.6)}<path d="M0 860 H1920 V1080 H0Z" fill="#18262f"/>${stones(870, 60, '#0e1a23')}
<path d="M1420 930 L1460 250 Q1540 170 1630 250 L1680 930Z" fill="#8fa3aa"/><path d="M1590 215 Q1620 225 1630 250 L1680 930 L1610 930Z" fill="#5b717b"/>
${Array.from({ length: 22 }, (_, i) => { const y = 310 + i * 26; return `<rect x="${1476 - i * 1.2 + rnd() * 10}" y="${y}" width="${70 + rnd() * 66}" height="7" rx="3" fill="${rnd() > 0.35 ? '#ffd589' : '#54676f'}" opacity="${0.6 + rnd() * 0.4}"/>`; }).join('')}
<circle cx="1545" cy="560" r="380" fill="url(#glow)" opacity=".28"/>${mist(900, 90, '#b4c5cb', 0.3)}`,
};

// Силуети: форма, один знайомий предмет і тепле світло збоку. Облич немає навмисно — це тимчасові малюнки.
const rim = (d) => `<path d="${d}" fill="url(#ink)"/><path d="${d}" fill="none" stroke="#f2b45c" stroke-width="7" opacity=".95" mask="url(#side)"/>`;
const sprite = (body, extra) => `<mask id="side"><linearGradient id="sg"><stop offset=".45" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><rect width="760" height="1000" fill="url(#sg)"/></mask>${body}${extra}`;
const people = {
    kai: () => sprite(
        rim('M250 1000 L232 640 Q222 420 300 356 L352 330 L352 286 L428 286 L428 330 L482 356 Q556 420 548 640 L540 1000Z') +
        rim('M300 176 Q300 84 390 84 Q482 84 482 180 Q482 296 392 304 Q300 296 300 176Z') +
        rim('M286 214 Q262 96 340 78 L330 50 L380 66 Q408 34 434 62 L468 52 L468 88 Q520 116 494 214 L474 158 L446 176 L432 136 L394 174 L372 134 L336 182 L316 160Z') +
        rim('M482 380 Q560 420 596 560 L640 610 L606 646 L540 600 Q488 520 482 380Z'),
        `<g transform="translate(632 720) scale(.95)"><circle r="126" fill="url(#glow)"/><path d="M0 -104 q30 0 26 40 M-42 -52 L42 -52 L30 -70 L-30 -70Z M-34 48 L34 48 L28 62 L-28 62Z" fill="#0b151f" stroke="#0b151f" stroke-width="6"/><path d="M-30 -50 L30 -50 L26 48 L-26 48Z" fill="#ffd58a"/><path d="M-30 -50 L-26 48 M30 -50 L26 48" stroke="#0b151f" stroke-width="7"/><path d="M0 38 q-18 -20 0 -52 q18 32 0 52Z" fill="#fff6dc"/></g><path d="M300 366 Q392 430 484 366 L476 420 Q392 474 308 420Z" fill="#31536a"/>`),
    rina: () => sprite(
        rim('M480 150 Q640 160 620 330 Q610 420 660 480 Q540 470 540 330 Q540 230 470 220Z') +
        rim('M262 1000 L276 660 Q236 470 312 370 L356 344 L356 296 L426 296 L426 344 L472 370 Q540 470 506 660 L530 1000Z') +
        rim('M306 192 Q306 100 392 100 Q478 100 478 192 Q478 300 392 312 Q306 300 306 192Z') +
        rim('M292 236 Q272 86 392 78 Q520 84 492 226 L470 170 Q420 186 380 136 Q352 190 312 188Z') +
        rim('M316 384 Q236 430 226 580 L306 690 L340 664 L284 570 Q300 500 336 470Z'),
        `<path d="M302 352 Q392 418 486 352 L500 414 Q392 476 292 414Z" fill="#c4653a"/><path d="M308 404 L268 610 L322 590 L346 430Z" fill="#a9512d"/><circle cx="452" cy="520" r="20" fill="#f2b45c"/><path d="M300 700 H486 V724 H300Z" fill="#6d432d"/>`),
    tik: () => sprite(
        rim('M284 1000 L296 760 Q272 610 334 548 L370 526 L370 490 L430 490 L430 526 L466 548 Q522 610 500 760 L514 1000Z') +
        rim('M314 404 Q314 318 398 318 Q484 318 484 404 Q484 498 398 508 Q314 498 314 404Z') +
        rim('M296 390 Q292 288 398 282 Q506 288 500 384 L556 404 Q540 424 486 408 Q396 384 304 412Z') +
        rim('M480 580 Q560 620 574 700 L532 760 L500 740 L524 700 Q500 650 470 640Z'),
        `<path d="M340 540 L486 800 L462 812 L318 566Z" fill="#7b5638"/><path d="M430 770 H560 V900 H430Z" fill="#8a603c"/><path d="M430 770 H560 L495 830Z" fill="#6d4a2e"/><g fill="#e8d6ab"><rect x="446" y="690" width="22" height="90" rx="6"/><rect x="478" y="668" width="22" height="110" rx="6"/><rect x="512" y="700" width="22" height="80" rx="6"/></g>`),
    mira: () => sprite(
        rim('M292 196 Q282 80 392 72 Q506 80 494 200 L520 560 Q470 600 450 540 L440 300 L344 300 L334 540 Q312 600 264 560Z') +
        rim('M236 1000 L276 640 Q248 440 320 366 L358 340 L358 292 L426 292 L426 340 L466 366 Q536 440 508 640 L550 1000Z') +
        rim('M312 186 Q312 98 392 98 Q474 98 474 186 Q474 292 392 304 Q312 292 312 186Z') +
        rim('M298 220 Q284 84 392 76 Q502 84 488 220 L470 170 Q392 118 314 170Z'),
        `<path d="M344 352 L392 440 L440 352 L462 366 L404 520 L404 1000 L380 1000 L380 520 L322 366Z" fill="#9db4bb"/><path d="M300 640 L486 612 L506 760 L320 792Z" fill="#8fa3aa"/><g fill="#ffd589"><rect x="334" y="664" width="100" height="8" transform="rotate(-9 334 664)"/><rect x="338" y="692" width="126" height="8" transform="rotate(-9 338 692)"/><rect x="342" y="720" width="80" height="8" transform="rotate(-9 342 720)"/></g><path d="M512 560 L526 556 L540 690 L528 712 L518 692Z" fill="#cdd9dc"/>`),
    tyhoples: () => sprite(
        `<ellipse cx="380" cy="940" rx="330" ry="50" fill="#5fc4ff" opacity=".4" filter="url(#b14)"/>` +
        rim('M150 1000 Q170 560 250 400 Q300 290 420 300 Q560 320 590 520 Q640 760 640 1000 L590 930 L560 1000 L500 920 L450 1000 L390 930 L330 1000 L270 920 L210 1000Z') +
        rim('M300 430 Q270 270 390 236 Q530 250 510 440 Q460 520 390 516 Q320 500 300 430Z'),
        `<ellipse cx="398" cy="396" rx="78" ry="92" fill="#c9d8dc" opacity=".8" filter="url(#b14)"/><path d="M80 150 L110 140 L300 960 L270 970Z" fill="#0b151f"/><path d="M40 60 Q110 -10 130 150 L90 170Z" fill="#0b151f"/><circle cx="238" cy="560" r="120" fill="url(#glow)" opacity=".6"/><path d="M212 520 h52 l-6 80 h-40Z" fill="#e2a95b"/>${Array.from({ length: 16 }, (_, i) => `<path d="M${230 + i * 22} ${480 + (i % 4) * 40} q14 90 -8 ${180 + (i % 5) * 40}" stroke="#2e5a50" stroke-width="9" fill="none"/>`).join('')}`),
};

(async () => {
    fs.mkdirSync(out, { recursive: true });
    const browser = await chromium.launch();
    const shot = async (name, w, h, svg, transparent, dir = out) => {
        const page = await browser.newPage({ viewport: { width: w, height: h } });
        await page.setContent(`<style>*{margin:0}body{overflow:hidden}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${svg}</svg>`);
        await page.screenshot(transparent ? { path: path.join(dir, name + '.png'), omitBackground: true } : { path: path.join(dir, name + '.jpg'), quality: 90 });
        await page.close();
    };
    for (const [name, make] of Object.entries(scenes)) await shot(`bg ${name}`, W, H, make(), false);
    for (const [name, make] of Object.entries(people)) await shot(name, 760, 1000, make(), true);
    // Смуга туману вдвічі ширша за екран, краї збігаються — її можна крутити по колу.
    let fog = '';
    for (let i = 0; i < 20; i++) {
        const x = rnd() * W, y = 170 + rnd() * 160, rx = 200 + rnd() * 260, ry = 40 + rnd() * 60, o = 0.12 + rnd() * 0.2;
        for (const dx of [-W, 0, W]) fog += `<ellipse cx="${x + dx}" cy="${y}" rx="${rx}" ry="${ry}" fill="#dbe6e9" opacity="${o}" filter="url(#b40)"/>`;
    }
    await shot('fog', W, 500, fog, true);
    await shot('glow', 700, 700, '<circle cx="350" cy="350" r="350" fill="url(#glow)"/>', true);
    // Деталі меню: поле тексту, кнопка вибору, затінення.
    const gui = path.join(out, '../gui');
    const fade = (id, x2, y2, ...s) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${s.map(([o, a]) => `<stop offset="${o}" stop-color="#0b1620" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
    for (const [dir, h] of [[gui, 320], [path.join(gui, 'phone'), 400]]) await shot('textbox', W, h, `${fade('t', 0, 1, [0, 0], [0.22, 0.82], [1, 0.95])}<rect width="${W}" height="${h}" fill="url(#t)"/>`, true, dir);
    await shot('shade', W, H, `${fade('m', 1, 0, [0, 0.86], [0.42, 0.45], [0.75, 0])}<rect width="${W}" height="${H}" fill="url(#m)"/>`, true, gui);
    for (const [dir, w] of [[path.join(gui, 'button'), 1185], [path.join(gui, 'phone/button'), 1500]])
        for (const [state, bg, bar] of [['idle', '#0f1f2bde', '#4b6a7a'], ['hover', '#1d3646f2', '#f2b45c']]) await shot(`choice_${state}_background`, w, 90, `<rect width="${w}" height="90" rx="10" fill="${bg}"/><rect x="16" y="22" width="6" height="46" rx="3" fill="${bar}"/>`, true, dir);
    // Значок застосунку: ліхтар у нічній синяві.
    const root = path.join(out, '../..');
    await shot('android-icon_foreground', 432, 432, '<g transform="translate(216 214) scale(1.15)"><circle r="170" fill="url(#glow)" opacity=".8"/><path d="M0 -92 q24 0 22 32 M-46 -44 L46 -44 L34 -64 L-34 -64Z M-36 56 L36 56 L30 72 L-30 72Z" fill="#0b151f"/><path d="M-32 -42 L32 -42 L28 56 L-28 56Z" fill="#ffd58a"/><path d="M-32 -42 L-28 56 M32 -42 L28 56" stroke="#0b151f" stroke-width="8"/><path d="M0 42 q-22 -24 0 -62 q22 38 0 62Z" fill="#fff6dc"/></g>', true, root);
    await shot('android-icon_background', 432, 432, `${sky('i', [0, '#1b3a50'], [1, '#0b1620'])}<rect width="432" height="432" fill="url(#i)"/>`, true, root);
    await browser.close();
})();
