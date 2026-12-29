import { describe, expect, it } from 'vitest';
import { cleanHotkeys, defaultHotkeys, HOTKEYS, hotkeyConflict, hotkeyFromPress, normalizeHotkey } from '../src/main/hotkeys';

const press = (code: string, mods = ''): Parameters<typeof hotkeyFromPress>[0] => ({ code, ctrlKey: mods.includes('c'), altKey: mods.includes('a'), shiftKey: mods.includes('s'), metaKey: mods.includes('m') });

describe('гарячі клавіші ПК', () => {
    it('розбирає поєднання й тримає один порядок', () => {
        expect(normalizeHotkey('Shift+CommandOrControl+G')).toBe('CommandOrControl+Shift+G');
        expect(normalizeHotkey('F9')).toBe('F9');
        for (const bad of ['G', 'Shift+G', 'CommandOrControl', 'CommandOrControl+', 'Alt+Alt+G', 'Super+G', 'CommandOrControl+Enter', '', null, 5]) expect(normalizeHotkey(bad)).toBeNull();
    });

    it('читає клавішу за місцем, а не за літерою розкладки', () => {
        expect(hotkeyFromPress(press('KeyG', 'cs'))).toBe('CommandOrControl+Shift+G');
        expect(hotkeyFromPress(press('Digit5', 'a'))).toBe('Alt+5');
        expect(hotkeyFromPress(press('Numpad3', 'c'))).toBe('CommandOrControl+num3');
        expect(hotkeyFromPress(press('F12'))).toBe('F12');
        expect(hotkeyFromPress(press('KeyK', 'm'))).toBe('CommandOrControl+K');
        expect(hotkeyFromPress(press('KeyG', 's'))).toBeNull();
        expect(hotkeyFromPress(press('Enter', 'c'))).toBeNull();
    });

    it('збережене переживає оновлення: зайве відкидає, нова дія отримує типове', () => {
        expect(cleanHotkeys(null)).toEqual(defaultHotkeys());
        const map = cleanHotkeys({ shot: 'F9', reply: null, hud: 'зіпсовано', gone: 'F1' });
        expect(map).toEqual({ ...defaultHotkeys(), shot: 'F9', reply: null });
    });

    it('дві дії ніколи не мають однакового поєднання', () => {
        const map = cleanHotkeys({ hud: 'CommandOrControl+Shift+G', shot: 'F9', draft: 'F9' });
        expect(map.hud).toBe('CommandOrControl+Shift+G');
        expect(map.show).toBeNull();
        const used = Object.values(map).filter(Boolean);
        expect(new Set(used).size).toBe(used.length);
        expect(new Set(HOTKEYS.map((h) => h.accelerator)).size).toBe(HOTKEYS.length);
    });

    it('називає, чим зайняте поєднання, зокрема студією', () => {
        const keys = defaultHotkeys();
        expect(hotkeyConflict(keys, 'shot', 'CommandOrControl+Shift+G')).toBe('Показати GameCon');
        expect(hotkeyConflict(keys, 'show', 'CommandOrControl+Shift+G')).toBeNull();
        expect(hotkeyConflict(keys, 'shot', 'CommandOrControl+Alt+R')).toBe('Почати/зупинити запис');
        expect(hotkeyConflict(keys, 'shot', 'F9')).toBeNull();
    });
});
