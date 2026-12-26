import { Link } from '@inertiajs/react';
import { Radio } from 'lucide-react';
import { SubscriptionMark } from '@/components/gc/subscription-mark';
import { money } from '@/lib/billing';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type SubscriptionRow = {
    id: string;
    kind: 'plus' | 'family' | 'clan' | 'guild' | 'studio' | 'dev';
    name: string;
    for: string | null;
    until: string;
    active: boolean;
    url: string;
    after: Record<string, number>;
    charge: { at: string; amount: number; card: string | null } | null;
    store: boolean;
    shared: boolean;
};

const MARK = {
    plus: 'gamecon',
    family: 'gamecon',
    clan: 'clan',
    guild: 'guild',
    dev: 'dev',
} as const;

/** Що буде далі — одним чесним реченням. */
function next(row: SubscriptionRow): string {
    if (!row.active)
        return tr('Закінчилася {date}', { date: formatDate(row.until) });
    if (row.charge) {
        return row.charge.card
            ? tr('{date} спишемо {sum} з картки {card}', {
                  date: formatDate(row.charge.at),
                  sum: money(row.charge.amount),
                  card: row.charge.card,
              })
            : tr('{date} спишемо {sum} із залишку балансу', {
                  date: formatDate(row.charge.at),
                  sum: money(row.charge.amount),
              });
    }
    if (row.store) return tr('Продовжується в Google Play, керувати там само');
    if (row.shared) return tr('Спільна підписка, її оплачує друг');

    return tr('Діє до {date}, само не продовжиться', {
        date: formatDate(row.until),
    });
}

/** Що зміниться після кінця строку: лише правда, без залякувань. */
function after({ kind, after: n }: SubscriptionRow): string[] {
    if (kind === 'plus') {
        return [
            tr('сховаються значок, колір ніку, рамка й тема профілю'),
            tr('нові персонажі — до {a}, закріплені записи — до {b}', {
                a: n.characters,
                b: n.pinned,
            }),
            tr('зникнуть додаткові реакції та стікери GameCon+'),
        ];
    }
    if (kind === 'family') {
        return [
            tr('картка сім’ї в каталозі стане звичайною'),
            tr('сховаються кольори сторінки сім’ї'),
            tr('нові голосові кімнати — до {n}', { n: n.rooms }),
        ];
    }
    if (kind === 'studio') {
        return [
            tr('рестрім — лише на одну платформу'),
            tr('спільний ефір — до {n} стримерів', { n: n.streamers }),
        ];
    }
    if (kind === 'dev') {
        return [
            tr(
                'ліміти застосунків, запитів API й конструктора ботів стануть звичайними',
            ),
        ];
    }

    return [
        tr('нові учасники — до {n}; хто вже вступив, лишається', {
            n: n.members,
        }),
        tr('зникне значок на картці'),
    ];
}

/** «Мої підписки»: усе, що оплачено, наступне списання й що сховається після кінця. */
export function MySubscriptions({ rows }: { rows: SubscriptionRow[] }) {
    return (
        <section className="gc-solid rounded-2xl p-3.5 sm:p-5">
            <h2 className="font-display text-lg font-bold text-(--gc-text)">
                {tr('Мої підписки')}
            </h2>
            {rows.length === 0 ? (
                <p className="mt-2 text-sm text-(--gc-text-2)">
                    {tr(
                        'Підписок немає. Усе головне на GameCon і так безкоштовне.',
                    )}{' '}
                    <Link
                        href="/plus/compare"
                        className="font-semibold text-(--gc-text) underline underline-offset-4"
                    >
                        {tr('Подивитися, які бувають')}
                    </Link>
                </p>
            ) : (
                <ul className="mt-2 divide-y divide-(--gc-hairline)">
                    {rows.map((row) => (
                        <li key={row.id} className="py-3.5">
                            <div className="flex flex-wrap items-center gap-3">
                                {row.kind === 'studio' ? (
                                    <Radio className="size-7 text-(--gc-text)" />
                                ) : (
                                    <SubscriptionMark
                                        kind={MARK[row.kind]}
                                        detail
                                        className="size-8"
                                    />
                                )}
                                <div className="min-w-0 flex-1 basis-56">
                                    <p className="font-semibold text-(--gc-text)">
                                        {row.name}
                                        {row.for && (
                                            <span className="font-normal text-(--gc-text-2)">
                                                {' '}
                                                · {row.for}
                                            </span>
                                        )}
                                    </p>
                                    <p
                                        className={cn(
                                            'text-sm',
                                            row.active
                                                ? 'text-(--gc-text-2)'
                                                : 'text-amber-600 dark:text-amber-300',
                                        )}
                                    >
                                        {next(row)}
                                    </p>
                                </div>
                                {!row.store && !row.charge && !row.shared && (
                                    <Link
                                        href={
                                            row.kind === 'clan' ||
                                            row.kind === 'guild'
                                                ? `${row.url}?tab=plus`
                                                : row.url
                                        }
                                        className="gc-solid-2 inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold text-(--gc-text) hover:bg-(--gc-l3)"
                                    >
                                        {row.active
                                            ? tr('Продовжити')
                                            : tr('Поновити')}
                                    </Link>
                                )}
                            </div>
                            <details className="mt-2 text-sm">
                                <summary className="w-fit cursor-pointer text-(--gc-text-2) hover:text-(--gc-text)">
                                    {row.active
                                        ? tr('Що зміниться, коли закінчиться')
                                        : tr('Що змінилося')}
                                </summary>
                                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-(--gc-text-2)">
                                    {after(row).map((line) => (
                                        <li key={line}>{line}</li>
                                    ))}
                                    <li>
                                        {tr(
                                            'усе, що ви створили, лишиться на місці',
                                        )}
                                    </li>
                                </ul>
                            </details>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
