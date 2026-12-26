// Вхід один раз на весь прогін: сесію бережемо в .auth/e2e.json і використовуємо в усіх тестах
// «після входу». Так тести не впираються в ліміт спроб входу (5 на хвилину для однієї пошти).
import { test as setup } from '@playwright/test';

export const STATE = '.auth/e2e.json';

setup('вхід', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name=email]', 'e2e@gamecon.test');
    await page.fill('input[name=password]', 'e2e-password');
    await page.press('input[name=password]', 'Enter');
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
    await page.context().storageState({ path: STATE });
});
