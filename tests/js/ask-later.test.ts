import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test';
import { api, ApiError } from '../../resources/js/lib/api';
import { askLater } from '../../resources/js/lib/ask-later';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

test('пізня відповідь на старе слово не підміняє нову', async () => {
    const shown: string[] = [];
    let slow: (v: string) => void = () => undefined;
    const stop = askLater(
        200,
        () => new Promise<string>((r) => (slow = r)),
        (v) => shown.push(v),
    );
    await vi.advanceTimersByTimeAsync(200);
    stop();
    askLater(
        200,
        () => Promise.resolve('нове'),
        (v) => shown.push(v),
    );
    await vi.advanceTimersByTimeAsync(200);
    slow('старе');
    await vi.advanceTimersByTimeAsync(0);
    expect(shown).toEqual(['нове']);
});

test('скасований пошук не йде на сервер, а збій не лишає вічного «Шукаємо…»', async () => {
    const ask = vi.fn(() => Promise.reject(new Error('ні')));
    const failed = vi.fn();
    askLater(200, ask, vi.fn(), failed)();
    await vi.advanceTimersByTimeAsync(300);
    expect(ask).not.toHaveBeenCalled();
    askLater(200, ask, vi.fn(), failed);
    await vi.advanceTimersByTimeAsync(300);
    expect(failed).toHaveBeenCalledOnce();
});

test('без мережі — людські слова й status 0, а не «Failed to fetch»', async () => {
    vi.stubGlobal('document', { cookie: '' });
    vi.stubGlobal('fetch', () =>
        Promise.reject(new TypeError('Failed to fetch')),
    );
    const e = await api('GET', '/x').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(0);
    expect((e as ApiError).message).toContain('Немає зв’язку');
});
