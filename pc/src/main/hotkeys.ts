import { STUDIO_HOTKEYS } from './studio-hotkeys';

/**
 * Гарячі клавіші GameCon, що діють і в грі. Чисті дані без Electron: main реєструє їх через globalShortcut,
 * екран «Клавіші» в налаштуваннях показує, змінює, вимикає й повертає типові.
 */
export const HOTKEYS = [
    { id: 'show', label: 'Показати GameCon', accelerator: 'CommandOrControl+Shift+G' },
    { id: 'widgets', label: 'Режим віджетів', accelerator: 'CommandOrControl+Shift+O' },
    { id: 'mute', label: 'Мікрофон у голосовій кімнаті', accelerator: 'CommandOrControl+Shift+M' },
    { id: 'talk', label: 'Рація: говорити', accelerator: 'CommandOrControl+Shift+T' },
    { id: 'reply', label: 'Відповісти в чат з гри', accelerator: 'CommandOrControl+Shift+Y' },
    { id: 'shot', label: 'Скриншот гри в альбом', accelerator: 'CommandOrControl+Shift+S' },
    { id: 'snip', label: 'Шматочок екрана в чат', accelerator: 'CommandOrControl+Shift+X' },
    { id: 'draft', label: 'Кадр у чернетку звіту', accelerator: 'CommandOrControl+Shift+D' },
    { id: 'replay', label: 'Зберегти повтор', accelerator: 'CommandOrControl+Shift+R' },
    { id: 'hud', label: 'Показники в куті гри', accelerator: 'CommandOrControl+Shift+F' },
] as const;

export type HotkeyAction = (typeof HOTKEYS)[number]['id'];
/** null — клавішу вимкнено. */
export type HotkeyMap = Record<HotkeyAction, string | null>;
/** taken — поєднання, які зайняла інша програма (Windows не дала їх нам). */
export type HotkeyState = { keys: HotkeyMap; taken: HotkeyAction[] };

export const defaultHotkeys = (): HotkeyMap => Object.fromEntries(HOTKEYS.map((h) => [h.id, h.accelerator])) as HotkeyMap;

const MODIFIERS = ['CommandOrControl', 'Alt', 'Shift'];
const KEY = /^([A-Z0-9]|F([1-9]|1\d|2[0-4])|num[0-9]|Up|Down|Left|Right|Home|End|PageUp|PageDown|Insert|Delete|Space)$/;
const F_KEY = /^F\d+$/;

/** Поєднання в одному порядку («Ctrl, Alt, Shift, клавіша») або null, якщо воно не годиться. */
export function normalizeHotkey(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const parts = raw.split('+');
    const key = parts.pop() ?? '';
    if (!KEY.test(key) || new Set(parts).size !== parts.length || parts.some((p) => !MODIFIERS.includes(p))) return null;
    // Проста літера чи Shift+літера забрали б у людини звичайний набір тексту.
    if (!F_KEY.test(key) && !parts.includes('CommandOrControl') && !parts.includes('Alt')) return null;

    return [...MODIFIERS.filter((m) => parts.includes(m)), key].join('+');
}

type KeyPress = { code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean };

const CODES: Record<string, string> = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', Delete: 'Delete', Space: 'Space' };

/** Натискання у вікні → поєднання. Код клавіші, а не літера: інакше в українській розкладці вийшла б «П» замість «G». */
export function hotkeyFromPress(e: KeyPress): string | null {
    const key = /^Key([A-Z])$/.exec(e.code)?.[1] ?? /^Digit(\d)$/.exec(e.code)?.[1] ?? (/^Numpad\d$/.test(e.code) ? `num${e.code.slice(6)}` : F_KEY.test(e.code) ? e.code : CODES[e.code]);
    if (!key) return null;

    return normalizeHotkey([...(e.ctrlKey || e.metaKey ? ['CommandOrControl'] : []), ...(e.altKey ? ['Alt'] : []), ...(e.shiftKey ? ['Shift'] : []), key].join('+'));
}

/** Збережене → повна мапа: зайве відкидаємо, з двох однакових лишається перше. */
export function cleanHotkeys(raw: unknown): HotkeyMap {
    const saved = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const used = new Set<string>();
    const map = defaultHotkeys();
    // Спершу вибране людиною: типове поєднання не має його витіснити.
    for (const own of [true, false]) {
        for (const h of HOTKEYS) {
            if (own !== h.id in saved) continue;
            const value = own ? (saved[h.id] === null ? null : (normalizeHotkey(saved[h.id]) ?? h.accelerator)) : h.accelerator;
            map[h.id] = value !== null && used.has(value) ? null : value;
            if (map[h.id]) used.add(map[h.id]!);
        }
    }

    return map;
}

/** Чим у GameCon уже зайняте поєднання: назва дії або null. */
export function hotkeyConflict(keys: HotkeyMap, action: HotkeyAction, accelerator: string): string | null {
    const same = HOTKEYS.find((h) => h.id !== action && keys[h.id] === accelerator);

    return same?.label ?? STUDIO_HOTKEYS.find((h) => normalizeHotkey(h.accelerator) === accelerator)?.label ?? null;
}
