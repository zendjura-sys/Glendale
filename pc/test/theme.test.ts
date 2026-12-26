import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveTheme } from '../src/renderer/src/lib/theme';

describe('Тема програми', () => {
    it('світла й «як у системі» діють у звичайних вікнах', () => {
        expect(resolveTheme('dark', true, '/')).toBe('dark');
        expect(resolveTheme('light', false, '/widget/feed')).toBe('light');
        expect(resolveTheme('system', true, '/conversation/5')).toBe('light');
        expect(resolveTheme('system', false, '/')).toBe('dark');
    });

    it('поверх гри, у дзвінку й у студії завжди темно', () => {
        for (const route of ['/hud', '/chat', '/reply', '/replay', '/call', '/studio']) expect(resolveTheme('light', true, route)).toBe('dark');
    });

    it('напівпрозоре біле — через ink, інакше його не видно на світлому', () => {
        const root = join(__dirname, '../src/renderer/src');
        const bad = readdirSync(root, { recursive: true, encoding: 'utf8' })
            .filter((f) => f.endsWith('.tsx'))
            .filter((f) => /\b(text|bg|ring|border|divide|placeholder)-white\/(?!0\b)/.test(readFileSync(join(root, f), 'utf8').replaceAll("'left-1 bg-white/80'", '')));
        expect(bad).toEqual([]);
    });

    it('без prompt(): у програмі його немає, питаємо askText', () => {
        const root = join(__dirname, '../src/renderer/src');
        const bad = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx') && /window\.prompt\(|(?<![\w.])prompt\(/.test(readFileSync(join(root, f), 'utf8')));
        expect(bad).toEqual([]);
    });
});
