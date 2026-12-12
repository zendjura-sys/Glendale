// Перевірка після деплою в справжньому браузері: сторінка не порожня й без помилок JavaScript.
// curl бачить лише HTML з кодом 200 — а зламаний React дає порожній екран при тому самому 200.
//
//   node deploy/smoke.mjs <каталог з playwright-core> <шлях до headless_shell> <адреса> [адреса…]
import { createRequire } from 'node:module';
import path from 'node:path';

const [, , dir, executablePath, ...urls] = process.argv;
const { chromium } = createRequire(path.join(dir, 'package.json'))(
    'playwright-core',
);

const browser = await chromium.launch({
    executablePath,
    args: ['--no-sandbox'],
});
let failed = 0;

for (const url of urls) {
    const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
    });
    const page = await context.newPage();
    const errors = [];
    // Підказки, чому сторінка могла лишитися порожньою (друкуються лише при збої).
    const hints = [];
    page.on('pageerror', (error) =>
        errors.push(String(error.message || error)),
    );
    page.on('console', (message) => {
        if (message.type() === 'error')
            hints.push(`console: ${message.text()}`);
    });
    page.on('requestfailed', (request) =>
        hints.push(
            `запит не вдався: ${request.url()} (${request.failure()?.errorText ?? '?'})`,
        ),
    );
    page.on('response', (response) => {
        if (response.status() >= 400 && response.url().includes('/build/')) {
            errors.push(`${response.status()} ${response.url()}`);
        } else if (response.status() >= 400) {
            hints.push(`${response.status()} ${response.url()}`);
        }
    });
    // Помилки в асинхронному старті (Inertia resolve, import()) — це не pageerror, а відхилений проміс.
    await page.addInitScript(() => {
        window.addEventListener('unhandledrejection', (event) =>
            console.error(
                `unhandledrejection: ${event.reason?.stack || event.reason}`,
            ),
        );
    });

    let status = 0;
    try {
        const response = await page.goto(url, {
            waitUntil: 'networkidle',
            timeout: 45000,
        });
        status = response?.status() ?? 0;
    } catch (error) {
        errors.push(String(error.message || error));
    }
    // React малює не миттєво (сплеш, ліниві сторінки) — чекаємо текст до 10 с.
    await page
        .waitForFunction(
            () => !!document.querySelector('#app')?.innerText?.trim(),
            null,
            { timeout: 10000 },
        )
        .catch(() => {});
    const state = await page
        .evaluate(() => ({
            text: document.querySelector('#app')?.innerText?.trim() ?? '',
            hasApp: !!document.querySelector('#app'),
            title: document.title,
            scripts: [...document.scripts].map((s) => s.src).filter(Boolean)
                .length,
        }))
        .catch(() => ({ text: '', hasApp: false, title: '', scripts: 0 }));
    if (!state.text) {
        errors.push(
            state.hasApp
                ? 'сторінка порожня (#app без тексту)'
                : `немає #app — це не сторінка сайту (HTTP ${status}, «${state.title}»)`,
        );
        errors.push(
            `HTTP ${status}, заголовок «${state.title}», скриптів: ${state.scripts}`,
            ...hints,
        );
    }

    if (errors.length) {
        failed++;
        console.log(`✗ ${url}`);
        for (const error of errors.slice(0, 12))
            console.log(`    ${error.slice(0, 300)}`);
    } else {
        console.log(`✓ ${url}`);
    }
    await context.close();
}

await browser.close();
process.exit(failed ? 1 : 0);
