// Туман, сяйво, деталі меню й значок. Тла, герої й чудовиська — справжні, їх тут немає. NODE_PATH=$(npm root -g) node art.cjs <тека images>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const out = process.argv[2];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const W = 1920, H = 1080;

const defs = `
<filter id="b40" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="40"/></filter>
<radialGradient id="glow"><stop offset="0" stop-color="#ffe2a6"/><stop offset=".18" stop-color="#f7b95e" stop-opacity=".75"/><stop offset=".5" stop-color="#d98238" stop-opacity=".22"/><stop offset="1" stop-color="#d98238" stop-opacity="0"/></radialGradient>
`;

const sky = (id, ...stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;

(async () => {
    fs.mkdirSync(out, { recursive: true });
    const browser = await chromium.launch();
    const shot = async (name, w, h, svg, dir = out) => {
        const page = await browser.newPage({ viewport: { width: w, height: h } });
        await page.setContent(`<style>*{margin:0}body{overflow:hidden}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${svg}</svg>`);
        await page.screenshot({ path: path.join(dir, name + '.png'), omitBackground: true });
        await page.close();
    };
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
