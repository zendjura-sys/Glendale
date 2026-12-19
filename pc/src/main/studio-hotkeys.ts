/**
 * Глобальні гарячі клавіші студії LiveCast — працюють і з гри, поки студія відкрита.
 * Чисті дані без Electron: main реєструє їх через globalShortcut, рендерер виконує дію.
 */
export type StudioHotkeyAction = `scene:${number}` | `source:${number}` | 'transition' | 'mic' | 'desktop' | 'record' | 'replay';

export type StudioHotkey = { accelerator: string; action: StudioHotkeyAction; label: string };

export const STUDIO_HOTKEYS: StudioHotkey[] = [
    ...Array.from({ length: 9 }, (_, i): StudioHotkey => ({ accelerator: `CommandOrControl+Alt+${i + 1}`, action: `scene:${i + 1}`, label: `Сцена ${i + 1}` })),
    ...Array.from({ length: 9 }, (_, i): StudioHotkey => ({
        accelerator: `CommandOrControl+Alt+Shift+${i + 1}`,
        action: `source:${i + 1}`,
        label: `Показати/сховати джерело ${i + 1}`,
    })),
    { accelerator: 'CommandOrControl+Alt+T', action: 'transition', label: 'Перехід (режим студії)' },
    { accelerator: 'CommandOrControl+Alt+M', action: 'mic', label: 'Мікрофон увімк./вимк.' },
    { accelerator: 'CommandOrControl+Alt+D', action: 'desktop', label: 'Звук системи увімк./вимк.' },
    { accelerator: 'CommandOrControl+Alt+R', action: 'record', label: 'Почати/зупинити запис' },
    { accelerator: 'CommandOrControl+Alt+B', action: 'replay', label: 'Зберегти повтор (буфер)' },
];

/** Розбір дії: номер сцени чи джерела (з одиниці) або назва перемикача. */
export function parseStudioAction(action: string): { kind: 'scene' | 'source'; index: number } | { kind: 'transition' | 'mic' | 'desktop' | 'record' | 'replay' } | null {
    const m = /^(scene|source):([1-9])$/.exec(action);
    if (m) return { kind: m[1] as 'scene' | 'source', index: Number(m[2]) - 1 };
    if (action === 'transition' || action === 'mic' || action === 'desktop' || action === 'record' || action === 'replay') return { kind: action };
    return null;
}

/** Підпис для підказки: «Ctrl+Alt+1» замість «CommandOrControl+Alt+1». */
export function hotkeyLabel(accelerator: string, mac = false): string {
    return accelerator.replace('CommandOrControl', mac ? '⌘' : 'Ctrl');
}

/** Посилання для джерела «Браузер»: лише http(s); без схеми — https. Інше (file:, javascript:) — ні. */
export function browserSourceUrl(input: string): string | null {
    const raw = input.trim();
    if (!raw) return null;
    try {
        const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
    } catch {
        return null;
    }
}
