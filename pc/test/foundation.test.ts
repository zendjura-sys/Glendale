import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DURATION } from '@/lib/motion';

describe('єдиний шар токенів', () => {
    it('foundation.css ПК збігається з сайтом', () => {
        const pc = readFileSync(resolve('src/renderer/src/styles/foundation.css'), 'utf8');
        const site = readFileSync(resolve('../resources/css/foundation.css'), 'utf8');
        expect(pc).toBe(site);
    });

    it('тривалості в TS збігаються з CSS-змінними', () => {
        const css = readFileSync(resolve('src/renderer/src/styles/foundation.css'), 'utf8');
        for (const [k, v] of Object.entries(DURATION)) {
            expect(css).toContain(`--motion-${k}: ${v}ms;`);
        }
    });
});
