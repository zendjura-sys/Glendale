import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('політика сторінки пускає до голосового сервера: https не означає wss', () => {
    const html = readFileSync(new URL('../src/renderer/index.html', import.meta.url), 'utf8');
    const connect = /connect-src ([^;]+);/.exec(html)?.[1].split(' ') ?? [];
    expect(connect).toContain('wss:');
    expect(connect).toContain('https:');
});
