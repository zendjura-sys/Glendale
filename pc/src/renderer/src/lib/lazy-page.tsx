import { type ComponentType, lazy, Suspense } from 'react';

/**
 * Компонент, код якого читається з диска лише тоді, коли його справді відкрили. Звичайна функція з тією самою
 * назвою, тож адреси й тести бачать сторінку як завжди. Поки файл читається (кілька мілісекунд), місце порожнє:
 * скелетон покаже вже сама сторінка.
 */
export function lazyPage<M, K extends keyof M & string>(load: () => Promise<M>, name: K): M[K] {
    const Inner = lazy(async () => ({ default: (await load())[name] as ComponentType<Record<string, unknown>> }));
    const Page = (props: Record<string, unknown>) => (
        <Suspense fallback={null}>
            <Inner {...props} />
        </Suspense>
    );
    Object.defineProperty(Page, 'name', { value: name });
    return Page as M[K];
}
