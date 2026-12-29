import type { ReactNode } from 'react';

/** Заголовок каталогу (сім’ї, спільноти, клани, гільдії): назва, одне речення, дії праворуч. */
export function CatalogHeader({
    title,
    text,
    actions,
}: {
    title: string;
    text?: string;
    actions?: ReactNode;
}) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-1 pt-2">
            <div className="max-w-2xl min-w-0">
                <h1 className="gc-page-title">{title}</h1>
                {text && (
                    <p className="mt-2 text-[15px] leading-relaxed text-pretty text-[var(--gc-text-2)]">
                        {text}
                    </p>
                )}
            </div>
            {actions && (
                <div className="flex flex-wrap items-center gap-2">
                    {actions}
                </div>
            )}
        </header>
    );
}

/** Другорядна дія біля заголовка каталогу. */
export const catalogLink =
    'gc-solid inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-[var(--gc-text)]';
/** Головна дія каталогу — одна на сторінку. */
export const catalogPrimary =
    'inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90';
