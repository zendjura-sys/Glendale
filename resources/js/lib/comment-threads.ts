import type { CommentItem } from '@/types';

export type CommentSort = 'old' | 'new' | 'reactions';

export type CommentThread = { root: CommentItem; replies: CommentItem[] };

/**
 * Коментарі гілками: відповідь на відповідь стоїть у тій самій гілці, відповіді — за часом,
 * гілки — у вибраному порядку. Якщо коментар, на який відповіли, видалено, відповідь лишається окремо.
 */
export function commentThreads(
    comments: CommentItem[],
    sort: CommentSort,
): CommentThread[] {
    const byId = new Map(comments.map((c) => [c.id, c]));
    const rootOf = (comment: CommentItem): CommentItem => {
        let top = comment;
        const seen = new Set<number>();
        while (top.parent_id !== null && !seen.has(top.id)) {
            seen.add(top.id);
            const parent = byId.get(top.parent_id);
            if (!parent) break;
            top = parent;
        }

        return top;
    };

    const threads = new Map<number, CommentThread>();
    const threadOf = (root: CommentItem) => {
        const known = threads.get(root.id);
        if (known) return known;
        const fresh: CommentThread = { root, replies: [] };
        threads.set(root.id, fresh);

        return fresh;
    };
    for (const comment of comments) {
        const root = rootOf(comment);
        const thread = threadOf(root);
        if (root.id !== comment.id) thread.replies.push(comment);
    }
    for (const thread of threads.values()) {
        thread.replies.sort((a, b) => a.id - b.id);
    }

    return [...threads.values()].sort(({ root: a }, { root: b }) => {
        const pin = Number(!!b.is_pinned) - Number(!!a.is_pinned);
        if (pin !== 0) return pin;
        if (sort === 'new') return b.id - a.id;
        if (sort === 'reactions') {
            return b.likes_count - a.likes_count || b.id - a.id;
        }

        return a.id - b.id;
    });
}
