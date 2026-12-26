/*
 * GameCon: сповіщення сайту (Web Push) і офлайн-режим.
 * Файли збірки (/build/assets/) мають хеш у назві, тож незмінні: одразу з кешу, без мережі.
 * Відкриті сторінки — спершу мережа, без мережі — остання збережена версія (до MAX_PAGES);
 * картинки до них — теж (до MAX_IMAGES). Чого не відкривали — «Немає мережі».
 * Кеш сторінок і картинок очищається при виході з акаунта.
 */
const STATIC = 'gc-static-v5';
const PAGES = 'gc-pages-v3';
const IMAGES = 'gc-images-v1';
const MAX_FILES = 500;
const MAX_PAGES = 60;
const MAX_IMAGES = 300;
const OFFLINE = '/offline.html';
/** Чого не зберігаємо: гроші, безпека, адмінка, вхід і сторінки, що мають сенс лише наживо. */
const LIVE_ONLY =
    /^\/(admin|settings|login|logout|register|two-factor|reset-password|forgot-password|auth|oauth|billing|plus|plans|checkout|developers|protect|api|call|calls|party|livecast|support|verification)(\/|$)/;
/** Картинки людей і сайту. Кліпи й історії не зберігаємо: приховане має зникати. */
const IMAGE_PATHS = /^\/(storage\/(?!moments\/|stories\/)|images\/)/;

/** Найстаріші записи — геть, щойно кеш переріс межу. */
async function trim(name, max) {
    const cache = await caches.open(name);
    const keys = await cache.keys();
    await Promise.all(
        keys
            .slice(0, Math.max(0, keys.length - max))
            .map((k) => cache.delete(k)),
    );
}

async function remember(name, key, response, max) {
    const cache = await caches.open(name);
    // Свіжий запис — у кінець черги: інакше щодня відкрита сторінка вважалася б найстарішою.
    await cache.delete(key);
    await cache.put(key, response);
    await trim(name, max);
}

const PAGE_SCRIPT = /(<script[^>]*\bdata-page=[^>]*>)([\s\S]*?)(<\/script>)/;

/**
 * Сторінку зберегли в одному вигляді, а просять в іншому: після переходу по сайту є лише дані (Inertia),
 * після відкриття за адресою — лише HTML. Одне робимо з іншого.
 */
async function savedPage(url, inertia) {
    const cache = await caches.open(PAGES);
    const direct = await cache.match(
        url.pathname + (inertia ? '?__inertia' : ''),
    );
    if (direct) return direct;
    const other = await cache.match(
        url.pathname + (inertia ? '' : '?__inertia'),
    );
    if (!other) return undefined;
    if (inertia) {
        const match = PAGE_SCRIPT.exec(await other.text());

        return match
            ? new Response(match[2], {
                  headers: {
                      'Content-Type': 'application/json',
                      'X-Inertia': 'true',
                      Vary: 'X-Inertia',
                  },
              })
            : undefined;
    }
    const json = (await other.text()).replace(/</g, '\\u003c');
    for (const key of await cache.keys()) {
        if (key.url.endsWith('?__inertia')) continue;
        const html = await (await cache.match(key)).text();
        if (!PAGE_SCRIPT.test(html)) continue;

        return new Response(
            html.replace(
                PAGE_SCRIPT,
                (_, open, __, close) => open + json + close,
            ),
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        );
    }

    return undefined;
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(STATIC)
            .then((cache) => cache.addAll([OFFLINE, '/favicon.svg']))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener('activate', (event) =>
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter(
                            (key) =>
                                key.startsWith('gc-') &&
                                ![STATIC, PAGES, IMAGES].includes(key),
                        )
                        .map((key) => caches.delete(key)),
                ),
            )
            .then(() => self.clients.claim()),
    ),
);

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    // Збірка може йти з CDN-вузла (ASSET_URL) — її кешуємо так само; інше чуже не чіпаємо.
    const build = url.pathname.startsWith('/build/');
    if (url.origin !== self.location.origin && !build) return;

    // Сам SW ніколи не з кешу — інакше клієнт лишається на старій логіці.
    if (url.pathname === '/sw.js') return;

    // Вихід або вхід — чужі сторінки в кеші не лишаємо.
    if (/^\/(login|logout)/.test(url.pathname)) {
        event.waitUntil(
            Promise.all([caches.delete(PAGES), caches.delete(IMAGES)]),
        );

        return;
    }

    if (build) {
        event.respondWith(
            caches.match(request, { cacheName: STATIC }).then(async (hit) => {
                if (hit) return hit;
                const response = await fetch(request);
                if (response.ok && url.pathname.startsWith('/build/assets/')) {
                    const copy = response.clone();
                    event.waitUntil(remember(STATIC, request, copy, MAX_FILES));
                }

                return response;
            }),
        );

        return;
    }

    if (request.destination === 'image' && IMAGE_PATHS.test(url.pathname)) {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response.ok && response.status === 200) {
                        const copy = response.clone();
                        event.waitUntil(
                            remember(IMAGES, request, copy, MAX_IMAGES),
                        );
                    }

                    return response;
                })
                .catch(
                    async () =>
                        (await caches.match(request, { cacheName: IMAGES })) ||
                        Response.error(),
                ),
        );

        return;
    }

    const navigate = request.mode === 'navigate';
    const inertia = request.headers.get('X-Inertia') === 'true';
    if (!navigate && !inertia) return;
    // Часткові перезавантаження (лише частина пропсів) не зберігаємо — з них сторінку не зібрати.
    const partial = request.headers.has('X-Inertia-Partial-Data');
    const keep =
        !partial &&
        !url.search &&
        !LIVE_ONLY.test(url.pathname) &&
        (navigate || inertia);
    // Окремі ключі для HTML і для Inertia-відповіді тієї ж адреси.
    const key = new Request(url.pathname + (inertia ? '?__inertia' : ''));

    event.respondWith(
        fetch(request)
            .then((response) => {
                if (response.status === 401 || response.status === 419) {
                    caches.delete(PAGES);
                } else if (
                    keep &&
                    response.ok &&
                    !response.redirected &&
                    !/no-store/.test(
                        response.headers.get('Cache-Control') || '',
                    ) &&
                    /text\/html|application\/json/.test(
                        response.headers.get('Content-Type') || '',
                    )
                ) {
                    const copy = response.clone();
                    event.waitUntil(remember(PAGES, key, copy, MAX_PAGES));
                }

                return response;
            })
            .catch(async () => {
                const cached = keep ? await savedPage(url, inertia) : undefined;
                if (cached) return cached;
                if (navigate) {
                    return (
                        (await caches.match(OFFLINE, { cacheName: STATIC })) ||
                        Response.error()
                    );
                }

                return Response.error();
            }),
    );
});

self.addEventListener('push', (event) => {
    let data = {};
    try {
        data = event.data ? event.data.json() : {};
    } catch {
        data = { body: event.data ? event.data.text() : '' };
    }
    const title = data.title || 'GameCon';
    // Сайт уже перед очима: про нове повідомлення каже сама сторінка. Safari вимагає показувати кожен push.
    const safari = /^((?!chrome|android|firefox).)*safari/i.test(
        self.navigator.userAgent,
    );
    const seen =
        data.type === 'message' && !safari
            ? self.clients
                  .matchAll({ type: 'window', includeUncontrolled: true })
                  .then((tabs) =>
                      tabs.some((tab) => tab.visibilityState === 'visible'),
                  )
            : Promise.resolve(false);
    event.waitUntil(
        seen.then((visible) =>
            visible
                ? undefined
                : self.registration.showNotification(title, {
                      body: data.body || '',
                      icon: '/favicon-192.png',
                      badge: '/favicon-192.png',
                      tag: data.tag || undefined,
                      // «Без звуку»: показуємо, але не дзвонимо.
                      renotify: Boolean(data.tag) && !data.quiet,
                      silent: Boolean(data.quiet),
                      data: { url: data.url || '/notifications' },
                  }),
        ),
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = new URL(
        event.notification.data?.url || '/',
        self.location.origin,
    ).href;
    event.waitUntil(
        self.clients
            .matchAll({ type: 'window', includeUncontrolled: true })
            .then((windows) => {
                for (const client of windows) {
                    if (
                        new URL(client.url).origin === self.location.origin &&
                        'focus' in client
                    ) {
                        client.navigate(target);

                        return client.focus();
                    }
                }

                return self.clients.openWindow(target);
            }),
    );
});
