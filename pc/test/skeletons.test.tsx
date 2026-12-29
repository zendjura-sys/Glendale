import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { Skeleton, SKELETON_LIKES } from '@/components/Skeletons';
import { forget, keyOf, recall, remember, type Shape } from '@/lib/skeleton-memory';

const store = new Map<string, string>();
const shapes: Shape[] = [0, 1, 2, 3].map((i) => [i % 3, 0, i * 40, 500, 30, 8]);

beforeEach(() => {
    store.clear();
    Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } });
    forget();
});

describe('пам’ять скелетонів', () => {
    it('повертає будову після повторного запуску й не зберігає надто бідну', () => {
        remember('a|2', shapes);
        remember('b|2', shapes.slice(0, 3));
        forget();
        expect(recall('a|2')).toEqual(shapes);
        expect(recall('b|2')).toBeNull();
    });
    it('зіпсований запис і зліпок іншої версії програми не показуємо', () => {
        store.set('gc-pc-skeletons-1', '{зіпсовано');
        expect(recall('a|2')).toBeNull();
        forget();
        store.set('gc-pc-skeletons-1', JSON.stringify({ v: '0', s: { 'a|2': shapes } }));
        expect(recall('a|2')).toBeNull();
    });
    it('тримає не більше 40 екранів, старі випадають першими', () => {
        for (let i = 0; i < 45; i++) remember(`s${i}`, shapes);
        expect(recall('s4')).toBeNull();
        expect(recall('s44')).toEqual(shapes);
    });
    it('віджет і повне вікно мають різні зліпки', () => expect(keyOf('x', 320)).not.toBe(keyOf('x', 1200)));
});

describe('вигляд скелетонів', () => {
    it.each(SKELETON_LIKES)('%s: підпис для читача екрана, рух лише за згодою системи', (like) => {
        const html = renderToStaticMarkup(<Skeleton id="t" like={like} />);
        expect(html).toContain('Завантаження');
        expect(html).toContain('aria-busy="true"');
        expect(html).not.toMatch(/gradient|shadow|(?<!motion-safe:)animate-/);
    });
    it('назви екранів не повторюються, а голого «Завантажуємо…» замість вмісту немає', () => {
        const root = join(__dirname, '../src/renderer/src');
        const text = readdirSync(root, { recursive: true, encoding: 'utf8' })
            .filter((f) => f.endsWith('.tsx'))
            .map((f) => readFileSync(join(root, f), 'utf8'))
            .join('\n');
        const ids = [...text.matchAll(/<(?:Loading|Skeleton) id="([^"]+)"/g)].map((m) => m[1]);
        expect(ids.length).toBeGreaterThan(90);
        expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
        expect(text).not.toMatch(/<(?:p|Empty)[^>]*>\{[^}]*'Завантаж(?:уємо|ення)…'/);
    });
});
