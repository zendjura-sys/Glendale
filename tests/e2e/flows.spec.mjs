// Головні шляхи людини від початку до кінця: реєстрація, оплата, сім'я, дзвінок, стрім.
// Потрібне все оточення: tests/e2e/stack.sh (сайт, Reverb, LiveKit, підставний банк).
import { expect, test } from '@playwright/test';

const guest = { cookies: [], origins: [] };
const media = { permissions: ['microphone', 'camera'] };
const uniq = Date.now().toString(36).slice(-6);

/** Друге вікно — інша людина (подруга Олена з E2eSeeder). */
async function friend(browser) {
    const context = await browser.newContext({ storageState: guest, ...media });
    const page = await context.newPage();
    await page.goto('/login');
    await page.fill('input[name=email]', 'olena.e2e@gamecon.test');
    await page.fill('input[name=password]', 'e2e-password');
    await page.press('input[name=password]', 'Enter');
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
    return { context, page };
}

/** Скільки байтів звуку й відео справді прийшло в цю вкладку. */
const watchPeers = () => {
    const Native = window.RTCPeerConnection;
    window.__peers = [];
    window.RTCPeerConnection = class extends Native {
        constructor(...args) {
            super(...args);
            window.__peers.push(this);
        }
    };
    window.__received = async (kind) => {
        let bytes = 0;
        for (const peer of window.__peers) {
            for (const row of (await peer.getStats()).values()) {
                if (row.type === 'inbound-rtp' && row.kind === kind) bytes += row.bytesReceived;
            }
        }
        return bytes;
    };
};

test.describe('реєстрація', () => {
    test.use({ storageState: guest });

    test('нова людина створює GC ID і потрапляє на сайт', async ({ page }) => {
        await page.goto('/register');
        await page.fill('input[name=first_name]', 'Новий');
        await page.fill('input[name=last_name]', 'Гравець');
        await page.fill('input[name=username]', `new_${uniq}`);
        await page.fill('input[name=email]', `new_${uniq}@gamecon.test`);
        await page.fill('input[name=password]', 'Dovgyi-parol-77');
        await page.fill('input[name=password_confirmation]', 'Dovgyi-parol-77');
        await page.fill('input[name=birthday]', '1995-05-05');
        await page.check('input[name=terms]');
        await page.waitForTimeout(3000); // Швидше за три секунди форму заповнює лише бот — сервер таке відхиляє.
        await page.click('[data-test=register-user-button]');
        await page.waitForURL((url) => !url.pathname.startsWith('/register'));
        const me = await page.request.get(`/new_${uniq}`);
        expect(me.status()).toBe(200);
    });
});

test('оплата: підписка GameCon+ діє після вебхука банку', async ({ page }) => {
    await page.goto('/plus');
    await page.getByRole('button', { name: /^(Підписатися|Продовжити)$/ }).first().click();
    const dialog = page.getByRole('dialog', { name: /GameCon\+/ });
    await dialog.getByRole('checkbox').last().check();
    await dialog.getByRole('button', { name: /Сплатити|Оплатити|Підписатися/ }).last().click();
    await expect(page.getByRole('heading', { name: /Тестовий банк/ })).toBeVisible();
    await page.getByRole('link', { name: 'Оплатити' }).click();
    await page.waitForURL(/\/plus\/billing/);
    await page.goto('/plus');
    await expect(page.getByText(/GameCon\+ активний/).first()).toBeVisible();
});

test('оплата: банк відмовив — підписки немає, помилку видно', async ({ browser }) => {
    const { context, page } = await friend(browser);
    await page.goto('/plus');
    await page.getByRole('button', { name: 'Підписатися' }).first().click();
    const dialog = page.getByRole('dialog', { name: /GameCon\+/ });
    await dialog.getByRole('checkbox').last().check();
    await dialog.getByRole('button', { name: /Сплатити|Оплатити|Підписатися/ }).last().click();
    await page.getByRole('link', { name: 'Відмова' }).click();
    await page.waitForURL(/\/plus\/billing/);
    await expect(page.getByText(/не пройшла|відхилено|не вдалася|Невдала/i).first()).toBeVisible();
    await page.goto('/plus');
    await expect(page.getByText(/GameCon\+ активний/)).toHaveCount(0);
    await context.close();
});

test('сім’я: три кроки — і сторінка нової сім’ї відкрита', async ({ page }) => {
    await page.goto('/families/create');
    await page.getByRole('button', { name: /E2E RP/ }).click();
    const next = page.getByRole('button', { name: 'Далі' });
    if (await next.isVisible()) await next.click();
    await page.getByPlaceholder('Scaletta Family').fill(`Родина ${uniq}`);
    await page.getByPlaceholder('SCL').fill(uniq.toUpperCase());
    await next.click();
    await page.getByPlaceholder('Marco_Scaletta').fill('Test_Player');
    await page.getByPlaceholder('12345').fill(String(Date.now()).slice(-6));
    await page.getByRole('button', { name: 'Створити сім’ю' }).click();
    await page.waitForURL(/welcome=1/);
    await expect(page.getByText(`Родина ${uniq}`).first()).toBeVisible();
});

test('дзвінок: виклик приходить, відповідь з’єднує, звук іде в обидва боки', async ({ page, context, browser }) => {
    await context.grantPermissions(media.permissions);
    const other = await friend(browser);
    for (const p of [page, other.page]) await p.addInitScript(watchPeers);
    await other.page.goto('/friends');
    await page.goto('/messages');
    await page.getByText('Олена Коваленко').first().click();
    await page.getByRole('button', { name: 'Зателефонувати' }).click();
    await other.page.getByRole('button', { name: 'Відповісти' }).click({ timeout: 20_000 });
    for (const p of [page, other.page]) {
        await expect.poll(() => p.evaluate(() => window.__received('audio')), { timeout: 30_000 }).toBeGreaterThan(1000);
    }
    await page.getByRole('button', { name: 'Покласти слухавку' }).first().click();
    await expect(other.page.getByRole('button', { name: 'Відповісти' })).toHaveCount(0);
    await other.context.close();
});

test('стрім: ведуча виходить в ефір, глядач бачить живе відео, кінець ефіру видно', async ({ page, browser, request }) => {
    const app = { Authorization: 'Bearer e2e-host-token', Accept: 'application/json' };
    const started = await request.post('/api/v1/site/livecast', { headers: app, data: { title: `Ефір ${uniq}` } });
    expect(started.status(), await started.text()).toBe(201);
    const id = (await started.json()).broadcast.id;
    const access = await (await request.post(`/api/v1/site/livecast/${id}/join`, { headers: app })).json();

    // Ведуча транслює із застосунку; тут її замінює чиста вкладка з тим самим доступом.
    const studio = await browser.newContext({ storageState: guest, ...media });
    const host = await studio.newPage();
    await host.goto('/robots.txt');
    await host.addScriptTag({ path: '../../node_modules/livekit-client/dist/livekit-client.umd.js' });
    await host.evaluate(async ({ url, token }) => {
        const room = new window.LivekitClient.Room();
        await room.connect(url, token);
        await room.localParticipant.enableCameraAndMicrophone();
    }, access);

    // Без дозволу на медіа Chromium ховає місцеву адресу, і з'єднання всередині однієї машини залежить від випадку.
    await page.context().grantPermissions(media.permissions);
    await page.goto(`/livecast/${id}`);
    await page.getByRole('button', { name: 'Дивитись ефір' }).click();
    await expect.poll(() => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('video')].map((v) => v.videoWidth))), { timeout: 30_000 }).toBeGreaterThan(100);

    expect((await request.post(`/api/v1/site/livecast/${id}/end`, { headers: app })).ok()).toBe(true);
    await expect(page.getByText(/(Ефір|Стрім) завершено/).first()).toBeVisible({ timeout: 30_000 });
    await studio.close();
});
