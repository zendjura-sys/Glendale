import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren, RefObject } from 'react';
import { tr } from '@/lib/i18n';

type Block = { title: string; el: HTMLElement };
type Value = {
    /** Назва відкритого розділу: блок із такою самою назвою не повторює її вдруге. */
    page: string;
    add: (block: Block) => () => void;
};

const PageMapContext = createContext<Value>({ page: '', add: () => () => {} });

/** Менше чотирьох блоків видно й без змісту. */
const MIN_BLOCKS = 4;

export function PageMap({
    page,
    children,
}: PropsWithChildren<{ page: string }>) {
    const [blocks, setBlocks] = useState<Block[]>([]);
    const value = useMemo<Value>(
        () => ({
            page,
            add: (block) => {
                setBlocks((all) =>
                    [...all, block].sort((a, b) =>
                        a.el.compareDocumentPosition(b.el) &
                        Node.DOCUMENT_POSITION_FOLLOWING
                            ? -1
                            : 1,
                    ),
                );
                return () =>
                    setBlocks((all) => all.filter((b) => b.el !== block.el));
            },
        }),
        [page],
    );

    return (
        <PageMapContext value={value}>
            {blocks.length >= MIN_BLOCKS && (
                <nav
                    aria-label={tr('На цій сторінці')}
                    className="-mx-4 mb-6 scrollbar-none flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
                >
                    {blocks.map((block) => (
                        <button
                            key={block.title}
                            type="button"
                            onClick={() =>
                                block.el.scrollIntoView({
                                    behavior: matchMedia(
                                        '(prefers-reduced-motion: reduce)',
                                    ).matches
                                        ? 'auto'
                                        : 'smooth',
                                    block: 'start',
                                })
                            }
                            className="gc-solid min-h-11 shrink-0 rounded-control px-3 text-[13px] font-medium text-white/70 hover:text-white sm:min-h-8"
                        >
                            {block.title}
                        </button>
                    ))}
                </nav>
            )}
            {children}
        </PageMapContext>
    );
}

/** Блок у змісті сторінки; повертає, чи ховати заголовок (він той самий, що в розділу). */
export function useSettingsBlock(
    title: string,
    ref: RefObject<HTMLElement | null>,
): boolean {
    const { page, add } = useContext(PageMapContext);
    const same = title === page;
    useEffect(() => {
        if (ref.current && !same) return add({ title, el: ref.current });
    }, [add, ref, same, title]);

    return same;
}
