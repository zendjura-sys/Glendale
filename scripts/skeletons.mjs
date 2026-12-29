/*
 * Готові зліпки сторінок для скелетонів першого візиту → resources/js/data/skeletons.json.
 * Запускати після великих змін вигляду, на демо-базі (не на робочому сайті):
 *   node scripts/skeletons.mjs http://127.0.0.1:8765 dev@shot.test secret123
 * Зберігаються лише прямокутники, без тексту й картинок. Далі скелетон уточнює сам браузер людини.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const [base, email, password] = process.argv.slice(2);
if (!base || !email || !password) {
    console.error('node scripts/skeletons.mjs <адреса> <пошта> <пароль>');
    process.exit(1);
}

/** Адреса демо → шаблон, за яким сторінку впізнають. */
const PAGES = {
    '/feed': '/feed',
    '/friends': '/friends',
    '/people': '/people',
    '/messages': '/messages',
    '/messages/1': '/messages/*',
    '/notifications': '/notifications',
    '/games': '/games',
    '/servers': '/servers',
    '/cinema': '/cinema',
    '/music': '/music',
    '/photos': '/photos',
    '/communities': '/communities',
    '/c/reideri_ua': '/c/*',
    '/clans': '/clans',
    '/clans/create': '/clans/create',
    '/clans/vovki': '/clans/*',
    '/families': '/families',
    '/families/create': '/families/create',
    '/f/corleone': '/f/*',
    '/events': '/events',
    '/tournaments': '/tournaments',
    '/party': '/party',
    '/quests': '/quests',
    '/season': '/season',
    '/hall-of-fame': '/hall-of-fame',
    '/phone': '/phone',
    '/help': '/help',
    '/developers': '/developers',
    '/plus': '/plus',
    '/settings/profile': '/settings/*',
    '/settings/account': '/settings/account',
    '/settings/appearance': '/settings/appearance',
    '/marta': '/*',
};

const out = { routes: {}, shapes: {} };
const browser = await chromium.launch();
for (const [key, width, height] of [
    ['d', 1440, 900],
    ['m', 390, 844],
]) {
    const context = await browser.newContext({
        viewport: { width, height },
        serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.goto(`${base}/login`);
    await page.locator('input[name=email]').fill(email);
    await page.locator('input[name=password]').fill(password);
    await page.locator('form button[type=submit]').first().click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
    for (const [path, pattern] of Object.entries(PAGES)) {
        const response = await page.goto(base + path);
        if (!response || response.status() >= 400) {
            console.warn(`пропущено ${path}: ${response?.status()}`);
            continue;
        }
        await page.waitForTimeout(5000);
        const shot = await page.evaluate(() => {
            let shapes = null;
            window.dispatchEvent(
                new CustomEvent('gc:skeleton-shoot', {
                    detail: (value) => {
                        shapes = value;
                    },
                }),
            );
            const memory = JSON.parse(
                localStorage.getItem('gc-skeletons-2') ?? 'null',
            );

            return {
                shapes,
                component: memory?.routes?.[window.location.pathname] ?? null,
                path: window.location.pathname,
            };
        });
        const found =
            shot.component ??
            (await page.evaluate(() => {
                const element = document.querySelector('[data-page]');
                const raw =
                    element?.getAttribute('data-page') === 'app'
                        ? element.textContent
                        : element?.getAttribute('data-page');

                return raw ? JSON.parse(raw).component : null;
            }));
        const component =
            found === 'messages/index' && pattern.endsWith('/*')
                ? `${found}#open`
                : found;
        if (!component || !shot.shapes) {
            console.warn(`без зліпка ${path} → ${shot.path} (${component})`);
            continue;
        }
        out.routes[pattern] = component;
        out.shapes[`${component}|${key}`] = shot.shapes;
        console.log(key, path, component, shot.shapes.length);
    }
    await context.close();
}
await browser.close();
writeFileSync(
    new URL('../resources/js/data/skeletons.json', import.meta.url),
    `${JSON.stringify(out)}\n`,
);
