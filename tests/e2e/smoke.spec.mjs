// Димовий прохід ключових сторінок: вхід → лобі → профіль → повідомлення → кіно.
// Дані — database/seeders/E2eSeeder.php (людина e2e, подруга olena.e2e і розмова з нею).
import { expect, test } from '@playwright/test';

const EMAIL = 'e2e@gamecon.test';
const PASSWORD = 'e2e-password';

/** Помилки JS на сторінці — тест падає, навіть якщо сторінка «щось» показала. */
function watchErrors(page) {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    return errors;
}

async function login(page) {
    await page.goto('/login');
    await page.fill('input[name=email]', EMAIL);
    await page.fill('input[name=password]', PASSWORD);
    await page.press('input[name=password]', 'Enter');
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
}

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

test.describe('після входу', () => {
    test.beforeEach(async ({ page }) => login(page));

    test('лобі відкривається', async ({ page }) => {
        const errors = watchErrors(page);
        await page.goto('/feed');
        await expect(page.locator('main')).toBeVisible();
        await expect(page.locator('main')).not.toBeEmpty();
        expect(errors).toEqual([]);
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
