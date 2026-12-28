import type { ReactNode } from 'react';

const TAG = /(#[\p{L}\p{N}][\p{L}\p{N}_-]{1,39})(?![\p{L}\p{N}_-])/gu;

/** Частини тексту: звичайний текст і хештеги. */
export const splitTopics = (text: string): { text: string; tag?: string }[] =>
    text
        .split(TAG)
        .map((part, i) => (i % 2 ? { text: part, tag: part.slice(1).toLowerCase() } : { text: part }))
        .filter((part) => part.text !== '');

/** Текст запису, де #хештег веде на сторінку теми. */
export function withTopics(text: string, go: (path: string) => void): ReactNode {
    return splitTopics(text).map((part, i) =>
        part.tag ? (
            <button key={i} type="button" onClick={() => go(`/t/${encodeURIComponent(part.tag ?? '')}`)} className="text-gc-accent hover:underline">
                {part.text}
            </button>
        ) : (
            part.text
        ),
    );
}
