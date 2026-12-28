import { Link, router } from '@inertiajs/react';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Page = {
    title: string;
    description: string;
    href: string;
    /** Назви центру: нова, повна й колишня. */
    words: string;
};
type Hit = { label: string; page: string; href: string };

const MAX = 8;

/** Пошук по налаштуваннях: веде на сторінку й підсвічує потрібний перемикач. */
export function SettingsSearch({
    pages,
    className,
    wide = false,
}: {
    pages: Page[];
    className?: string;
    /** Поле у вузькому меню: список знайденого ширший за нього. */
    wide?: boolean;
}) {
    const [text, setText] = useState('');
    const [index, setIndex] = useState<Record<string, string[]> | null>(null);
    const words = text.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);

    // Покажчик потрібен лише тим, хто шукає.
    useEffect(() => {
        if (text && !index)
            void import('@/data/settings-search.json').then((file) =>
                setIndex(file.default),
            );
    }, [text, index]);

    const fits = (value: string) =>
        words.every((word) => value.toLocaleLowerCase().includes(word));
    const hits: Hit[] =
        words.length === 0
            ? []
            : pages.flatMap((page) => [
                  ...(fits(`${page.title} ${page.description} ${page.words}`)
                      ? [
                            {
                                label: page.title,
                                page: page.description,
                                href: page.href,
                            },
                        ]
                      : []),
                  ...(index?.[page.href] ?? [])
                      .map((label) => tr(label))
                      .filter(fits)
                      .map((label) => ({
                          label,
                          page: page.title,
                          href: `${page.href}?find=${encodeURIComponent(label)}`,
                      })),
              ]);

    return (
        <div className={cn('relative z-40', className)} role="search">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-white/40" />
            <input
                type="search"
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === 'Escape') setText('');
                    // Enter відкриває перше знайдене.
                    if (event.key === 'Enter' && hits[0]) {
                        setText('');
                        router.visit(hits[0].href);
                    }
                }}
                aria-label={tr('Пошук у налаштуваннях')}
                placeholder={
                    wide
                        ? tr('Що змінити?')
                        : tr('Що змінити? Наприклад, «тихі години»')
                }
                className="input-glass h-11 w-full rounded-xl pr-3.5 pl-10 text-sm text-white placeholder:text-white/35"
            />
            {words.length > 0 && index && (
                <div
                    className={cn(
                        'gc-admin-pop absolute top-full left-0 z-40 mt-2 overflow-hidden rounded-2xl p-1.5',
                        wide ? 'w-[420px]' : 'right-0',
                    )}
                >
                    {hits.length === 0 && (
                        <p className="px-3 py-2.5 text-sm text-white/55">
                            {tr(
                                'Такого налаштування немає. Спробуйте інше слово.',
                            )}
                        </p>
                    )}
                    {hits.slice(0, MAX).map((hit) => (
                        <Link
                            key={hit.href + hit.label}
                            href={hit.href}
                            onClick={() => setText('')}
                            className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-white/[0.06] focus-visible:bg-white/[0.06]"
                        >
                            <span className="min-w-0 truncate text-sm text-white">
                                {hit.label}
                            </span>
                            <span className="shrink-0 truncate text-xs text-white/45">
                                {hit.page}
                            </span>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}
