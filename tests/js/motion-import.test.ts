import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// Повний `motion` тягне ~28 КБ у кожну сторінку; у LazyMotion досить легкого `m` (як `m as motion`).
test('компоненти беруть легкий m, а не повний motion', () => {
    const bad = readdirSync('resources/js', { recursive: true })
        .map(String)
        .filter((file) => /\.tsx?$/.test(file))
        .filter((file) =>
            /import \{[^}]*(?<![\w] as |\w)motion(?!\w)[^}]*\} from ['"]motion\/react['"]/.test(
                readFileSync(`resources/js/${file}`, 'utf8'),
            ),
        );
    expect(bad).toEqual([]);
});
