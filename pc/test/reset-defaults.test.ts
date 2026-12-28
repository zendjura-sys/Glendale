import { describe, expect, it, vi } from 'vitest';
import { BASIC_SETTINGS } from '../src/main/pure';
import type { Settings } from '../src/preload';

vi.mock('@/lib/api', () => ({ api: vi.fn(), hiddenSections: new Map() }));
vi.mock('@/lib/layout', () => ({ canAutostart: true }));

describe('«Повернути типові» на ПК', async () => {
    const { localChanges } = await import('../src/renderer/src/components/ResetDefaults');
    const base = { ...BASIC_SETTINGS, replay: 'off', lite: false, profiles: {} } as unknown as Settings;

    it('типове — нічого повертати, порядок модулів не важить', () => {
        expect(localChanges('dark', base)).toEqual([]);
        expect(localChanges('dark', { ...base, modules: [...base.modules].reverse() })).toEqual([]);
    });

    it('називає кожну зміну', () => {
        const rows = localChanges('light', { ...base, overlay: 'off', launchAtLogin: true, modules: ['feed'] });
        expect(rows.map((r) => r.label)).toEqual(['Тема', 'Модулі програми', 'Оверлей у грі', 'Запускати разом із комп’ютером']);
        expect(rows[0]).toEqual({ label: 'Тема', from: 'Світла', to: 'Темна' });
    });
});
