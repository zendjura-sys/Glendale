/**
 * Великі файли студії (відео стінгера тощо) — в IndexedDB, щоб не роздувати збережений конфіг.
 * Ключ — назва слота («stinger»), значення — Blob.
 */
const DB = 'gamecon-studio';
const STORE = 'media';

function open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    const db = await open();
    try {
        return await new Promise<T>((resolve, reject) => {
            const req = action(db.transaction(STORE, mode).objectStore(STORE));
            req.onsuccess = () => resolve(req.result as T);
            req.onerror = () => reject(req.error);
        });
    } finally {
        db.close();
    }
}

export const mediaStore = {
    get: (key: string): Promise<Blob | null> => run<Blob | undefined>('readonly', (s) => s.get(key)).then((b) => b ?? null, () => null),
    put: (key: string, blob: Blob): Promise<void> => run<void>('readwrite', (s) => s.put(blob, key)),
    remove: (key: string): Promise<void> => run<void>('readwrite', (s) => s.delete(key)),
};
