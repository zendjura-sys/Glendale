import { Link } from '@inertiajs/react';
import { Flag, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Lookalike } from '@/types';
import { ReportDialog } from './report-dialog';

/**
 * «Це не ваш друг …»: незнайомець схожий на друга чи лідера. Бачить лише той, чийого друга
 * нагадує сторінка; саму сторінку це ніяк не обмежує.
 */
export function LookalikeNotice({
    lookalike,
    person,
    className,
}: {
    lookalike: Lookalike;
    person: { username: string; name: string };
    className?: string;
}) {
    const [reporting, setReporting] = useState(false);

    return (
        <div
            role="note"
            className={cn(
                'rounded-xl bg-[var(--gc-l2)] p-3 text-left text-[13px] leading-snug text-[var(--gc-text-2)]',
                className,
            )}
        >
            <p className="flex items-start gap-2 font-semibold text-white">
                <ShieldAlert
                    aria-hidden
                    className="mt-px size-4 shrink-0 text-amber-300"
                />
                <span className="min-w-0 break-words">
                    {lookalike.who === 'leader'
                        ? tr('Це не ваш лідер {name}', { name: lookalike.name })
                        : tr('Це не ваш друг {name}', { name: lookalike.name })}
                </span>
            </p>
            <p className="mt-1">
                {lookalike.by === 'avatar'
                    ? tr('Картинка така сама, але сторінка інша.')
                    : lookalike.by === 'name'
                      ? tr('Ім’я чи нік дуже схожі, але сторінка інша.')
                      : tr('Ім’я й картинка схожі, але сторінка інша.')}{' '}
                {tr(
                    'Просять гроші чи код — перепитайте на справжній сторінці.',
                )}
            </p>
            <div className="mt-1 flex flex-wrap gap-x-4">
                <Link
                    href={`/${lookalike.username}`}
                    className="inline-flex min-h-9 items-center font-semibold text-white underline-offset-4 hover:underline"
                >
                    {tr('Справжня сторінка')}
                </Link>
                <button
                    type="button"
                    onClick={() => setReporting(true)}
                    className="inline-flex min-h-9 items-center gap-1.5 text-left font-semibold text-white underline-offset-4 hover:underline"
                >
                    <Flag aria-hidden className="size-3.5 shrink-0" />
                    {tr('Поскаржитися: видає себе за іншого')}
                </button>
            </div>
            <ReportDialog
                target={{ type: 'user', ...person }}
                open={reporting}
                onOpenChange={setReporting}
                initial={{
                    reason: 'impersonation',
                    comment: tr('Видає себе за @{username}', {
                        username: lookalike.username,
                    }),
                }}
            />
        </div>
    );
}
