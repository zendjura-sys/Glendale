// Димові e2e-тести сайту: сервер уже запущений (php artisan serve) на E2E_BASE з базою E2eSeeder.
// Локально: E2E_BASE=http://127.0.0.1:8134 npx playwright test --trace off
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: '.',
    testMatch: '*.spec.mjs',
    timeout: 45_000,
    expect: { timeout: 10_000 },
    retries: process.env.CI ? 1 : 0,
    workers: 1,
    reporter: process.env.CI ? [['github'], ['list']] : 'list',
    use: {
        baseURL: process.env.E2E_BASE ?? 'http://127.0.0.1:8134',
        locale: 'uk-UA',
        trace: 'off',
        screenshot: 'only-on-failure',
        // Своя збірка Chromium (хмарне середовище): PW_CHROMIUM=/opt/pw-browsers/chromium/…
        launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
    },
    projects: [
        { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } } },
        { name: 'phone', use: { ...devices['Pixel 7'] } },
    ],
});
