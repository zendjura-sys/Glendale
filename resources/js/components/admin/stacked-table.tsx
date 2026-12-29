import { useLayoutEffect, useRef } from 'react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * Таблиця, що на телефоні складається в картки (resources/css/admin-mobile.css):
 * кожна клітинка отримує підпис зі свого заголовка, тому гортати вбік не треба.
 * Перша підписана колонка — назва картки, клітинки без заголовка — дії.
 */
export function StackedTable({
    children,
    className,
    ...rest
}: ComponentProps<'div'>) {
    const box = useRef<HTMLDivElement>(null);

    // Без залежностей навмисно: рядки змінюються з кожним показом сторінки.
    useLayoutEffect(() => {
        const table = box.current?.querySelector('table');
        if (!table) return;
        const labels = [...(table.tHead?.rows[0]?.cells ?? [])].map(
            (th) => th.textContent?.trim() ?? '',
        );
        for (const th of table.tHead?.rows[0]?.cells ?? []) {
            // Підпис до «вибрати всіх»: сам заголовок на телефоні сховано.
            th.dataset.label =
                th.querySelector('input')?.getAttribute('aria-label') ?? '';
        }
        const title = labels.findIndex(Boolean);
        for (const body of table.tBodies) {
            for (const row of body.rows) {
                [...row.cells].forEach((cell, i) => {
                    cell.dataset.cell =
                        cell.colSpan > 1 || i === title
                            ? 'title'
                            : labels[i]
                              ? 'value'
                              : 'action';
                    cell.dataset.label = labels[i] ?? '';
                });
            }
        }
    });

    return (
        <div
            {...rest}
            ref={box}
            className={cn('gc-stack-table overflow-x-auto', className)}
        >
            {children}
        </div>
    );
}
