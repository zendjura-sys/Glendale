// Тимчасові силуети, туман, деталі меню й значок. Тла — справжні, їх тут немає. NODE_PATH=$(npm root -g) node art.cjs <тека images>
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
    const shot = async (name, w, h, svg, dir = out) => {
        const page = await browser.newPage({ viewport: { width: w, height: h } });
        await page.setContent(`<style>*{margin:0}body{overflow:hidden}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${svg}</svg>`);
        await page.screenshot({ path: path.join(dir, name + '.png'), omitBackground: true });
        await page.close();
    };
    for (const [name, make] of Object.entries(people)) await shot(name, 760, 1000, make());
    // Смуга туману вдвічі ширша за екран, краї збігаються — її можна крутити по колу.
    let fog = '';
    for (let i = 0; i < 20; i++) {
        const x = rnd() * W, y = 170 + rnd() * 160, rx = 200 + rnd() * 260, ry = 40 + rnd() * 60, o = 0.12 + rnd() * 0.2;
        for (const dx of [-W, 0, W]) fog += `<ellipse cx="${x + dx}" cy="${y}" rx="${rx}" ry="${ry}" fill="#dbe6e9" opacity="${o}" filter="url(#b40)"/>`;
    }
    await shot('fog', W, 500, fog);
    await shot('glow', 700, 700, '<circle cx="350" cy="350" r="350" fill="url(#glow)"/>');
    // Деталі меню: поле тексту, кнопка вибору, затінення.
    const gui = path.join(out, '../gui');
    const fade = (id, x2, y2, ...s) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${s.map(([o, a]) => `<stop offset="${o}" stop-color="#0b1620" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
    for (const [dir, h] of [[gui, 320], [path.join(gui, 'phone'), 400]]) await shot('textbox', W, h, `${fade('t', 0, 1, [0, 0], [0.22, 0.82], [1, 0.95])}<rect width="${W}" height="${h}" fill="url(#t)"/>`, dir);
    await shot('shade', W, H, `${fade('m', 1, 0, [0, 0.86], [0.42, 0.45], [0.75, 0])}<rect width="${W}" height="${H}" fill="url(#m)"/>`, gui);
    for (const [dir, w] of [[path.join(gui, 'button'), 1185], [path.join(gui, 'phone/button'), 1500]])
        for (const [state, bg, bar] of [['idle', '#0f1f2bde', '#4b6a7a'], ['hover', '#1d3646f2', '#f2b45c']]) await shot(`choice_${state}_background`, w, 90, `<rect width="${w}" height="90" rx="10" fill="${bg}"/><rect x="16" y="22" width="6" height="46" rx="3" fill="${bar}"/>`, dir);
    // Значок застосунку: ліхтар у нічній синяві.
    const root = path.join(out, '../..');
    await shot('android-icon_foreground', 432, 432, '<g transform="translate(216 214) scale(1.15)"><circle r="170" fill="url(#glow)" opacity=".8"/><path d="M0 -92 q24 0 22 32 M-46 -44 L46 -44 L34 -64 L-34 -64Z M-36 56 L36 56 L30 72 L-30 72Z" fill="#0b151f"/><path d="M-32 -42 L32 -42 L28 56 L-28 56Z" fill="#ffd58a"/><path d="M-32 -42 L-28 56 M32 -42 L28 56" stroke="#0b151f" stroke-width="8"/><path d="M0 42 q-22 -24 0 -62 q22 38 0 62Z" fill="#fff6dc"/></g>', root);
    await shot('android-icon_background', 432, 432, `${sky('i', [0, '#1b3a50'], [1, '#0b1620'])}<rect width="432" height="432" fill="url(#i)"/>`, root);
    await browser.close();
})();
