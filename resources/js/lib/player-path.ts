import { LOCALE, tr } from '@/lib/i18n';

export type PathRow = {
    id: number;
    kind: 'family' | 'clan';
    name: string | null;
    closed: boolean;
    url: string | null;
    logo: string | null;
    rank: string | null;
    from: string | null;
    to: string | null;
    hidden?: boolean;
};

const month = (iso: string) =>
    new Date(iso).toLocaleDateString(LOCALE, {
        month: 'short',
        year: 'numeric',
    });

/** «бер. 2026 р. — трав. 2026 р.», «з бер. 2026 р.»; вступ і вихід одного місяця — без повтору. */
export function pathPeriod(row: Pick<PathRow, 'from' | 'to'>): string {
    const from = row.from ? month(row.from) : null;
    const to = row.to ? month(row.to) : null;
    if (from && !to) return tr('з {date}', { date: from });
    if (!from) return to ? tr('до {date}', { date: to }) : '';
    return from === to ? from : `${from} — ${to}`;
}
