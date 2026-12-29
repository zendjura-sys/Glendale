/**
 * Скриншоти для довідки (/help): знімає справжні сторінки сайту й міряє, де лежать кнопки,
 * щоб стаття показала номер-мітку прямо на потрібному місці.
 *
 * Запуск (локальний сервер із демо-даними): node scripts/help-shots.cjs [id ...]
 *   HELP_BASE=http://127.0.0.1:8123 HELP_EMAIL=… HELP_PASSWORD=…
 * Пише public/images/help/<id>.webp і resources/js/components/help/help-shots.ts
 * (розмір кадру й зони у відсотках). Тексти міток — у App\Support\Help\HelpCatalog (блок shot).
 */
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.HELP_BASE || 'http://127.0.0.1:8123';
// Акаунт локального демо-сервера; паролі в репозиторій не кладемо.
const EMAIL = process.env.HELP_EMAIL;
const PASSWORD = process.env.HELP_PASSWORD;
if (!EMAIL || !PASSWORD) {
    console.error(
        'Вкажіть HELP_EMAIL і HELP_PASSWORD акаунта локального демо-сервера.',
    );
    process.exit(1);
}
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'public/images/help');
const MANIFEST = path.join(ROOT, 'resources/js/components/help/help-shots.ts');

const PC = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = { ...devices['Pixel 7'], deviceScaleFactor: 2 };

// Фон «гри» під оверлеєм SDK: сам оверлей прозорий.
const SCENE = `html{background:
 radial-gradient(60% 45% at 75% 30%, rgba(255,170,80,.55), transparent 70%),
 radial-gradient(50% 40% at 20% 70%, rgba(60,140,255,.45), transparent 70%),
 linear-gradient(180deg,#2b3a55 0%,#3d4a5c 45%,#1d2430 46%,#11161d 100%) fixed !important}`;

/** Прибрати з кадру службові плашки демо-сервера. */
async function tidy(p) {
    await p.evaluate(() => {
        // Найширший невисокий блок, що починається з тексту плашки демо-сервера, — це вона сама.
        const banners = [...document.querySelectorAll('main *')].filter(
            (el) =>
                (el.textContent || '')
                    .trim()
                    .startsWith('Сповіщення приходять із затримкою') &&
                el.getBoundingClientRect().height < 80,
        );
        banners.sort(
            (a, b) =>
                b.getBoundingClientRect().width -
                a.getBoundingClientRect().width,
        );
        banners[0]?.remove();
        [...document.querySelectorAll('button')]
            .find((b) => b.textContent.includes('Лише обов'))
            ?.click();
        document
            .querySelectorAll('[data-sonner-toaster]')
            .forEach((el) => el.remove());
        // Демо-дані без картинок: биті значки не потрібні на скриншоті.
        document.querySelectorAll('img').forEach((img) => {
            if (img.complete && img.naturalWidth === 0) img.remove();
        });
    });
}

const app = (p) => p.locator('section', { hasText: 'Client ID' }).first();

// Короткі пошуки зон для типових кадрів: текст, кнопка, заголовок, посилання, поле.
const T =
    (text, n = 0) =>
    (p) =>
        p.locator('main').getByText(text).nth(n);
const B = (name) => (p) =>
    p.locator('main').getByRole('button', { name }).first();
const H = (name) => (p) =>
    p.locator('main').getByRole('heading', { name }).first();
/** Кнопка або посилання з такою назвою. */
const C = (name) => (p) =>
    p
        .locator('main')
        .getByRole('button', { name })
        .or(p.locator('main').getByRole('link', { name }))
        .first();
const L = (name) => (p) =>
    p.locator('main').getByRole('link', { name }).first();
/** Кнопка будь-якої ролі (вкладка, перемикач, пункт меню) за текстом. */
const BT = (text) => (p) =>
    p.locator('button:visible', { hasText: text }).first();
/** Блок-картка навколо заголовка. */
const CARD = (name) => (p) =>
    H(name)(p).locator(
        'xpath=ancestor::*[self::section or self::form or contains(@class,"rounded")][1]',
    );
/** Прокрутити так, щоб елемент був під шапкою. */
const scrollTo =
    (find, offset = 140) =>
    async (p) => {
        const el = find(p);
        await el.waitFor();
        await el.evaluate(
            (e, o) =>
                window.scrollTo(
                    0,
                    e.getBoundingClientRect().top + window.scrollY - o,
                ),
            offset,
        );
        await p.waitForTimeout(600);
    };
/** Підтвердити пароль, якщо сторінка просить. */
const confirmPassword = async (p) => {
    const pw = p.locator('main input[type=password]');
    if (
        (await pw.count()) === 1 &&
        (await p.getByText('Підтвердьте пароль').count())
    ) {
        await pw.fill(PASSWORD);
        await pw.press('Enter');
        await p.waitForTimeout(2500);
    }
};

/**
 * Кадри: id → сторінка, пристрій, підготовка й зони (назва → локатор).
 * @type {Array<{id: string, url: string, device: object, guest?: boolean, prepare?: (p: import('playwright').Page) => Promise<void>, clip?: (p: import('playwright').Page) => import('playwright').Locator, regions: Record<string, (p: import('playwright').Page) => import('playwright').Locator>}>}
 */
const SHOTS = [
    {
        id: 'home-pc',
        url: '/dashboard',
        device: PC,
        regions: {
            logo: (p) => p.locator('a.gc-wordmark').first(),
            search: (p) => p.locator('.ios-header-search:visible').first(),
            rail: (p) => p.locator('.gc-rail'),
            sections: (p) => p.locator('header nav.gc-quick'),
            whatsnew: (p) =>
                p.locator('.gc-rail button[aria-label="Що нового"]'),
            bell: (p) => p.locator('header button[aria-label^="Сповіщення"]'),
            avatar: (p) => p.locator('.gc-rail__item--me'),
            hero: (p) => p.locator('.gc-lobby-hero').first(),
            ready: (p) => p.locator('.gc-ready-toggle').first(),
            quests: (p) =>
                p.locator('button[aria-label="Завдання дня"]').first(),
            now: (p) => p.locator('.gc-now-tile').first(),
            dock: (p) => p.locator('nav.gc-live-dock').first(),
            create: (p) => p.locator('header .gc-create'),
        },
    },
    {
        id: 'home-phone',
        url: '/dashboard',
        device: PHONE,
        regions: {
            search: (p) => p.locator('.ios-header-search:visible').first(),
            bell: (p) => p.locator('header button[aria-label^="Сповіщення"]'),
            hero: (p) => p.locator('.gc-lobby-hero').first(),
            ready: (p) => p.locator('.gc-ready-toggle').first(),
            'tab-profile': (p) => p.locator('.gc-profile-capsule').first(),
            create: (p) => p.locator('header .gc-header-create').first(),
            'tab-feed': (p) => p.locator('nav.gc-live-dock a').nth(0),
            'tab-chat': (p) => p.locator('nav.gc-live-dock a').nth(1),
            'tab-friends': (p) => p.locator('nav.gc-live-dock a').nth(2),
            menu: (p) => p.locator('nav.gc-live-dock .gc-dock-menu'),
        },
    },
    {
        id: 'post-pc',
        url: '/olena.kovalenko',
        device: PC,
        prepare: async (p) => {
            const post = p
                .locator('article', { hasText: /Збираємо(сь| вечір)/ })
                .first();
            await post.scrollIntoViewIfNeeded();
            await p.evaluate(() => window.scrollBy(0, -120));
            await p.waitForTimeout(600);
        },
        clip: (p) =>
            p.locator('article', { hasText: /Збираємо(сь| вечір)/ }).first(),
        regions: {
            author: (p) =>
                p
                    .locator('article', { hasText: /Збираємо(сь| вечір)/ })
                    .first()
                    .locator('a.font-semibold')
                    .first(),
            more: (p) =>
                p
                    .locator('article', { hasText: /Збираємо(сь| вечір)/ })
                    .first()
                    .locator('button:has(svg.lucide-ellipsis)')
                    .first(),
            actions: (p) =>
                p
                    .locator('article', { hasText: /Збираємо(сь| вечір)/ })
                    .first()
                    .locator('footer, [data-post-actions]')
                    .first(),
        },
    },
    {
        id: 'post-album',
        url: '/anastasiia.kravchenko',
        device: PC,
        prepare: async (p) => {
            const post = p
                .locator('article:has([data-media-carousel])')
                .first();
            await post.scrollIntoViewIfNeeded();
            await p.evaluate(() => window.scrollBy(0, -120));
            await p.locator('[data-media-carousel]').first().hover();
            await p.waitForTimeout(800);
        },
        clip: (p) => p.locator('article:has([data-media-carousel])').first(),
        regions: {
            counter: (p) => p.locator('[data-media-carousel] > span').first(),
            next: (p) =>
                p.locator('[data-media-carousel]').getByRole('button', {
                    name: 'Наступне',
                }),
            dots: (p) => p.locator('[data-media-carousel] > div').last(),
        },
    },
    {
        id: 'archive',
        url: '/archive',
        device: PC,
        regions: {
            auto: (p) => p.locator('[data-archive-auto]'),
            restore: B('Повернути на стіну'),
        },
    },
    {
        id: 'community-rules-accept',
        url: '/c/gamecon/settings',
        device: PC,
        prepare: scrollTo((p) => p.locator('[data-rules-accept]'), 260),
        regions: {
            toggle: (p) => p.locator('[data-rules-accept]'),
        },
    },
    {
        id: 'community-log',
        url: '/c/gamecon/log',
        device: PC,
        regions: {
            list: (p) => p.locator('main li, main article').first(),
        },
    },
    {
        id: 'family-charter',
        url: '/f/scaletta-family?open=charter',
        device: PC,
        prepare: scrollTo((p) => p.locator('[data-charter-text]'), 220),
        regions: {
            text: (p) => p.locator('[data-charter-text]'),
            quiz: (p) => p.locator('[data-charter-quiz]'),
        },
    },
    {
        id: 'family-wiki',
        url: '/f/scaletta-family/wiki',
        device: PC,
        prepare: scrollTo((p) => p.locator('[data-wiki-nav]'), 220),
        regions: {
            nav: (p) => p.locator('[data-wiki-nav]'),
            page: (p) => p.locator('[data-wiki-page]'),
        },
    },
    {
        id: 'family-relations',
        url: '/f/scaletta-family/relations',
        device: PC,
        prepare: scrollTo((p) => p.locator('[data-relation-form]'), 220),
        regions: {
            form: (p) => p.locator('[data-relation-form]'),
            list: (p) => p.locator('[data-relations]'),
        },
    },
    {
        id: 'family-history',
        url: '/f/scaletta-family/history',
        device: PC,
        prepare: scrollTo((p) => p.locator('[data-achievements]'), 260),
        regions: {
            achievements: (p) => p.locator('[data-achievements]'),
            timeline: (p) => p.locator('[data-timeline]'),
        },
    },
    {
        id: 'family-shift-goal',
        url: '/f/scaletta-family/shifts',
        device: PC,
        prepare: scrollTo((p) => p.locator('[data-shift-goal]').first(), 260),
        regions: {
            goal: (p) => p.locator('[data-shift-goal]').first(),
        },
    },
    {
        id: 'family-shift-partners',
        url: '/f/scaletta-family?open=shifts',
        device: PC,
        prepare: scrollTo(
            (p) => p.locator('[data-shift-partners]').first(),
            300,
        ),
        regions: {
            partners: (p) => p.locator('[data-shift-partners]').first(),
        },
    },
    {
        id: 'today',
        url: '/today',
        device: PC,
        regions: {
            summary: (p) => p.locator('[data-today-summary]'),
            facts: (p) => p.locator('[data-today-facts]'),
        },
    },
    {
        id: 'help-assistant',
        url: '/help',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('[data-site-assistant] input')
                .fill('Як взяти зміну в сім’ї?');
        },
        regions: {
            assistant: (p) => p.locator('[data-site-assistant]'),
        },
    },
    {
        id: 'ai-teammates',
        url: '/party/match',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('[data-ai-teammates] input')
                .fill('Шукаю двох у CS2 ввечері, з мікрофоном');
            await p.locator('[data-ai-teammates] button[type=submit]').click();
            await p.waitForTimeout(1500);
        },
        regions: {
            finder: (p) => p.locator('[data-ai-teammates]'),
        },
    },
    {
        id: 'games-pc',
        url: '/games',
        device: PC,
        regions: {
            search: (p) =>
                p.getByRole('textbox', { name: 'Знайти гру' }).locator('..'),
            tools: (p) =>
                p.locator('nav[aria-label="Інструменти для гравців"]'),
            platform: (p) =>
                p.locator('[role="radiogroup"][aria-label="Платформа"]'),
            genre: (p) => p.locator('select[aria-label="Жанр"]'),
            sort: (p) => p.locator('select[aria-label="Сортування"]'),
            modes: (p) =>
                p.getByRole('button', { name: 'На двох' }).locator('..'),
            letters: (p) =>
                p.locator('[role="group"][aria-label="Перша літера назви"]'),
        },
    },
    {
        id: 'cinema-assist',
        url: '/cinema/sintel-2010',
        device: PC,
        prepare: async (p) => {
            const bar = p.locator('[data-player-assist]');
            await bar.locator('select').selectOption('30');
            await bar.scrollIntoViewIfNeeded();
            await p.waitForTimeout(800);
        },
        clip: (p) => p.locator('[data-player-assist]'),
        regions: {
            sleep: (p) => p.locator('[data-player-assist] label').first(),
        },
    },
    {
        id: 'family-weekly',
        url: '/dashboard',
        device: PC,
        prepare: async (p) => {
            await p.locator('header button[aria-label^="Сповіщення"]').click();
            await p.waitForTimeout(1500);
        },
        regions: {
            bell: (p) => p.locator('header button[aria-label^="Сповіщення"]'),
            report: (p) =>
                p
                    .getByText(/^Тиждень у сім’ї/)
                    .first()
                    .locator(
                        'xpath=ancestor::*[self::a or self::button or self::li][1]',
                    ),
        },
    },
    {
        id: 'family-goals',
        url: '/f/scaletta-family',
        device: PC,
        prepare: async (p) => {
            await p.locator('[data-weekly-goals]').scrollIntoViewIfNeeded();
            await p.waitForTimeout(1200);
        },
        clip: (p) =>
            p
                .locator('[data-weekly-goals]')
                .locator('xpath=ancestor::section[1]'),
        regions: {
            goal: (p) => p.locator('[data-weekly-goals] li').first(),
            edit: (p) => p.getByRole('link', { name: 'Змінити' }).first(),
        },
    },
    {
        id: 'family-goals-settings',
        url: '/f/scaletta-family/settings#goals',
        device: PC,
        prepare: async (p) => {
            await p.locator('#goals').scrollIntoViewIfNeeded();
            await p.waitForTimeout(1000);
        },
        clip: (p) => p.locator('#goals'),
        regions: {
            type: (p) => p.locator('#goals select').first(),
            target: (p) => p.locator('#goals input[type="number"]').first(),
            reward: (p) =>
                p.locator('#goals input[placeholder^="Нагорода"]').first(),
            add: (p) =>
                p.locator('#goals').getByRole('button', { name: 'Зберегти' }),
        },
    },
    {
        id: 'contact-privacy',
        url: '/settings/privacy-check',
        device: PC,
        prepare: scrollTo(H('Хто може писати вам'), 160),
        regions: {
            messages: CARD('Хто може писати вам'),
            calls: CARD('Хто може дзвонити вам'),
            groups: CARD('Групові чати'),
        },
    },
    {
        id: 'dev-portal',
        url: '/developers',
        device: PC,
        regions: {
            sdk: (p) => p.getByRole('link', { name: 'Плагіни й SDK' }).first(),
            servers: (p) =>
                p.getByRole('link', { name: 'Для серверів GTA' }).first(),
            app: app,
            overlay: (p) => app(p).getByRole('button', { name: 'Оверлей' }),
            edit: (p) => app(p).getByRole('button', { name: 'Змінити' }),
            keys: (p) => app(p).getByText('Client ID').first(),
        },
    },
    {
        id: 'dev-keys',
        url: '/developers',
        device: PC,
        prepare: async (p) => {
            await app(p).scrollIntoViewIfNeeded();
            await p.waitForTimeout(400);
        },
        clip: app,
        regions: {
            client: (p) => app(p).getByText('Client ID').first().locator('..'),
            public: (p) =>
                app(p)
                    .getByText('Публічний ключ (можна в браузері)')
                    .first()
                    .locator('..'),
            bot: (p) => app(p).getByText('Токен бота').first().locator('../..'),
            token: (p) => app(p).getByRole('button', { name: 'Видати токен' }),
            redirects: (p) =>
                app(p)
                    .getByText(/Адреси повернення/)
                    .last(),
        },
    },
    {
        id: 'dev-new-app',
        url: '/developers',
        device: PC,
        prepare: async (p) => {
            await p
                .getByRole('button', { name: 'Новий застосунок' })
                .first()
                .click();
            await p.waitForTimeout(800);
            await p.locator('[data-app-form]').scrollIntoViewIfNeeded();
        },
        clip: (p) => p.locator('[data-app-form]'),
        regions: {
            name: (p) =>
                p
                    .locator('[data-app-form] label')
                    .filter({ hasText: /^Назва/ })
                    .first(),
            about: (p) =>
                p
                    .locator('[data-app-form]')
                    .getByText(/Опис \(бачать/)
                    .locator('..'),
            site: (p) =>
                p
                    .locator('[data-app-form] label')
                    .filter({ hasText: /^Сайт/ })
                    .first(),
            redirects: (p) =>
                p
                    .locator('[data-app-form]')
                    .getByText(/Адреси повернення \(redirect/)
                    .locator('..'),
            public: (p) =>
                p
                    .locator('[data-app-form]')
                    .getByText(/Публічний клієнт \(SPA/)
                    .locator('..'),
            scopes: (p) =>
                p
                    .locator('[data-app-form]')
                    .getByText(/Права, які застосунок/)
                    .locator('..'),
            save: (p) =>
                p
                    .locator('[data-app-form]')
                    .getByRole('button', { name: 'Створити' }),
        },
    },
    {
        id: 'dev-overlay',
        url: '/developers',
        device: PC,
        prepare: async (p) => {
            await app(p).getByRole('button', { name: 'Оверлей' }).click();
            await p.waitForTimeout(2500);
            await p
                .locator('[data-overlay-editor]')
                .first()
                .scrollIntoViewIfNeeded();
            await p.evaluate(() => {
                const el = document.querySelector('[data-overlay-editor]');
                window.scrollBy(0, el.getBoundingClientRect().top - 90);
            });
            await p.waitForTimeout(1500);
        },
        clip: (p) => p.locator('[data-overlay-editor]').first(),
        regions: {
            stage: (p) =>
                p.locator('[data-overlay-editor] [data-sdk-stage]').first(),
            look: (p) =>
                p
                    .locator('[data-overlay-editor]')
                    .getByRole('button', { name: 'Вигляд' })
                    .locator('..'),
        },
    },
    {
        id: 'dev-overlay-layout',
        url: '/developers',
        device: PC,
        prepare: async (p) => {
            await app(p).getByRole('button', { name: 'Оверлей' }).click();
            await p.waitForTimeout(2000);
            const group = p
                .locator('[data-overlay-editor]')
                .getByRole('button', { name: 'Розкладка' })
                .locator('..');
            await group.scrollIntoViewIfNeeded();
            await p.evaluate(() => window.scrollBy(0, -40));
            await p.waitForTimeout(800);
        },
        clip: (p) =>
            p
                .locator('[data-overlay-editor]')
                .getByRole('button', { name: 'Розкладка' })
                .locator('..'),
        regions: {
            sections: (p) =>
                p
                    .locator('[data-overlay-editor]')
                    .getByText('Розділи', { exact: true })
                    .locator('..'),
            corners: (p) => p.locator('[data-layout-board] > div').first(),
            tray: (p) => p.locator('[data-layout-board] > div').last(),
        },
    },
    {
        id: 'dev-overlay-publish',
        url: '/developers',
        device: PC,
        prepare: async (p) => {
            await app(p).getByRole('button', { name: 'Оверлей' }).click();
            await p.waitForTimeout(2000);
            await p.evaluate(() => {
                const el = document.querySelector('[data-overlay-actions]');
                window.scrollBy(
                    0,
                    el.getBoundingClientRect().bottom - window.innerHeight + 80,
                );
            });
            await p.waitForTimeout(800);
        },
        regions: {
            groups: (p) =>
                p.locator('[data-overlay-editor]').getByRole('button', {
                    name: 'Що гравцю дозволено міняти',
                }),
            items: (p) =>
                p
                    .locator('[data-overlay-editor]')
                    .getByRole('button', { name: 'Свої пункти в панелі' }),
            onboarding: (p) =>
                p
                    .locator('[data-overlay-editor]')
                    .getByRole('button', { name: 'Перший запуск і мова' }),
            draft: (p) =>
                p
                    .locator('[data-overlay-actions]')
                    .getByRole('button', { name: 'Зберегти чернетку' }),
            publish: (p) =>
                p
                    .locator('[data-overlay-actions]')
                    .getByRole('button', { name: 'Опублікувати' }),
        },
    },
    {
        id: 'dev-sdk',
        url: '/developers/sdk',
        device: PC,
        regions: {
            platforms: (p) => p.locator('[data-sdk="platforms"]').first(),
            sandbox: (p) => p.locator('[data-sdk="sandbox"]').first(),
            stage: (p) =>
                p.locator('[data-sdk="sandbox"] [data-sdk-stage]').first(),
        },
        prepare: async (p) => {
            await p
                .locator('[data-sdk="sandbox"]')
                .first()
                .scrollIntoViewIfNeeded();
            await p.evaluate(() => window.scrollBy(0, -260));
            await p.waitForTimeout(1500);
        },
    },
    {
        id: 'dev-sdk-code',
        url: '/developers/sdk',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('[data-sdk="code"]')
                .first()
                .scrollIntoViewIfNeeded();
            await p.waitForTimeout(800);
        },
        clip: (p) => p.locator('[data-sdk="code"]').first(),
        regions: {
            tabs: (p) => p.locator('[data-sdk="code"] h2 + div').first(),
            code: (p) => p.locator('[data-sdk="code"] pre').first(),
            copy: (p) =>
                p
                    .locator(
                        '[data-sdk="code"] button[aria-label="Скопіювати"]',
                    )
                    .first(),
        },
    },
    {
        id: 'dev-sdk-settings',
        url: '/developers/sdk',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('[data-sdk="settings"]')
                .first()
                .scrollIntoViewIfNeeded();
            await p.waitForTimeout(2500);
        },
        clip: (p) => p.locator('[data-sdk="settings"]').first(),
        regions: {
            code: (p) => p.locator('[data-sdk="settings"] pre').first(),
            toggle: (p) =>
                p
                    .locator('[data-sdk="settings"] .gamecon-settings .row')
                    .first(),
            account: (p) =>
                p
                    .locator('[data-sdk="settings"] .gamecon-settings .row')
                    .nth(1),
        },
    },
    {
        id: 'dev-plugins',
        url: '/developers/plugins',
        device: PC,
        regions: {
            filters: (p) => p.locator('[data-plugins="filters"]').first(),
            card: (p) => p.locator('[data-plugins="card"]').first(),
        },
    },
    {
        id: 'sdk-overlay',
        url: '/embed/overlay?demo=1&modules=hud,party,family,chat,drop',
        device: PC,
        prepare: async (p) => {
            await p.addStyleTag({ content: SCENE });
            await p.waitForTimeout(1500);
            await p.locator('.gc-sdk-drop').click();
            await p.waitForTimeout(1200);
        },
        regions: {
            drop: (p) => p.locator('.gc-sdk-drop'),
            panel: (p) => p.locator('.gc-sdk-panel'),
            tabs: (p) => p.locator('.gc-sdk-tabs'),
            stack: (p) => p.locator('.gc-sdk-stack').first(),
        },
    },
    {
        id: 'sdk-launcher',
        url: '/embed/launcher?demo=1',
        device: PC,
        prepare: async (p) => {
            await p.addStyleTag({ content: SCENE });
            await p.waitForTimeout(1800);
        },
        regions: {
            nav: (p) => p.locator('.gc-sdk-launcher-nav'),
            main: (p) => p.locator('.gc-sdk-launcher-main'),
            me: (p) => p.locator('.gc-sdk-me').first(),
        },
    },
    {
        id: 'link',
        url: '/link',
        device: PC,
        regions: {
            code: (p) => p.locator('input').first(),
            submit: (p) =>
                p
                    .getByRole('button')
                    .filter({ hasText: /Далі|Продовжити|Підтвердити/ })
                    .first(),
        },
    },
    {
        id: 'connected-apps',
        url: '/settings/connected-apps',
        device: PC,
        regions: {
            app: (p) =>
                p
                    .locator('main section, main li')
                    .filter({ has: p.getByRole('switch') })
                    .first(),
            overlay: (p) =>
                p
                    .getByRole('switch', { name: 'Оверлей GameCon у цій грі' })
                    .first(),
            revoke: (p) =>
                p
                    .getByRole('button', {
                        name: /Відключити|Від’єднати|Відкликати/,
                    })
                    .first(),
        },
    },
    {
        id: 'overlay-companion',
        url: '/settings/connected-apps',
        device: PC,
        prepare: async (p) => {
            // Демо-гравець міг вимкнути оверлей — для кадру вмикаємо.
            const toggle = p
                .getByRole('switch', { name: 'Оверлей GameCon у цій грі' })
                .first();
            if ((await toggle.getAttribute('aria-checked')) !== 'true') {
                await toggle.click();
                await p.waitForTimeout(1500);
            }
            await p
                .getByRole('button', { name: 'Налаштувати' })
                .first()
                .click();
            await p.waitForTimeout(1500);
        },
        clip: (p) => p.locator('[data-overlay-row]').first(),
        regions: {
            preset: (p) =>
                p
                    .locator('[data-overlay-companion] [role="radiogroup"]')
                    .first(),
            layout: (p) =>
                p
                    .locator('[data-overlay-companion] [role="radiogroup"]')
                    .nth(1),
            density: (p) =>
                p.locator('[data-overlay-companion] input[type="range"]'),
            streamer: (p) => p.getByRole('switch', { name: 'Режим стрімера' }),
            reset: (p) =>
                p.getByRole('button', { name: 'Скинути до вигляду гри' }),
        },
    },
    {
        id: 'register',
        url: '/register',
        // Форма вища за екран: кнопка й перехід до входу мають бути в кадрі.
        device: { ...PC, viewport: { width: 1440, height: 1000 } },
        guest: true,
        regions: {
            name: (p) => p.locator('input[name=first_name]'),
            email: (p) => p.locator('input[name=email]'),
            password: (p) => p.locator('input[name=password]'),
            create: (p) =>
                p.getByRole('button', { name: 'Створити GC ID' }).first(),
            login: (p) => p.getByRole('link', { name: /Уже є акаунт/ }).first(),
        },
    },
    {
        id: 'login',
        url: '/login',
        device: PC,
        guest: true,
        regions: {
            app: (p) =>
                p
                    .getByRole('button', {
                        name: 'Увійти через застосунок GameCon',
                    })
                    .first(),
            passkey: (p) =>
                p.getByRole('button', { name: 'Ключ доступу' }).first(),
            email: (p) => p.getByLabel('Електронна пошта').first(),
            forgot: (p) =>
                p.getByRole('link', { name: 'Не можу увійти' }).first(),
            submit: (p) =>
                p.getByRole('button', { name: 'Увійти', exact: true }).first(),
        },
    },
    {
        id: 'login-app',
        url: '/login',
        device: PC,
        guest: true,
        prepare: async (p) => {
            await p
                .getByRole('button', {
                    name: 'Увійти через застосунок GameCon',
                })
                .click();
            await p.waitForTimeout(2000);
        },
        regions: {
            qr: (p) => p.getByRole('dialog').locator('svg, img, canvas').nth(1),
            wait: (p) => p.getByText('Чекаємо на підтвердження'),
            send: (p) =>
                p.getByRole('button', { name: 'Надіслати запит у застосунок' }),
        },
    },
    {
        id: 'security-2fa',
        url: '/settings/security',
        device: PC,
        prepare: async (p) => {
            await confirmPassword(p);
            await scrollTo(H('Двофакторна автентифікація'))(p);
        },
        regions: {
            block: CARD('Двофакторна автентифікація'),
            enable: B('Увімкнути 2FA'),
        },
    },
    {
        id: 'security-passkeys',
        url: '/settings/security',
        device: PC,
        prepare: async (p) => {
            await confirmPassword(p);
            await scrollTo(B('Додати ключ'), 400)(p);
        },
        regions: {
            block: CARD('Ключі доступу'),
            add: B('Додати ключ'),
        },
    },
    {
        id: 'settings-profile',
        url: '/settings/profile',
        device: PC,
        regions: {
            menu: L('Профіль'),
            main: CARD('Основне'),
            save: B(/^Зберегти/),
        },
    },
    {
        id: 'settings-appearance',
        url: '/settings/appearance',
        device: PC,
        regions: {
            theme: CARD('Тема'),
            style: H('Стиль інтерфейсу'),
        },
    },
    {
        id: 'read-later',
        url: '/later',
        device: PC,
        regions: {
            title: H('Прочитати пізніше'),
            saved: L('Збережене'),
        },
    },
    {
        id: 'post-menu',
        url: '/dashboard',
        device: PC,
        prepare: async (p) => {
            const post = p
                .locator('article')
                .filter({ hasNot: p.getByText('Марк Шевченко') })
                .first();
            await post.scrollIntoViewIfNeeded();
            await p.evaluate(() => window.scrollBy(0, -120));
            await post
                .locator('button:has(svg.lucide-ellipsis)')
                .first()
                .click();
            await p.waitForTimeout(800);
        },
        regions: {
            menu: (p) => p.getByRole('menu').first(),
            hide: (p) =>
                p.getByRole('menuitem', { name: /Не цікаво|Сховати/ }).first(),
            mute: (p) => p.getByRole('menuitem', { name: /Заглушити/ }).first(),
        },
    },
    {
        id: 'saved',
        url: '/saved',
        device: PC,
        regions: {
            title: H('Збережене'),
            later: L('Прочитати пізніше'),
        },
    },
    {
        id: 'photos',
        url: '/photos',
        device: PC,
        regions: {
            create: B('Створити альбом'),
            albums: H('Альбоми'),
            all: H('Усі фотографії'),
        },
    },
    {
        id: 'post-menu-own',
        url: '/olena.kovalenko',
        device: PC,
        prepare: async (p) => {
            const post = p.locator('article').first();
            await post.scrollIntoViewIfNeeded();
            await p.evaluate(() => window.scrollBy(0, -120));
            await post
                .locator('button:has(svg.lucide-ellipsis)')
                .first()
                .click();
            await p.waitForTimeout(800);
        },
        regions: {
            menu: (p) => p.getByRole('menu').first(),
            series: (p) => p.getByRole('menuitem', { name: /серію/ }).first(),
        },
    },
    {
        id: 'messages',
        url: '/messages/7',
        device: PC,
        regions: {
            new: B('Нове повідомлення'),
            list: L(/Scaletta/),
            attach: B('Прикріпити'),
            info: B(/Інформація про (бесіду|чат)/),
        },
    },
    {
        id: 'chat-header',
        url: '/messages/7',
        device: PC,
        regions: {
            search: B('Пошук у чаті'),
            more: B('Ще'),
            info: B(/Інформація про (бесіду|чат)/),
        },
    },
    {
        id: 'chat-call',
        url: '/messages/1',
        device: PC,
        regions: {
            call: B(/Зателефонувати|Дзвінок|Подзвонити/),
            more: B('Ще'),
        },
    },
    {
        id: 'chat-voice',
        url: '/messages/7',
        device: PC,
        regions: {
            voice: B('Записати голосове'),
            emoji: B('Емодзі та стікери'),
            gif: B('GIF'),
        },
    },
    {
        id: 'phone',
        url: '/phone',
        device: PC,
        regions: {
            dialer: B('Подзвонити'),
            write: B('Написати'),
            privacy: H('Хто може дзвонити й писати за номером'),
            buy: H('Купити гарний номер'),
        },
    },
    {
        id: 'chat-pins',
        url: '/messages/7',
        device: PC,
        prepare: async (p) => {
            await B('Ще')(p).click();
            await p.waitForTimeout(900);
        },
        regions: {
            pin: (p) => p.getByText('Закріпити чат угорі'),
            note: (p) => p.getByText('Додати нотатку'),
            together: (p) => p.getByText('Слухати музику разом'),
        },
    },
    {
        id: 'community-settings',
        url: '/c/gamecon/settings',
        device: PC,
        prepare: scrollTo(H('Тип і доступ'), 160),
        regions: {
            type: CARD('Тип і доступ'),
            access: H('Доступ'),
        },
    },
    {
        id: 'community-calendar',
        url: '/c/gamecon/calendar',
        device: PC,
        regions: {
            add: B('Подія'),
            next: H('Найближчі'),
            month: C('Наступний місяць'),
        },
    },
    {
        id: 'community-files',
        url: '/c/gamecon/files',
        device: PC,
        regions: {
            access: B('Доступ'),
            add: B('Додати файл'),
            get: C(/^Завантажити/),
            more: B('Дії з файлом'),
        },
    },
    {
        id: 'dev-mods',
        url: '/developers/mods',
        device: PC,
        regions: {
            sample: (p) =>
                p.getByRole('link', { name: 'Готовий приклад' }).first(),
            parts: (p) => p.getByRole('link', { name: 'Усі команди' }).first(),
        },
    },
    {
        id: 'families',
        url: '/families',
        device: PC,
        regions: {
            create: C(/Створити сім/),
            mine: T('Scaletta Family'),
        },
    },
    {
        id: 'clans',
        url: '/clans',
        device: PC,
        regions: {
            create: C(/Створити/),
            filter: C(/Гільдії/),
            list: T('Нічні Соколи'),
        },
    },
    {
        id: 'events',
        url: '/events',
        device: PC,
        regions: {
            filter: B('Сім’ї'),
            subscribe: B('Копіювати посилання'),
            releases: (p) =>
                p.locator('main').getByText('Релізи і сезони').first(),
        },
    },
    {
        id: 'party',
        url: '/party',
        device: PC,
        regions: {
            match: C('Підбір тімейтів'),
            ready: B('Я готовий грати'),
            now: H('Готові грати зараз'),
        },
    },
    {
        id: 'tierlists',
        url: '/tierlists',
        device: PC,
        regions: {
            title: H('Тір-листи'),
            new: (p) => p.locator('main a[href$="/tierlists/new"]').first(),
        },
    },
    {
        id: 'configs',
        url: '/configs',
        device: PC,
        regions: {
            share: B('Поділитися'),
            sort: B('Популярні'),
            kind: B('Приціл'),
        },
    },
    {
        id: 'game-nights',
        url: '/game-nights',
        device: PC,
        regions: {
            plan: B('Запланувати'),
            time: B('+ Ще варіант часу'),
            invite: B('Покликати друзів'),
        },
    },
    {
        id: 'server-owner',
        url: '/servers/quant-rp',
        device: PC,
        prepare: scrollTo(H('Офіційні новини сервера'), 200),
        regions: {
            news: H('Офіційні новини сервера'),
            manage: C(/Опублікувати/),
        },
    },
    {
        id: 'server-characters',
        url: '/servers/quant-rp',
        device: PC,
        prepare: scrollTo(H('Персонажі гравців'), 160),
        regions: {
            chars: H('Персонажі гравців'),
            reviews: H('Відгуки'),
        },
    },
    {
        id: 'playing-status',
        url: '/dashboard',
        device: PC,
        prepare: async (p) => {
            await p.locator('.gc-rail__item--me').click();
            await p.waitForTimeout(1200);
        },
        regions: {
            status: (p) =>
                p
                    .getByRole('menu')
                    .getByText(/Стрімлю/)
                    .first(),
        },
    },
    {
        id: 'movie-status',
        url: '/cinema/sintel-2010',
        device: PC,
        regions: {
            status: B('В планах'),
            collection: B('У добірку'),
        },
    },
    {
        id: 'movie-together',
        url: '/cinema/sintel-2010',
        device: PC,
        prepare: async (p) => {
            await B('Ще')(p).click();
            await p.waitForTimeout(800);
        },
        regions: {
            together: (p) =>
                p.getByRole('menuitem', { name: 'Дивитися разом' }),
        },
    },
    {
        id: 'cinema-roulette',
        url: '/cinema/roulette',
        device: PC,
        regions: {
            type: B('Фільм'),
            seen: (p) =>
                p.locator('main').getByText('Без переглянутого').first(),
            spin: B('Крутити'),
        },
    },
    {
        id: 'movie-lists',
        url: '/cinema/lists',
        device: PC,
        regions: {
            tabs: C('Популярні'),
            mine: C('Мої'),
            list: T('Короткі мультфільми на вечір'),
        },
    },
    {
        id: 'music-upload',
        url: '/music',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('main')
                .getByRole('button', { name: 'Завантажити' })
                .first()
                .click();
            await p.waitForTimeout(1200);
        },
        regions: {
            file: (p) => p.getByRole('tab', { name: 'Файл' }),
            link: (p) => p.getByRole('tab', { name: 'За посиланням' }),
        },
    },
    {
        id: 'music-track-menu',
        url: '/music/charts',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('main')
                .getByRole('button', { name: 'Ще' })
                .first()
                .click();
            await p.waitForTimeout(900);
        },
        regions: {
            menu: (p) => p.getByRole('menu').first(),
            edit: (p) =>
                p
                    .getByRole('menuitem', { name: /Редагувати|Відомості/ })
                    .first(),
        },
    },
    {
        id: 'music-player',
        url: '/music/charts',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('main')
                .getByRole('button', { name: /Карпатський дрифт/ })
                .first()
                .click();
            await p.waitForTimeout(1500);
        },
        regions: {
            lyrics: (p) =>
                p.getByRole('button', { name: 'Текст пісні' }).first(),
            volume: (p) => p.getByRole('slider', { name: 'Гучність' }).first(),
            next: (p) => p.getByRole('button', { name: 'Наступний' }).first(),
            together: (p) =>
                p.getByRole('button', { name: /Слухати разом/ }).first(),
        },
    },
    {
        id: 'music-queue',
        url: '/music/charts',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('main')
                .getByRole('button', { name: /Карпатський дрифт/ })
                .first()
                .click();
            await p.waitForTimeout(1500);
        },
        regions: {
            queue: (p) =>
                p.getByRole('button', { name: 'Далі в черзі' }).first(),
            shuffle: (p) =>
                p.getByRole('button', { name: 'Перемішати' }).first(),
            together: (p) =>
                p.getByRole('button', { name: 'Слухати разом' }).last(),
        },
    },
    {
        id: 'music-radio',
        url: '/music/radio',
        device: PC,
        regions: {
            mine: T('Ваша станція'),
            together: C('Слухати радіо разом'),
        },
    },
    {
        id: 'music-connect',
        url: '/music/charts',
        device: PC,
        prepare: async (p) => {
            // «Пристрої» з’являються, коли відкрито ще один пристрій: друга вкладка й буде ним.
            const other = await (
                await p
                    .context()
                    .browser()
                    .newContext({
                        storageState: {
                            cookies: await p.context().cookies(),
                            origins: [],
                        },
                    })
            ).newPage();
            await other.goto(BASE + '/music/charts');
            await other.waitForTimeout(2500);
            await p.bringToFront();
            await p
                .locator('main')
                .getByRole('button', { name: /Карпатський дрифт/ })
                .first()
                .click();
            await p.waitForTimeout(1500);
        },
        regions: {
            devices: (p) => p.getByRole('button', { name: 'Пристрої' }).last(),
        },
    },
    {
        id: 'moments',
        url: '/moments',
        device: PC,
        regions: {
            add: B('Додати момент'),
            week: B('Найкраще за тиждень'),
            like: B('Подобається'),
            friends: B('Друзі'),
        },
    },
    {
        id: 'wrapped',
        url: '/wrapped',
        device: PC,
        regions: {
            title: (p) => p.getByRole('heading').first(),
        },
    },
    {
        id: 'level',
        url: '/level',
        device: PC,
        regions: {
            level: H('Гравець'),
            xp: H('Звідки досвід'),
            daily: C('Завдання дня'),
        },
    },
    {
        id: 'invite',
        url: '/invite',
        device: PC,
        regions: {
            copy: B('Копіювати'),
            share: B('Поділитися'),
            rewards: H('Нагороди'),
        },
    },
    {
        id: 'trivia',
        url: '/games/trivia',
        device: PC,
        regions: {
            title: H('Вікторина дня'),
            answer: (p) => p.locator('main [role=radio], main button').nth(1),
        },
    },
    {
        id: 'journal',
        url: '/journal',
        device: PC,
        regions: {
            mood: B('Чудово'),
            save: B('Записати'),
        },
    },
    {
        id: 'memories',
        url: '/memories',
        device: PC,
        regions: {
            title: H('Цього дня'),
        },
    },
    {
        id: 'awards',
        url: '/games/awards',
        device: PC,
        regions: {
            title: H(/Гра року/),
            pick: B('Обрати гру'),
        },
    },
    {
        id: 'trailers',
        url: '/games/trailers',
        device: PC,
        regions: {
            title: H('Трейлери'),
        },
    },
    {
        id: 'plus',
        url: '/plus',
        device: PC,
        regions: {
            buy: (p) =>
                p
                    .getByRole('button', { name: /Продовжити|Підписатися/ })
                    .first(),
            billing: L('Оплата й підписки'),
            compare: L('Порівняти всі підписки'),
        },
    },
    {
        id: 'app-page',
        url: '/app',
        device: PC,
        regions: {
            title: (p) =>
                p.getByRole('heading', { name: /GameCon на телефоні/ }),
        },
    },
    {
        id: 'plus-style',
        url: '/plus',
        device: PC,
        prepare: scrollTo(
            (p) => p.getByText('Значок і колір ніку').first(),
            260,
        ),
        regions: {
            style: (p) => p.getByText('Значок і колір ніку').first(),
            frame: (p) => p.getByText('Анімований профіль').first(),
        },
    },
    {
        id: 'plus-billing',
        url: '/plus/billing',
        device: PC,
        prepare: scrollTo(H('Автопродовження'), 200),
        regions: {
            auto: H('Автопродовження'),
            cards: H('Збережені картки'),
        },
    },
    {
        id: 'author-subscriptions',
        url: '/settings/subscriptions',
        device: PC,
        regions: {
            tiers: H('Платна підписка на вас'),
            add: B('Додати рівень'),
            mine: H('Мої підписки'),
        },
    },
    {
        id: 'video-cover',
        url: '/olena.kovalenko',
        device: PC,
        prepare: async (p) => {
            await p
                .locator('button[aria-label="Меню профілю"]')
                .first()
                .click();
            await p.getByText('Інструменти сторінки').click();
            await p.waitForTimeout(1200);
        },
        regions: {
            video: (p) => p.getByText('Відеообкладинка').first(),
            cover: (p) => p.getByText('Змінити обкладинку').first(),
        },
    },
    {
        id: 'podcasts',
        url: '/podcasts',
        device: PC,
        regions: {
            create: C('Свій подкаст'),
            cats: B('Кіберспорт'),
            show: T(/Нічна зміна/),
        },
    },
    {
        id: 'account-notify',
        url: '/settings/notifications',
        device: PC,
        regions: {
            browser: H('Сповіщення'),
        },
    },
    {
        id: 'app-download',
        url: '/app',
        device: PC,
        regions: {
            view: (p) =>
                p.getByRole('button', { name: 'Комп’ютер' }).locator('..'),
            shots: (p) =>
                p.getByRole('button', { name: /(Знімок|Скриншот) 1/ }).first(),
        },
    },
    {
        id: 'nav-settings',
        url: '/settings/navigation',
        device: PC,
        prepare: scrollTo(H('Розумний режим'), 140),
        regions: {
            smart: H('Розумний режим'),
            bar: H('Нижня панель (навбар)'),
        },
    },
    {
        id: 'quiet-hours',
        url: '/settings/notifications',
        device: PC,
        prepare: scrollTo(H('Тихі години'), 200),
        regions: {
            quiet: H('Тихі години'),
        },
    },
    {
        id: 'account-data',
        url: '/settings/account',
        device: PC,
        prepare: scrollTo(H('Мої дані'), 160),
        regions: {
            export: B('Підготувати архів'),
            freeze: H('Заморозити акаунт'),
        },
    },
    {
        id: 'teen-mode',
        url: '/settings/account',
        device: PC,
        prepare: scrollTo(H('Підлітковий режим'), 200),
        regions: {
            teen: H('Підлітковий режим'),
        },
    },
    {
        id: 'terms',
        url: '/terms',
        device: PC,
        regions: {
            title: (p) => p.getByRole('heading').first(),
        },
    },
    {
        id: 'transparency',
        url: '/transparency',
        device: PC,
        regions: {
            reports: H('Скарги'),
            decisions: H('Рішення модерації'),
            quarter: B('3 квартал 2026'),
        },
    },
    {
        id: 'account-appeal-strikes',
        url: '/settings/account',
        device: PC,
        prepare: scrollTo(H('Оскарження рішення модерації'), 160),
        regions: {
            appeal: H('Оскарження рішення модерації'),
        },
    },
    {
        id: 'account-appeal',
        url: '/settings/account',
        device: PC,
        prepare: scrollTo(H('Оскарження рішення модерації'), 160),
        regions: {
            what: (p) => p.locator('main').getByRole('combobox').last(),
            send: B('Надіслати'),
        },
    },
    {
        id: 'footer-legal',
        url: '/terms',
        device: PC,
        prepare: async (p) => {
            await p.evaluate(() =>
                window.scrollTo(0, document.body.scrollHeight),
            );
            await p.waitForTimeout(700);
        },
        regions: {
            terms: (p) => p.getByRole('link', { name: 'Оферта' }).last(),
            privacy: (p) =>
                p.getByRole('link', { name: 'Конфіденційність' }).last(),
            refund: (p) =>
                p.getByRole('link', { name: 'Повернення коштів' }).last(),
        },
    },
    {
        id: 'help-home',
        url: '/help',
        device: PC,
        regions: {
            search: (p) => p.locator('main input').first(),
            popular: H('Популярне'),
        },
    },
    {
        id: 'support',
        url: '/support',
        device: PC,
        regions: {
            new: B('Нове звернення'),
            title: H('Підтримка'),
        },
    },
    {
        id: 'shortcuts',
        url: '/dashboard',
        device: PC,
        prepare: async (p) => {
            await p.keyboard.press('Shift+?');
            await p.waitForTimeout(900);
        },
        regions: {
            dialog: (p) => p.getByRole('dialog').first(),
        },
    },
    {
        id: 'languages',
        url: '/settings/social',
        device: PC,
        prepare: scrollTo(
            (p) => p.locator('main').getByText('Мови, якими говорю').first(),
            200,
        ),
        regions: {
            langs: (p) =>
                p.locator('main').getByText('Мови, якими говорю').first(),
        },
    },
    {
        id: 'status',
        url: '/status',
        device: PC,
        regions: {
            now: H('Усе працює'),
            history: H('Останні 30 днів'),
        },
    },
    {
        id: 'nav-modes',
        url: '/settings/navigation',
        device: PC,
        regions: {
            ready: BT('Готові режими'),
            own: BT('Зібрати свій'),
            modes: BT(/^Геймер/),
        },
    },
    {
        id: 'search-palette',
        url: '/dashboard',
        device: PC,
        prepare: async (p) => {
            await p.keyboard.press('Control+k');
            await p.waitForTimeout(1500);
        },
        regions: {
            dialog: (p) => p.getByRole('dialog').first(),
        },
    },
    {
        id: 'gcid',
        url: '/settings/account',
        device: PC,
        regions: {
            copy: B('Копіювати номер GC ID'),
        },
    },
    {
        id: 'settings-search',
        url: '/settings/profile',
        device: PC,
        prepare: async (p) => {
            await p.locator('main input[type=search]').first().fill('пошта');
            await p.waitForTimeout(900);
        },
        regions: {
            find: (p) => p.locator('main input[type=search]').first(),
            menu: L(/^Профіль/),
        },
    },
    {
        id: 'topic',
        url: '/t/%D0%BA%D0%BE%D0%BE%D0%BF',
        device: PC,
        regions: {
            follow: B(/Стежити/),
        },
    },
    {
        id: 'discussions',
        url: '/discussions',
        device: PC,
        regions: {
            new: B('Нова тема'),
            sort: B('Активні'),
            cats: B('Кіно'),
        },
    },
    {
        id: 'articles',
        url: '/articles',
        device: PC,
        regions: {
            write: L('Написати статтю'),
            card: L(/Перший рейд/),
        },
    },
    {
        id: 'photo-tools',
        url: '/photos/u/olena.kovalenko',
        device: PC,
        regions: {
            sort: B(/Розкласти/),
            same: B('Схожі фото'),
            map: L('Карта спогадів'),
        },
    },
    {
        id: 'ready',
        url: '/dashboard',
        device: PC,
        regions: {
            ready: BT(/Готовий грати/),
            friends: H('Свої поруч'),
        },
    },
    {
        id: 'hub',
        url: '/hub',
        device: PC,
        regions: {
            spaces: L(/Scaletta Family · Сім/),
            filters: B('Непрочитані'),
            new: B('Нове повідомлення'),
        },
    },
    {
        id: 'meme',
        url: '/memes/new',
        device: PC,
        regions: {
            pick: (p) => p.locator('main img').first(),
            publish: B(/Опублікувати/),
        },
    },
    {
        id: 'chat-info',
        url: '/messages/7',
        device: PC,
        prepare: async (p) => {
            await B(/Інформація про (бесіду|чат)/)(p).click();
            await p.waitForTimeout(1500);
        },
        regions: {
            auto: (p) =>
                p.getByRole('dialog').getByText('Автомодерація').first(),
            slow: (p) =>
                p.getByRole('dialog').getByText('Повільний режим').first(),
            add: (p) =>
                p.getByRole('dialog').getByText('Додати учасників').first(),
            admin: (p) =>
                p.getByRole('dialog').getByText('Зробити адміном').first(),
        },
    },
    {
        id: 'voice-rooms',
        url: '/c/gamecon',
        device: PC,
        prepare: scrollTo(H('Голосові кімнати'), 160),
        regions: {
            rooms: B('Вітальня'),
            new: B('Нова кімната'),
        },
    },
    {
        id: 'community-channels',
        url: '/c/gamecon/channels/2',
        device: PC,
        regions: {
            list: L(/балачки/),
            new: B('Новий канал'),
            settings: B('Налаштування каналу'),
        },
    },
    {
        id: 'leader',
        url: '/leader',
        device: PC,
        regions: {
            groups: B(/Нічні Соколи/),
            requests: H('Заявки'),
            check: H('Чекає перевірки'),
            away: H('Давно не заходили'),
        },
    },
    {
        id: 'family-shifts',
        url: '/f/scaletta-family?open=shifts',
        device: PC,
        prepare: scrollTo(T(/Доставка вантажів/), 260),
        regions: {
            list: T(/Ранкова зміна|Доставка вантажів/),
        },
    },
    {
        id: 'clan-league',
        url: '/clans/league',
        device: PC,
        regions: {
            table: L(/Нічні Соколи/),
            matches: H('Матчі сезону'),
        },
    },
    {
        id: 'guild-raids',
        url: '/clans/sribna-varta?tab=raids',
        device: PC,
        prepare: scrollTo(T('Цитадель Льодової Корони'), 220),
        regions: {
            raid: T('Цитадель Льодової Корони'),
        },
    },
    {
        id: 'tournament',
        url: '/tournaments/1',
        device: PC,
        regions: {
            join: B(/Взяти участь|Записати|Я буду|Вийти з турніру/),
            players: H(/Учасник/),
        },
    },
    {
        id: 'party-hub',
        url: '/party/hub',
        device: PC,
        regions: {
            tabs: L('Коли вільний'),
            free: H('Коли я вільний'),
        },
    },
    {
        id: 'server-community',
        url: '/servers/quant-rp',
        device: PC,
        prepare: scrollTo(T('Додати нічні автобуси'), 260),
        regions: {
            tabs: BT(/Петиції/),
        },
    },
    {
        id: 'server-manage',
        url: '/servers/quant-rp/manage',
        device: PC,
        regions: {
            tabs: B('Заявки'),
            counters: B(/Відкриті петиції/),
            views: H('Перегляди за 30 днів'),
        },
    },
    {
        id: 'game-page',
        url: '/games/counter-strike-2',
        device: PC,
        regions: {
            status: B('Граю'),
            goals: H('Мої цілі'),
        },
    },
    {
        id: 'deals',
        url: '/games/deals',
        device: PC,
        regions: {
            notify: B('Сповіщати про роздачі'),
            card: H('Затишний острів'),
        },
    },
    {
        id: 'steam-import',
        url: '/games/steam-import',
        device: PC,
        regions: {
            connect: L('Підключити Steam'),
        },
    },
    {
        id: 'movie-night',
        url: '/cinema/nights',
        device: PC,
        regions: {
            form: (p) => p.locator('main input').first(),
            friends: B('Андрій Бондаренко'),
            send: B('Покликати друзів'),
        },
    },
    {
        id: 'cinema-import',
        url: '/cinema/import',
        device: PC,
        regions: {
            sites: B('MyAnimeList'),
            find: B('Знайти тайтли'),
        },
    },
    {
        id: 'music-rooms',
        url: '/music/rooms',
        device: PC,
        regions: {
            friends: B('З друзями'),
            groups: B(/Scaletta Family/),
        },
    },
    {
        id: 'playlist',
        url: '/music/playlists/1',
        device: PC,
        regions: {
            play: B('Слухати'),
            more: B('Ще'),
        },
    },
    {
        id: 'livecast',
        url: '/livecast',
        device: PC,
        regions: {
            tabs: BT('Записи'),
            list: H('Зараз в ефірі'),
            plan: H('Розклад ефірів'),
            kit: L('Медіакит'),
        },
    },
    {
        id: 'gamecast',
        url: '/shows',
        device: PC,
        regions: {
            create: B('Створити кімнату'),
            live: H('Зараз в ефірі'),
            soon: H('Незабаром'),
        },
    },
    {
        id: 'rewards',
        url: '/rewards',
        device: PC,
        regions: {
            take: B('Забрати нагороду дня'),
        },
    },
    {
        id: 'cards',
        url: '/cards',
        device: PC,
        regions: {
            open: B(/Відкрити набір/),
            dust: B(/Розщепити/),
            filter: B(/^Шутер/),
        },
    },
    {
        id: 'capsule',
        url: '/capsules',
        device: PC,
        regions: {
            to: BT('Другу'),
            when: BT('Через рік'),
            close: B('Закрити капсулу'),
        },
    },
    {
        id: 'plus-compare',
        url: '/plus/compare',
        device: PC,
        regions: {
            cards: H('Клан+'),
            buy: C('Підключити'),
        },
    },
    {
        id: 'shop',
        url: '/shop',
        device: PC,
        regions: {
            frames: H('Рамки аватара'),
            buy: B('Купити'),
        },
    },
    {
        id: 'account-type',
        url: '/settings/account-type',
        device: PC,
        regions: {
            types: B('Стрімер'),
            verify: H('Верифікація'),
        },
    },
    {
        id: 'media-kit',
        url: '/media-kit',
        device: PC,
        regions: {
            link: B(/за посиланням/),
            pdf: B('PDF'),
            numbers: H('Аудиторія'),
        },
    },
    {
        id: 'partner',
        url: '/settings/partner',
        device: PC,
        regions: {
            programs: B(/^Амбасадор/),
        },
    },
    {
        id: 'dev-bots',
        url: '/developers/bots',
        device: PC,
        regions: {
            demo: H('Спробувати зараз'),
            nav: L('Швидкий старт'),
        },
    },
    {
        id: 'gcid-protect',
        url: '/gcid-protect',
        device: PC,
        regions: {
            get: L('Отримати сертифікат'),
            chain: H('Ланцюг довіри'),
        },
    },
    {
        id: 'parental',
        url: '/settings/parental',
        device: PC,
        regions: {
            invite: B('Запросити'),
        },
    },
    {
        id: 'recovery',
        url: '/account-recovery',
        device: PC,
        guest: true,
        regions: {
            ways: (p) => p.getByText('Попросити друзів').first(),
        },
    },
    {
        id: 'my-reports',
        url: '/settings/reports',
        device: PC,
        regions: {
            title: H('Мої скарги'),
        },
    },
    {
        id: 'alerts',
        url: '/alerts',
        device: PC,
        prepare: scrollTo(T('Тривога зараз'), 160),
        regions: {
            layers: B(/^Тривоги/),
            now: T('Тривога зараз'),
        },
    },
    {
        id: 'changelog',
        url: '/changelog',
        device: PC,
        regions: {
            filter: C('Усе'),
            title: (p) => p.locator('main h2').first(),
        },
    },
    {
        id: 'ideas',
        url: '/ideas',
        device: PC,
        regions: {
            new: B('Запропонувати'),
            vote: B(/Голосувати|^\\d+$/),
            state: T(/У планах|Робимо|Зроблено/),
        },
    },
    {
        id: 'pc-page',
        url: '/pc',
        device: PC,
        regions: {
            keys: H('Гарячі клавіші'),
            dnd: H('«Не турбувати» в грі'),
        },
    },
    {
        id: 'settings-centers',
        url: '/settings/profile',
        device: PC,
        regions: {
            account: T('Центр керування акаунтом'),
            protect: T('Центр безпеки'),
            community: T('Ком’юніті-центр'),
        },
    },
    {
        id: 'privacy-check',
        url: '/settings/privacy-check',
        device: PC,
        regions: { first: (p) => p.locator('main section').first() },
    },
    // Перший вхід бачить лише новий акаунт: HELP_NEW_EMAIL — той, хто ще не обрав режим.
    {
        id: 'start-own',
        url: '/start/mode',
        device: PC,
        newcomer: true,
        prepare: async (p) => {
            await BT('Зібрати свій')(p).click();
            await p.waitForTimeout(900);
        },
        regions: {
            own: BT('Зібрати свій'),
            people: T('Люди й розмови'),
        },
    },
    {
        id: 'start-path',
        url: '/start/mode',
        device: PC,
        newcomer: true,
        prepare: async (p) => {
            await BT('Усе включено')(p).click();
            await p.waitForTimeout(900);
            await scrollTo(T('Відкривати поступово'), 260)(p);
        },
        regions: { path: (p) => p.locator('[aria-label="Сім днів"]').first() },
    },
];

/** Входимо один раз і ділимо сесію між кадрами (вхід має ліміт спроб). */
async function login(browser, email = EMAIL) {
    const ctx = await browser.newContext({ ...PC, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.fill('input[name=email]', email);
    await p.fill('input[name=password]', PASSWORD);
    await p.press('input[name=password]', 'Enter');
    // Без входу всі кадри були б сторінкою входу — краще зупинитися одразу.
    await p.waitForURL((url) => !url.pathname.startsWith('/login'), {
        timeout: 30000,
    });
    await p.waitForTimeout(2500);
    await p.evaluate(() => {
        [...document.querySelectorAll('button')]
            .find((b) => b.textContent.includes('Лише обов'))
            ?.click();
    });
    // Знайомство з лобі й пропозиція номера закривають сторінку — у кадрах вони зайві.
    for (const name of ['Пропустити', 'Пізніше']) {
        await p
            .getByRole('button', { name })
            .click({ timeout: 5000 })
            .catch(() => undefined);
        await p.waitForTimeout(1500);
    }
    const state = await ctx.storageState();
    await ctx.close();

    return state;
}

void (async () => {
    const only = process.argv.slice(2);
    fs.mkdirSync(OUT, { recursive: true });
    const manifest = fs.existsSync(MANIFEST)
        ? // Файл міг пройти форматер (одинарні лапки) — читаємо як вираз JS, а не JSON.
          // oxlint-disable-next-line typescript/no-implied-eval -- маніфест наш, не з мережі
          new Function(
              'return ' +
                  fs
                      .readFileSync(MANIFEST, 'utf8')
                      .replace(/^[^=]*= /s, '')
                      .replace(/;\s*export default[\s\S]*$/, ''),
          )()
        : {};
    const browser = await chromium.launch();
    let state = await login(browser);
    const newcomer = process.env.HELP_NEW_EMAIL
        ? await login(browser, process.env.HELP_NEW_EMAIL)
        : null;

    for (const shot of SHOTS) {
        if (only.length && !only.includes(shot.id)) continue;
        if (shot.newcomer && !newcomer) continue;
        try {
            await capture(
                browser,
                shot.newcomer ? newcomer : state,
                shot,
                manifest,
            );
            save(manifest);
        } catch (e) {
            console.error(`${shot.id}: ${e.message.split('\n')[0]}`);
        }
    }

    await browser.close();
})();

async function capture(browser, state, shot, manifest) {
    {
        const ctx = await browser.newContext({
            ...shot.device,
            serviceWorkers: 'block',
            colorScheme: 'dark',
            locale: 'uk-UA',
            reducedMotion: 'reduce',
            ...(shot.guest ? {} : { storageState: state }),
        });
        const p = await ctx.newPage();
        // Короткі очікування: зламаний селектор не повинен гальмувати всю зйомку.
        p.setDefaultTimeout(Number(process.env.HELP_TIMEOUT) || 15000);
        await p
            .goto(BASE + shot.url, { waitUntil: 'networkidle' })
            .catch(() => undefined);
        await p.waitForTimeout(2500);
        // Немає сторінки в демо-даних — лишаємо попередній кадр, а не знімок «404».
        if (await p.getByText('Сторінку не знайдено').count()) {
            await ctx.close();
            throw new Error('сторінки немає в демо-даних');
        }
        // Сесія закінчилася: інакше кадром стала б сторінка входу.
        if (!shot.guest && new URL(p.url()).pathname === '/login') {
            await ctx.close();
            throw new Error('LOGIN');
        }
        // Довідка живе весь рік — без святкових прикрас.
        await p.addStyleTag({
            content:
                '[class*="season-"],.santa-hat{display:none !important}' +
                // Плеєр лишився з музичних кадрів — в інших він закриває сторінку.
                (shot.id.startsWith('music')
                    ? ''
                    : '.gc-player-dock{display:none !important}'),
        });
        await tidy(p);
        if (shot.prepare) await shot.prepare(p);

        // Фрагмент сторінки: плаваюча шапка сайту не повинна перекривати кадр.
        if (shot.clip) {
            await p.addStyleTag({
                content: '.gc-lobby-top,.gc-rail{visibility:hidden !important}',
            });
        }
        const view = p.viewportSize();
        let clip = { x: 0, y: 0, width: view.width, height: view.height };
        if (shot.clip) {
            const box = await shot.clip(p).boundingBox();
            if (box) {
                const pad = 12;
                clip = {
                    x: Math.max(0, box.x - pad),
                    y: Math.max(0, box.y - pad),
                    width: Math.min(view.width, box.width + pad * 2),
                    height: Math.min(
                        view.height - Math.max(0, box.y - pad),
                        box.height + pad * 2,
                    ),
                };
            }
        }

        const regions = {};
        for (const [name, find] of Object.entries(shot.regions)) {
            const box = await find(p)
                .boundingBox({ timeout: 1500 })
                .catch(() => null);
            if (!box) {
                console.warn(`  ${shot.id}: зону «${name}» не знайдено`);
                continue;
            }
            const x1 = Math.max(box.x, clip.x);
            const y1 = Math.max(box.y, clip.y);
            const x2 = Math.min(box.x + box.width, clip.x + clip.width);
            const y2 = Math.min(box.y + box.height, clip.y + clip.height);
            if (x2 - x1 < 4 || y2 - y1 < 4) {
                console.warn(`  ${shot.id}: зона «${name}» поза кадром`);
                continue;
            }
            const pct = (v) => Math.round(v * 1000) / 10;
            regions[name] = {
                x: pct((x1 - clip.x) / clip.width),
                y: pct((y1 - clip.y) / clip.height),
                w: pct((x2 - x1) / clip.width),
                h: pct((y2 - y1) / clip.height),
            };
        }

        // Кадр із меншою кількістю міток гірший за попередній: лишаємо старий.
        const had = Object.keys(manifest[shot.id]?.regions ?? {});
        const lost = had.filter((name) => shot.regions[name] && !regions[name]);
        if (lost.length) {
            await ctx.close();
            throw new Error(
                `лишився старий кадр, зникли мітки: ${lost.join(', ')}`,
            );
        }

        const png = path.join(OUT, `${shot.id}.png`);
        await p.screenshot({ path: png, clip });
        const webp = path.join(OUT, `${shot.id}.webp`);
        const width = Math.round(
            clip.width * (shot.device.deviceScaleFactor || 1),
        );
        execFileSync('convert', [
            png,
            '-quality',
            '80',
            '-define',
            'webp:method=6',
            webp,
        ]);
        fs.unlinkSync(png);
        manifest[shot.id] = {
            src: `/images/help/${shot.id}.webp`,
            w: width,
            h: Math.round(clip.height * (shot.device.deviceScaleFactor || 1)),
            phone: shot.device === PHONE,
            regions,
        };
        console.log(
            `${shot.id}: ${Object.keys(regions).length}/${Object.keys(shot.regions).length} зон`,
        );
        await ctx.close();
    }
}

/** Маніфест кадрів для resources/js/components/help/help-shot.tsx. */
function save(manifest) {
    const sorted = Object.fromEntries(
        Object.keys(manifest)
            .sort()
            .map((k) => [k, manifest[k]]),
    );
    fs.writeFileSync(
        MANIFEST,
        '// Згенеровано scripts/help-shots.cjs — не редагувати вручну.\n' +
            "import type { HelpShotMeta } from '@/components/help/help-shot';\n\n" +
            'const HELP_SHOTS: Record<string, HelpShotMeta> = ' +
            JSON.stringify(sorted, null, 4) +
            ';\n\nexport default HELP_SHOTS;\n',
    );
}
