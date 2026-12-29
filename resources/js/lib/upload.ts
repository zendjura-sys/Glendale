import { api, ApiError, xsrfToken } from '@/lib/api';
import { tr } from '@/lib/i18n';

/** Менші файли йдуть звичайним запитом: частинами вони були б лише повільніші. */
const FROM = 4 * 1024 * 1024;
const PAUSES = [1, 2, 4, 8, 15, 20, 30, 30, 30, 30];

type Progress = (percent: number) => void;
type Fields = Record<string, unknown>;

const slot = (file: File | Blob) =>
    file instanceof File
        ? `gc-upload:${file.name}:${file.size}:${file.lastModified}`
        : null;

const recall = (key: string | null) => {
    try {
        return key ? localStorage.getItem(key) : null;
    } catch {
        return null;
    }
};
const remember = (key: string | null, id: string | null) => {
    try {
        if (!key) return;
        if (id) localStorage.setItem(key, id);
        else localStorage.removeItem(key);
    } catch {
        // Приватне вікно: просто не продовжимо після перезавантаження сторінки.
    }
};

/** Пауза перед повтором; повернулась мережа — повторюємо одразу. */
const wait = (seconds: number) =>
    new Promise<void>((resolve) => {
        const done = () => {
            clearTimeout(timer);
            window.removeEventListener('online', done);
            resolve();
        };
        const timer = setTimeout(done, seconds * 1000);
        window.addEventListener('online', done);
    });

function sendPart(
    id: string,
    offset: number,
    part: Blob,
    onSent: (bytes: number) => void,
): Promise<number> {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `/uploads/${id}`);
        xhr.timeout = 120_000;
        xhr.setRequestHeader('Accept', 'application/json');
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
        xhr.setRequestHeader('X-XSRF-TOKEN', xsrfToken());
        xhr.setRequestHeader('Upload-Offset', String(offset));
        xhr.upload.onprogress = (event) => onSent(event.loaded);
        xhr.onload = () => {
            let body: { received?: number; message?: string } = {};
            try {
                body = JSON.parse(xhr.responseText);
            } catch {
                // Відповідь проксі, не сайту: нижче — як збій.
            }
            // 409 — сервер має інше місце (частина дійшла, а відповідь загубилась): продовжуємо звідти.
            if (
                (xhr.status === 200 || xhr.status === 409) &&
                typeof body.received === 'number'
            ) {
                resolve(body.received);
            } else {
                reject(
                    new ApiError(
                        body.message ?? tr('Помилка завантаження.'),
                        xhr.status,
                    ),
                );
            }
        };
        xhr.onerror = xhr.ontimeout = () =>
            reject(new ApiError(tr('Немає з’єднання.'), 0));
        xhr.send(part);
    });
}

const temporary = (error: unknown) =>
    !(error instanceof ApiError) ||
    error.status === 0 ||
    error.status === 408 ||
    error.status === 429 ||
    error.status >= 500;

/** Файл частинами. Обрив чи перезавантаження сторінки — продовжить з того місця, де зупинився. */
export async function uploadInParts(
    file: File | Blob,
    name: string,
    onProgress?: Progress,
): Promise<string> {
    const key = slot(file);
    let id = recall(key);
    let sent = 0;
    let chunk = FROM;
    let failures = 0;

    for (;;) {
        try {
            if (id && sent === 0) {
                const known: { received: number; chunk: number } | null =
                    await api<{ received: number; chunk: number }>(
                        'GET',
                        `/uploads/${id}`,
                    ).catch((error: unknown) => {
                        if (temporary(error)) throw error;

                        return null;
                    });
                if (known) {
                    sent = known.received;
                    chunk = known.chunk;
                } else {
                    id = null;
                }
            }
            if (!id) {
                const fresh = await api<{ id: string; chunk: number }>(
                    'POST',
                    '/uploads',
                    { name, size: file.size },
                );
                id = fresh.id;
                chunk = fresh.chunk;
                sent = 0;
                remember(key, id);
            }
            while (sent < file.size) {
                const from = sent;
                const now = await sendPart(
                    id,
                    from,
                    file.slice(from, from + chunk),
                    (bytes) =>
                        onProgress?.(
                            Math.min(
                                99,
                                Math.round(((from + bytes) / file.size) * 100),
                            ),
                        ),
                );
                // Сервер нічого не дописав (немає місця) — це збій, а не поступ.
                if (now === from) {
                    throw new ApiError(tr('Помилка завантаження.'), 500);
                }
                sent = now;
                failures = 0;
            }
            remember(key, null);
            onProgress?.(100);

            return id;
        } catch (error) {
            if (error instanceof ApiError && error.status === 404 && id) {
                // Сервер уже прибрав незавершений файл — починаємо знову.
                id = null;
                remember(key, null);
                if (failures++ < 2) continue;
            }
            if (!temporary(error) || failures >= PAUSES.length) throw error;
            await wait(PAUSES[failures++]);
            // Частина могла дійти: перше після паузи — спитати сервер.
            sent = 0;
        }
    }
}

/**
 * Дані форми, де великі файли вже на сервері: замість файлу — `_upload[поле]`. Надсилайте результат як завжди.
 * onProgress — загальний поступ великих файлів; малі їдуть разом із формою.
 */
export async function withUploads<T extends Fields>(
    data: T,
    onProgress?: Progress,
): Promise<Fields> {
    const big: { field: string; place: number | null; file: File | Blob }[] =
        [];
    const rest: Fields = {};
    for (const [field, value] of Object.entries(data)) {
        if (value instanceof Blob && value.size > FROM) {
            big.push({ field, place: null, file: value });
        } else if (
            Array.isArray(value) &&
            value.some((v) => v instanceof Blob && v.size > FROM)
        ) {
            const small: Record<number, unknown> = {};
            value.forEach((v, place) => {
                if (v instanceof Blob && v.size > FROM) {
                    big.push({ field, place, file: v });
                } else {
                    small[place] = v;
                }
            });
            rest[field] = small;
        } else {
            rest[field] = value;
        }
    }
    if (big.length === 0) return data;

    const total = big.reduce((sum, { file }) => sum + file.size, 0);
    const upload: Record<string, string | Record<number, string>> = {};
    let before = 0;
    for (const { field, place, file } of big) {
        const id = await uploadInParts(
            file,
            file instanceof File ? file.name : field,
            (percent) =>
                onProgress?.(
                    Math.round(
                        ((before + (file.size * percent) / 100) / total) * 100,
                    ),
                ),
        );
        before += file.size;
        if (place === null) upload[field] = id;
        else {
            upload[field] = {
                ...(upload[field] as Record<number, string> | undefined),
                [place]: id,
            };
        }
    }

    return { ...rest, _upload: upload };
}

/** Те саме для FormData (чат): велике — частинами, решта — як було. */
export async function formWithUploads(form: FormData): Promise<FormData> {
    const next = new FormData();
    const counts: Record<string, number> = {};
    for (const [field, value] of form.entries()) {
        const list = field.endsWith('[]');
        const name = list ? field.slice(0, -2) : field;
        const place = list ? (counts[name] = (counts[name] ?? -1) + 1) : null;
        if (value instanceof File && value.size > FROM) {
            const id = await uploadInParts(value, value.name);
            next.append(
                place === null
                    ? `_upload[${name}]`
                    : `_upload[${name}][${place}]`,
                id,
            );
        } else if (value instanceof File) {
            next.append(
                place === null ? name : `${name}[${place}]`,
                value,
                value.name,
            );
        } else {
            next.append(field, value);
        }
    }

    return next;
}
