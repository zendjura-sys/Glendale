import { Head, Link } from '@inertiajs/react';
import { CircleHelp, CircleCheck, CircleX, Clock3 } from 'lucide-react';
import { SettingsCard } from '@/layouts/settings/layout';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';

type Report = {
    id: string;
    label: string;
    title: string | null;
    reason: string;
    status: 'pending' | 'resolved' | 'dismissed';
    result: string | null;
    created_at: string;
    updated_at: string;
};

const ICONS = { pending: Clock3, resolved: CircleCheck, dismissed: CircleX };

/** «Мої скарги»: на що поскаржився і чим скінчилося. */
export default function MyReports({ reports }: { reports: Report[] }) {
    return (
        <>
            <Head title={tr('Мої скарги')} />
            <SettingsCard
                title={tr('Мої скарги')}
                description={tr(
                    'Модератори зазвичай відповідають протягом доби. Про рішення прийде сповіщення.',
                )}
            >
                {reports.length === 0 ? (
                    <p className="text-sm text-white/65">
                        {tr(
                            'Ви ще ні на що не скаржилися. Помітили порушення — відкрийте меню запису, фото чи сторінки й оберіть «Поскаржитися».',
                        )}
                    </p>
                ) : (
                    <ul className="divide-y divide-white/[.08]">
                        {reports.map((report) => {
                            const Icon = ICONS[report.status] ?? CircleHelp;
                            return (
                                <li
                                    key={report.id}
                                    className="flex gap-3 py-3 first:pt-0 last:pb-0"
                                >
                                    <Icon
                                        aria-hidden
                                        className="mt-0.5 size-5 shrink-0 text-white/65"
                                    />
                                    <div className="min-w-0 flex-1 text-sm">
                                        <p className="font-medium text-white">
                                            {report.result
                                                ? tr(report.result)
                                                : tr('На розгляді')}
                                        </p>
                                        <p className="break-words text-white/75">
                                            {tr('Скарга на {what}', {
                                                what: tr(report.label),
                                            })}
                                            {report.title &&
                                                `: ${report.title}`}
                                        </p>
                                        <p className="text-xs text-white/55">
                                            {tr(report.reason)} ·{' '}
                                            {timeAgo(report.updated_at)}
                                        </p>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </SettingsCard>
            <p className="mt-4 text-sm text-white/65">
                {tr('Рішення щодо вас можна оскаржити в розділі')}{' '}
                <Link
                    href="/settings/account"
                    className="text-white underline underline-offset-4"
                >
                    {tr('«Акаунт»')}
                </Link>
                .
            </p>
        </>
    );
}
