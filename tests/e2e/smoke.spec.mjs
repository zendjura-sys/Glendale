// Димовий прохід ключових сторінок: вхід → лобі → профіль → повідомлення → кіно.
// Дані — database/seeders/E2eSeeder.php (людина e2e, подруга olena.e2e і розмова з нею).
import { expect, test } from '@playwright/test';

const EMAIL = 'e2e@gamecon.test';

/** Помилки JS на сторінці — тест падає, навіть якщо сторінка «щось» показала. */
function watchErrors(page) {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    return errors;
}

// Гостьові тести — без збереженої сесії.
test.describe('гість', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('гість бачить сторінку входу', async ({ page }) => {
        const errors = watchErrors(page);
        await page.goto('/login');
        await expect(page.locator('input[name=email]')).toBeVisible();
        await expect(page.locator('input[name=password]')).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('хибний пароль — помилка, без входу', async ({ page }) => {
        await page.goto('/login');
        await page.fill('input[name=email]', EMAIL);
        await page.fill('input[name=password]', 'wrong-password');
        await page.press('input[name=password]', 'Enter');
        await expect(page).toHaveURL(/\/login/);
        await expect(page.locator('input[name=email]')).toBeVisible();
    });

    // Відкриті сторінки мають свою оболонку: оболонка мережі без акаунта падає.
    for (const path of ['/bots', '/developers/pro', '/developers/bots', '/gcid-protect', '/changelog', '/games', '/app', '/olena.e2e/card']) {
        test(`гість відкриває ${path}`, async ({ page }) => {
            const errors = watchErrors(page);
            await page.goto(path);
            await expect(page.locator('h1').first()).toBeVisible();
            await expect(page.getByText('Щось пішло не так')).toHaveCount(0);
            expect(errors).toEqual([]);
        });
    }
});

// Сесія вже є (проєкт setup) — без повторного входу.
test.describe('після входу', () => {
    test('лобі відкривається', async ({ page }) => {
        const errors = watchErrors(page);
        await page.goto('/feed');
        await expect(page.locator('main')).toBeVisible();
        await expect(page.locator('main')).not.toBeEmpty();
        expect(errors).toEqual([]);
    });

    test('меню на телефоні закривається одразу після вибору', async ({ page }, info) => {
        test.skip(info.project.name !== 'phone', 'нижнє меню є лише на телефоні');
        await page.goto('/feed');
        const sheet = page.locator('.gc-dock-sheet');
        await page.locator('[data-test=mobile-menu]').click();
        await sheet.getByRole('button', { name: 'Що нового' }).click();
        await expect(sheet).toHaveCount(0);
        await expect(page.getByRole('dialog', { name: 'Що нового' })).toBeVisible();
        await page.keyboard.press('Escape');
        await page.locator('[data-test=mobile-menu]').click();
        await sheet.locator('.gc-sections__grid a').first().click();
        await expect(sheet).toHaveCount(0);
    });

    test('меню на малому телефоні влазять на екран', async ({ page }, info) => {
        test.skip(info.project.name !== 'phone', 'шторки є лише на телефоні');
        await page.setViewportSize({ width: 360, height: 660 });
        /** Меню ціле на екрані, а вміст не ширший (і, де просимо, не вищий) за нього. */
        const fits = async (locator, scroll = false) => {
            await expect(locator).toBeVisible();
            await expect(async () => {
                const box = await locator.evaluate((el) => {
                    const r = el.getBoundingClientRect();
                    return { out: Math.min(r.left, r.top, innerWidth - r.right, innerHeight - r.bottom), x: el.scrollWidth - el.clientWidth, y: el.scrollHeight - el.clientHeight };
                });
                expect(box.out).toBeGreaterThanOrEqual(0);
                expect(box.x).toBeLessThanOrEqual(0);
                if (!scroll) expect(box.y).toBeLessThanOrEqual(0);
            }).toPass({ timeout: 5000 });
        };

        await page.goto('/music/charts');
        await page.locator('[data-test=mobile-menu]').click();
        await fits(page.locator('.gc-dock-sheet'));
        await page.keyboard.press('Escape');

        // Шторка з'являється під пальцем: дотик, що її відкрив, не має натиснути пункт.
        const more = page.locator('main').getByRole('button', { name: 'Ще', exact: true }).first();
        await more.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await more.tap();
        const menu = page.locator('[data-slot=dropdown-menu-content]');
        await fits(menu, true);
        await expect(page).toHaveURL(/music\/charts/);
        await menu.getByRole('menuitem', { name: 'Підходить для…' }).tap();
        const sub = page.locator('[data-slot=dropdown-menu-sub-content]');
        await fits(sub, true);
        await sub.getByRole('menuitem', { name: 'Назад' }).tap();
        await expect(sub).toHaveCount(0);
        await expect(menu).toBeVisible();
    });

    test('профіль подруги', async ({ page }) => {
        const errors = watchErrors(page);
        await page.goto('/olena.e2e');
        await expect(page.getByText('Олена Коваленко').first()).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('повідомлення: розмова з подругою', async ({ page }) => {
        const errors = watchErrors(page);
        await page.goto('/messages');
        await page.getByText('Олена Коваленко').first().click();
        await expect(page.getByText('Привіт! Зайдеш сьогодні на катку?').first()).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('кіно: список відкривається', async ({ page }) => {
        const errors = watchErrors(page);
        const res = await page.goto('/cinema');
        expect(res?.status()).toBeLessThan(400);
        await expect(page.locator('main')).toBeVisible();
        expect(errors).toEqual([]);
    });
});
