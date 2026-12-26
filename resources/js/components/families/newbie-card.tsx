import { GraduationCap, Sprout } from 'lucide-react';
import { tr } from '@/lib/i18n';
import type { MemberCard } from '@/types';

export type NewbieProgress = {
    xp: number;
    need_xp: number;
    days: number;
    need_days: number;
    /** Авторанг увімкнено — підвищення прийде само. */
    auto: boolean;
    to_rank: number;
    to_rank_title: string;
    mentor: MemberCard | null;
};

function Bar({ value, max }: { value: number; max: number }) {
    const pct = Math.min(100, Math.round((value / Math.max(1, max)) * 100));
    return (
        <span
            className="block h-1.5 overflow-hidden rounded-full bg-[var(--gc-l2)]"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
        >
            <span
                className="block h-full rounded-full bg-[var(--gc-accent)] transition-[width] duration-500"
                style={{ width: `${pct}%` }}
            />
        </span>
    );
}

/** «Шлях новачка» на огляді сім’ї: досвід, дні й наставник до наступного рангу. */
export function NewbieCard({ data }: { data: NewbieProgress }) {
    return (
        <div className="space-y-3 p-3 sm:p-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--gc-text)]">
                <Sprout className="size-4 text-emerald-400" aria-hidden />
                {tr('Шлях до рангу «{rank}»', { rank: data.to_rank_title })}
            </div>
            <div className="space-y-1">
                <div className="flex justify-between text-xs text-[var(--gc-text-2)]">
                    <span>{tr('Досвід')}</span>
                    <span className="tabular-nums">
                        {data.xp} / {data.need_xp} XP
                    </span>
                </div>
                <Bar value={data.xp} max={data.need_xp} />
            </div>
            {data.need_days > 0 && (
                <div className="space-y-1">
                    <div className="flex justify-between text-xs text-[var(--gc-text-2)]">
                        <span>{tr('Днів у сім’ї')}</span>
                        <span className="tabular-nums">
                            {Math.min(data.days, data.need_days)} /{' '}
                            {data.need_days}
                        </span>
                    </div>
                    <Bar value={data.days} max={data.need_days} />
                </div>
            )}
            <p className="text-xs text-[var(--gc-text-2)]">
                {tr(
                    'XP дають схвалені звіти (+10), пройдений чек-лист (+20) і кожен день у сім’ї (+2, до 30 днів).',
                )}{' '}
                {data.auto
                    ? tr('Ранг дадуть автоматично, щойно все набереться.')
                    : tr('Ранг підвищує лідер.')}
            </p>
            <div className="flex items-center gap-2 rounded-xl bg-[var(--gc-l2)] px-3 py-2 text-sm">
                <GraduationCap
                    className="size-4 shrink-0 text-[var(--gc-accent)]"
                    aria-hidden
                />
                {data.mentor ? (
                    <span>
                        {tr('Ваш наставник — {name}', {
                            name: data.mentor.display,
                        })}
                    </span>
                ) : (
                    <span className="text-[var(--gc-text-2)]">
                        {tr('Наставника ще не призначили')}
                    </span>
                )}
            </div>
        </div>
    );
}
