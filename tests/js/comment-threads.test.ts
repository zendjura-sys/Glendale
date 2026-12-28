import { describe, expect, it } from 'vite-plus/test';
import { commentThreads } from '@/lib/comment-threads';
import type { CommentItem } from '@/types';

const item = (id: number, parent: number | null = null, extra = {}) =>
    ({ id, parent_id: parent, likes_count: 0, ...extra }) as CommentItem;
const shape = (list: CommentItem[], sort: 'old' | 'new' | 'reactions') =>
    commentThreads(list, sort).map((t) => [
        t.root.id,
        t.replies.map((r) => r.id),
    ]);

describe('commentThreads', () => {
    it('keeps replies to replies under one root, oldest first', () => {
        const list = [item(4, 3), item(1), item(2), item(3, 1), item(5, 2)];
        expect(shape(list, 'old')).toEqual([
            [1, [3, 4]],
            [2, [5]],
        ]);
        expect(shape(list, 'new')).toEqual([
            [2, [5]],
            [1, [3, 4]],
        ]);
    });

    it('puts pinned and liked threads first and survives orphans and loops', () => {
        expect(
            shape(
                [
                    item(1),
                    item(2, null, { likes_count: 5 }),
                    item(3, null, { is_pinned: true }),
                    item(9, 404),
                ],
                'reactions',
            ),
        ).toEqual([
            [3, []],
            [2, []],
            [9, []],
            [1, []],
        ]);
        expect(() => shape([item(1, 2), item(2, 1)], 'old')).not.toThrow();
    });
});
