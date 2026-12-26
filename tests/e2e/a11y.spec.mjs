// Доступність сайту (WCAG 2.2 AA): axe-core на ключових сторінках у світлій і темній темах,
// посилання «до вмісту» й клавіатура в меню доку. Швидка перевірка коду без браузера — npm run a11y:check.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const GUEST = ['/', '/login', '/register'];
const MEMBER = ['/feed', '/messages', '/olena.e2e', '/friends', '/music', '/cinema', '/games', '/notifications', '/settings/profile'];

/** Тему сторінка бере з розмітки сервера — підставляємо потрібну, щоб перевірити обидві. */
async function useTheme(page, theme) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript(() => sessionStorage.setItem('gc_splash_seen', '1'));
    await page.route(
        () => true,
        async (route) => {
            if (route.request().resourceType() !== 'document') return route.fallback();
            const response = await route.fetch({ maxRedirects: 0 });
            if (!(response.headers()['content-type'] ?? '').includes('html')) return route.fulfill({ response });
            const body = (await response.text())
                .replace(/(<html[^>]*?)class="[^"]*"/, `$1class="${theme}"`)
                .replace(/(<html[^>]*?)data-theme="[^"]*"/, `$1data-theme="${theme}"`)
                .replace(/data-theme-pref="[^"]*"/, `data-theme-pref="${theme}"`);
            await route.fulfill({ response, body });
        },
    );
}

/** Порушення axe рядками «правило: елемент» — так видно, що саме правити. */
async function violations(page, url) {
    await page.goto(url);
    await expect(page.locator('main').first()).not.toBeEmpty();
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await page.evaluate(AXE);
    return page.evaluate(
        async (rules) =>
            (await window.axe.run(document, { runOnly: rules, resultTypes: ['violations'] })).violations.flatMap((v) =>
                v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`),
            ),
        RULES,
    );
}

for (const theme of ['light', 'dark']) {
    test.describe(`тема ${theme}`, () => {
        test.beforeEach(({ page }) => useTheme(page, theme));

        test.describe('гість', () => {
            test.use({ storageState: { cookies: [], origins: [] } });
            for (const url of GUEST) {
                test(`${url} без порушень`, async ({ page }) => {
                    expect(await violations(page, url)).toEqual([]);
                    await expect(page.locator('html')).toHaveClass(new RegExp(theme));
                });
            }
        });

        for (const url of MEMBER) {
            test(`${url} без порушень`, async ({ page }) => {
                expect(await violations(page, url)).toEqual([]);
            });
        }
    });
}

test('зразок компонентів /admin/ui — обидві теми без порушень', async ({ browser }) => {
    const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await page.addInitScript(() => sessionStorage.setItem('gc_splash_seen', '1'));
    await page.goto('/login');
    await page.fill('input[name=email]', 'admin.e2e@gamecon.test');
    await page.fill('input[name=password]', 'e2e-password');
    await page.press('input[name=password]', 'Enter');
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
    for (const theme of ['light', 'dark']) expect(await violations(page, `/admin/ui/${theme}`)).toEqual([]);
});

test('перший Tab веде до вмісту', async ({ page }) => {
    await page.goto('/feed');
    await expect(page.locator('#main-content')).not.toBeEmpty();
    await page.keyboard.press('Tab');
    const skip = page.locator('a[href="#main-content"]').first();
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    // Не адреса: поки лобі довантажує блоки, Inertia може повернути її без якоря. Важливо, куди перейшов фокус.
    await expect(page.locator('#main-content')).toBeFocused();
});

test('сповіщення: фокус усередині, Escape повертає його на кнопку', async ({ page }) => {
    await page.goto('/feed');
    const button = page.locator('button[aria-label*="повіщення"]:visible').first();
    await expect(button).toBeVisible();
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Сповіщення' });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 20; i++) await page.keyboard.press('Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
});
