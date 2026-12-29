import { tr } from '@/lib/i18n';
export function xsrfToken(): string {
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);

    return match ? decodeURIComponent(match[1]) : '';
}

export class ApiError extends Error {
    constructor(
        message: string,
        public readonly status: number,
        public readonly errors: Record<string, string[]> = {},
    ) {
        super(message);
    }
}

/** GET-запити, на які ще чекаємо: кілька блоків сторінки просять те саме одночасно — на сервер іде один. */
const waiting = new Map<string, Promise<unknown>>();

/**
 * JSON-запит до бекенду з CSRF-токеном Laravel (для лайків, коментарів, пошуку).
 */
export function api<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    body?: Record<string, unknown> | FormData,
): Promise<T> {
    if (method !== 'GET') {
        // Після зміни даних наступний GET має прочитати вже нове.
        waiting.clear();

        const sent = send<T>(method, url, body);
        // «Повернути типові» в налаштуваннях дивиться, чи щось змінилося.
        if (url.startsWith('/settings/'))
            void sent.then(
                () => window.dispatchEvent(new Event('gc:saved')),
                () => undefined,
            );

        return sent;
    }
    const same = waiting.get(url);
    if (same) return same as Promise<T>;
    const request = send<T>(method, url).finally(() => {
        if (waiting.get(url) === request) waiting.delete(url);
    });
    waiting.set(url, request);

    return request;
}

async function send<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    body?: Record<string, unknown> | FormData,
): Promise<T> {
    const isForm = body instanceof FormData;
    const init: RequestInit = {
        method,
        credentials: 'same-origin',
        headers: {
            Accept: 'application/json',
            ...(isForm ? {} : { 'Content-Type': 'application/json' }),
            'X-Requested-With': 'XMLHttpRequest',
            'X-XSRF-TOKEN': xsrfToken(),
        },
    };

    if (method !== 'GET' && body !== undefined) {
        init.body = isForm ? body : JSON.stringify(body);
    }

    const response = await fetch(url, init).catch(() => {
        // Браузер каже «Failed to fetch»; status 0 — запит не дійшов, черги можуть повторити.
        throw new ApiError(
            tr(
                'Немає зв’язку з GameCon. Перевірте інтернет і спробуйте ще раз.',
            ),
            0,
        );
    });

    if (!response.ok) {
        const payload = await response.json().catch(() => ({}));

        throw new ApiError(
            payload.message
                ? tr(payload.message)
                : tr('Щось пішло не так. Спробуйте ще раз.'),
            response.status,
            payload.errors ?? {},
        );
    }

    if (response.status === 204) return undefined as T;

    return response.json().catch(() => {
        // Замість даних прийшла сторінка (вхід, проксі провайдера) чи обірвана відповідь.
        throw new ApiError(tr('Щось пішло не так. Спробуйте ще раз.'), 0);
    });
}
