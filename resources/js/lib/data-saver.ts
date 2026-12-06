import { usePage } from '@inertiajs/react';
import { useEffect, useSyncExternalStore } from 'react';

type Connection = EventTarget & {
    saveData?: boolean;
    type?: string;
    effectiveType?: string;
};

function connection(): Connection | undefined {
    if (typeof navigator === 'undefined') return undefined;

    return (navigator as Navigator & { connection?: Connection }).connection;
}

/** Браузер просить економити дані (Android «Заощадження трафіку», Chrome Lite). */
function browserSaveData(): boolean {
    return Boolean(connection()?.saveData);
}

/** Мобільна мережа чи повільне з’єднання (2G/3G) — тоді економія вмикається сама. */
export function onMobileNetwork(): boolean {
    const c = connection();
    if (!c) return false;

    return (
        c.type === 'cellular' ||
        ['slow-2g', '2g', '3g'].includes(c.effectiveType ?? '')
    );
}

function subscribeConnection(onChange: () => void): () => void {
    const c = connection();
    c?.addEventListener?.('change', onChange);

    return () => c?.removeEventListener?.('change', onChange);
}

/** Бітрейт голосових: у режимі економії — удвічі менший (мова лишається розбірливою). */
export function voiceBitrate(): number {
    if (typeof document === 'undefined') return 32000;

    return document.documentElement.dataset.dataSaver === '1' ? 16000 : 32000;
}

/** Синхрон для prefetch поза React: `document.documentElement.dataset.dataSaver`. */
export function syncDataSaverFlag(on: boolean): void {
    if (typeof document === 'undefined') return;
    if (on) {
        document.documentElement.dataset.dataSaver = '1';
    } else {
        delete document.documentElement.dataset.dataSaver;
    }
}

/**
 * Режим економії трафіку: увімкнено в Налаштування → Оформлення, браузер просить економити дані
 * або (якщо не вимкнено «Сама в мобільній мережі») людина в мобільній мережі.
 * Тоді фото в стрічці вантажаться по дотику, відео не грає саме, голосові — у нижчій якості.
 */
export function useDataSaver(): boolean {
    const user = usePage().props.auth?.user;
    const pref = user?.data_saver === true;
    const auto = user?.data_saver_auto !== false;
    const browser = useSyncExternalStore(
        subscribeConnection,
        browserSaveData,
        () => false,
    );
    const mobile = useSyncExternalStore(
        subscribeConnection,
        onMobileNetwork,
        () => false,
    );
    const on = pref || browser || (auto && mobile);

    useEffect(() => {
        syncDataSaverFlag(on);
    }, [on]);

    return on;
}
