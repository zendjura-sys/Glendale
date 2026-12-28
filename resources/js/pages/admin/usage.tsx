import { Head, Link } from '@inertiajs/react';
import { MousePointerClick } from 'lucide-react';
import { useState } from 'react';
import { StackedTable } from '@/components/admin/stacked-table';
import { PageHeader } from '@/components/gc/admin';
import { GcSegmented } from '@/components/gc/gc-segmented';
import { EmptyState } from '@/components/gc/widget';
import { tr } from '@/lib/i18n';
import { shortNumber } from '@/lib/format';

type Row = {
    kind: 'module' | 'plugin';
    key: string;
    name: string;
    group: string;
    enabled: boolean;
    web: number;
    app: number;
    share: number;
    rare: boolean;
    seen: boolean;
};

/** Адмінка → Що відкривають: скільки людей за день заходять у розділ чи користуються функцією. */
export default function Usage({
    report,
    total,
}: {
    report: { visits: number; days: number; enough: boolean; rows: Row[] };
    total: number;
}) {
    const [tab, setTab] = useState<'module' | 'plugin' | 'rare'>('module');
    const rows = report.rows.filter((row) =>
        tab === 'rare' ? row.rare : row.kind === tab,
    );
    const rare = report.rows.filter((row) => row.rare).length;

    return (
        <>
            <Head title={tr('Що відкривають — Адмін-панель')} />
            <PageHeader
                title={tr('Що відкривають')}
                description={tr(
                    'За {n} днів, без імен: одна людина за день рахується раз. Нічого не вимикається саме — це підказка для вас.',
                    { n: total },
                )}
            />
            {report.visits === 0 ? (
                <EmptyState
                    icon={MousePointerClick}
                    title={tr('Ще не рахували')}
                    text={tr(
                        'Перші числа з’являться, щойно люди відкриють сайт.',
                    )}
                />
            ) : (
                <>
                    <div className="mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <GcSegmented
                            value={tab}
                            equal={false}
                            onChange={(key) => setTab(key as typeof tab)}
                            options={[
                                { key: 'module', label: tr('Розділи') },
                                { key: 'plugin', label: tr('Функції') },
                                {
                                    key: 'rare',
                                    label: `${tr('Майже не користуються')} · ${rare}`,
                                },
                            ]}
                        />
                        <p className="text-sm text-white/55">
                            {tr('Відвідувань: {n}', {
                                n: shortNumber(report.visits),
                            })}
                            {!report.enough &&
                                ` · ${tr('замало даних для висновків: збираємо {n} дн.', { n: report.days })}`}
                        </p>
                    </div>
                    {rows.length === 0 ? (
                        <EmptyState
                            icon={MousePointerClick}
                            title={
                                report.enough
                                    ? tr('Усім користуються')
                                    : tr('Ще рано судити')
                            }
                            text={tr(
                                'Позначка з’являється, коли функцію відкривають менш ніж за 1% відвідувань.',
                            )}
                        />
                    ) : (
                        <StackedTable className="gc-stack-table--inset gc-solid rounded-2xl">
                            <table className="w-full min-w-[620px] text-sm">
                                <thead>
                                    <tr className="text-left text-xs text-white/45">
                                        <th className="px-4 py-3 font-medium">
                                            {tr('Назва')}
                                        </th>
                                        <th className="px-3 py-3 text-right font-medium">
                                            {tr('Сайт')}
                                        </th>
                                        <th className="px-3 py-3 text-right font-medium">
                                            {tr('Застосунок')}
                                        </th>
                                        <th className="px-4 py-3 text-right font-medium">
                                            {tr('Частка відвідувань')}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.06]">
                                    {rows.map((row) => (
                                        <tr key={`${row.kind}.${row.key}`}>
                                            <td className="px-4 py-2.5">
                                                <span className="font-medium text-white">
                                                    {tr(row.name)}
                                                </span>
                                                {row.rare && (
                                                    <span className="ml-2 rounded-chip bg-amber-400/15 px-2 py-0.5 text-xs whitespace-nowrap text-amber-300">
                                                        {tr(
                                                            'майже не користуються',
                                                        )}
                                                    </span>
                                                )}
                                                {!row.enabled && (
                                                    <span className="ml-2 text-xs whitespace-nowrap text-white/45">
                                                        {tr('вимкнено')}
                                                    </span>
                                                )}
                                                {row.kind === 'plugin' && (
                                                    <span className="block text-xs text-white/45">
                                                        {tr(row.group)}
                                                    </span>
                                                )}
                                            </td>
                                            {row.seen ? (
                                                <>
                                                    <td className="px-3 py-2.5 text-right text-white/75 tabular-nums">
                                                        {shortNumber(row.web)}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-right text-white/75 tabular-nums">
                                                        {shortNumber(row.app)}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right font-semibold text-white tabular-nums">
                                                        {row.share}%
                                                    </td>
                                                </>
                                            ) : (
                                                <td
                                                    colSpan={3}
                                                    className="px-4 py-2.5 text-right text-xs text-white/45"
                                                >
                                                    {tr(
                                                        'не рахується або ще не відкривали',
                                                    )}
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </StackedTable>
                    )}
                    <p className="mt-3 text-sm text-white/55">
                        {tr(
                            'Функції, які працюють усередині сторінок без окремої дії, порахувати не можна.',
                        )}{' '}
                        <Link
                            href="/admin/plugins"
                            className="text-[var(--gc-accent)] underline underline-offset-2"
                        >
                            {tr('Плагіни')}
                        </Link>
                    </p>
                </>
            )}
        </>
    );
}
