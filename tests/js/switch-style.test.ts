import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const root = 'resources/css';
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (name) => name.endsWith('.css'),
);

describe('gc-switch', () => {
    // Другий опис того самого класу в іншому файлі зсував ручку вгору на всьому сайті.
    it('is described in one file only', () => {
        const owners = files.filter((name) =>
            /\.gc-switch(?![\w])[^;}]*\{/.test(
                readFileSync(join(root, name), 'utf8'),
            ),
        );
        expect(owners.map((name) => name.replaceAll('\\', '/'))).toEqual([
            'base/04-backgrounds.css',
        ]);
    });
});
