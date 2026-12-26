import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/kit', () => ({ Input: null, Loading: null, Modal: null, useToast: () => () => undefined }));
vi.mock('@/lib/api', () => ({ api: () => Promise.resolve({}) }));

const { PICK_LIMIT, nextPick } = await import('../src/renderer/src/pages/messages/Selection');

const list = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, type: i === 2 ? 'system' : 'text', body: 'x', user: { id: 1, name: 'А' }, attachments: [] }));

describe('вибір кількох повідомлень', () => {
    it('клік додає й прибирає, Shift бере проміжок без системних', () => {
        expect(nextPick(list(6), [], null, 2, false)).toEqual([2]);
        expect(nextPick(list(6), [2], 2, 2, false)).toEqual([]);
        expect(nextPick(list(6), [2], 2, 5, true)).toEqual([2, 4, 5]);
        expect(nextPick(list(6), [5], 5, 1, true)).toEqual([5, 1, 2, 4]);
    });
    it('більше за межу — відмова', () => {
        expect(nextPick(list(80), [1], 1, PICK_LIMIT + 1, true)).toHaveLength(PICK_LIMIT);
        expect(nextPick(list(80), [1], 1, PICK_LIMIT + 2, true)).toBeNull();
    });
});
