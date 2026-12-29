import { createHash } from 'node:crypto';
import { expect, test } from 'vite-plus/test';
import { sha256Head } from '@/lib/human-check';

test('власна SHA-256 збігається зі справжньою на всіх межах блоків', () => {
    for (let length = 0; length < 140; length++) {
        const text = 'a1.Z'.repeat(40).slice(0, length);
        const real = createHash('sha256').update(text).digest().readUInt32BE(0);
        expect(sha256Head(text)).toBe(real);
    }
});
