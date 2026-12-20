import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router } from '@inertiajs/react';
import {
    Ban,
    Crown,
    FileText,
    Search,
    ShieldCheck,
    Trash2,
    Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { FamilyLogo } from '@/components/families/family-logo';
import { VoiceTemplates } from '@/components/families/voice-templates';
import type { VoiceTemplate } from '@/components/families/voice-templates';
import { PageHeader, Pagination, Pill, StatCard } from '@/components/gc/admin';
import { timeAgo } from '@/lib/format';
import { uah } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { FamilyCard, Paginated, UserCard } from '@/types';
import { tr } from '@/lib/i18n';

type Status = FamilyCard['status'];

type AdminFamily = FamilyCard & {
    description: string | null;
    status_reason: string | null;
    owner: UserCard | null;
    leader: string | null;
    treasury: number;
    reports_week: number;
    created_at: string;
    verified_at: string | null;
};

type Props = {
    families: Paginated<AdminFamily>;
    filters: { status: Status; q: string };
    counts: Record<Status, number>;
    stats: { members: number; reports_week: number };
    statuses: Record<Status, string>;
    voice_templates: VoiceTemplate[];
};

export default function AdminFamilies({
    families,
    filters,
    counts,
    stats,
    statuses,
    voice_templates,
}: Props) {
    const [q, setQ] = useState(filters.q);

    const visit = (patch: Partial<Props['filters']>) =>
        router.get(
            '/admin/families',
            { ...filters, q, ...patch },
            { preserveState: true, preserveScroll: true, replace: true },
        );

    useEffect(() => {
        if (q === filters.q) return;
        const timer = setTimeout(() => visit({ q }), 300);

        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [q]);

    const setStatus = (f: AdminFamily, status: Status) => {
        let reason: string | null = null;
        if (status === 'suspended') {
            reason = prompt(
                tr('Причина призупинення [{tag}] {name}', {
                    tag: f.tag,
                    name: f.name,
                }),
            );
            if (!reason) return;
        }
        router.patch(
            `/admin/families/${f.id}`,
            { status, reason },
            { preserveScroll: true },
        );
    };

    return (
        <>
            <Head title={tr('Сім’ї — Адмін-панель')} />
            <PageHeader
                title={tr('Сім’ї GTA RP')}
                description={tr(
                    'Верифікація нових сімей і контроль порушників',
                )}
            />

            <div className="mb-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <StatCard
                    label={tr('Активних сімей')}
                    value={(counts.active ?? 0) + (counts.verified ?? 0)}
                    icon={Crown}
                    tone="from-[#f59e0b] to-[#ef4444]"
                />
                <StatCard
                    label={tr('Учасників у сім’ях')}
                    value={stats.members}
                    icon={Users}
                    delay={60}
                />
                <StatCard
                    label={tr('Звітів за тиждень')}
                    value={stats.reports_week}
                    icon={FileText}
                    tone="from-gc-mint to-gc-cyan"
                    delay={120}
                />
            </div>

            <VoiceTemplates templates={voice_templates} />

            <div className="gc-solid mb-4 flex flex-wrap items-center gap-2 rounded-2xl p-2.5">
                <div className="gc-solid-2 scrollbar-none flex max-w-full overflow-x-auto rounded-xl p-1 text-sm">
                    {(Object.keys(statuses) as Status[]).map((s) => (
                        <button
                            key={s}
                            type="button"
                            onClick={() => visit({ status: s })}
                            className={cn(
                                'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium whitespace-nowrap transition',
                                filters.status === s
                                    ? 'bg-sky-500 text-white'
                                    : 'text-white/55 hover:text-white',
                            )}
                        >
                            {statuses[s]}
                            <span className="rounded-full bg-white/10 px-1.5 text-[11px] leading-5">
                                {counts[s]}
                            </span>
                        </button>
                    ))}
                </div>
                <label className="input-glass flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-xl px-3">
                    <Search className="size-4 text-white/35" />
                    <input
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder={tr('Назва або тег')}
                        className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none"
                    />
                </label>
            </div>

            <div className="grid gap-3">
                {families.data.map((f) => (
                    <article key={f.id} className="gc-solid rounded-2xl p-4">
                        {/* Шапка: логотип, тег і назва, сервер і статус — компактно в один блок. */}
                        <div className="flex items-start gap-3">
                            <FamilyLogo family={f} />
                            <div className="min-w-0 flex-1">
                                <Link
                                    href={`/f/${f.slug}`}
                                    className="block leading-snug font-semibold text-white hover:underline"
                                >
                                    <span className="text-amber-300">
                                        [{f.tag}]
                                    </span>{' '}
                                    {f.name}
                                </Link>
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                    {f.server && <Pill>{f.server.name}</Pill>}
                                    <Pill
                                        tone={
                                            f.status === 'verified'
                                                ? 'green'
                                                : f.status === 'suspended'
                                                  ? 'red'
                                                  : 'gold'
                                        }
                                    >
                                        {f.status_label}
                                    </Pill>
                                </div>
                            </div>
                        </div>
                        {/* Лідер і власник — один рядок; цифри — сіткою однакових клітинок. */}
                        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/55">
                            {f.leader && (
                                <span className="font-mono">
                                    {tr('Лідер:')} {f.leader}
                                </span>
                            )}
                            {f.owner && (
                                <Link
                                    href={`/${f.owner.username}`}
                                    className="text-sky-300 hover:underline"
                                >
                                    @{f.owner.username}
                                </Link>
                            )}
                        </div>
                        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {[
                                [tr('Учасники'), String(f.members_count)],
                                [tr('Скарбниця'), uah(f.treasury)],
                                [
                                    tr('Звіти за тиждень'),
                                    String(f.reports_week),
                                ],
                                [tr('Створено'), timeAgo(f.created_at)],
                            ].map(([label, value]) => (
                                <div
                                    key={label}
                                    className="rounded-xl bg-white/[0.04] px-3 py-2"
                                >
                                    <dt className="text-[11px] text-white/45">
                                        {label}
                                    </dt>
                                    <dd className="mt-0.5 truncate text-sm font-semibold text-white tabular-nums">
                                        {value}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                        {f.description && (
                            <p className="mt-3 line-clamp-2 text-xs text-white/55">
                                {formatText(f.description)}
                            </p>
                        )}
                        {f.status_reason && (
                            <p className="mt-2 text-xs text-red-400/80">
                                {tr('Причина:')} {f.status_reason}
                            </p>
                        )}
                        <div className="mt-3 flex flex-wrap justify-end gap-1.5 border-t border-white/[0.06] pt-3">
                            {f.status === 'suspended' && (
                                <button
                                    type="button"
                                    onClick={() => setStatus(f, 'active')}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 text-sm font-medium text-white/80 hover:bg-white/[0.1]"
                                >
                                    <ShieldCheck className="size-4" />
                                    {tr('Відновити')}
                                </button>
                            )}
                            {f.status !== 'verified' && (
                                <button
                                    type="button"
                                    onClick={() => setStatus(f, 'verified')}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-400/15 px-3 text-sm font-medium text-emerald-200 hover:bg-emerald-400/25"
                                >
                                    <ShieldCheck className="size-4" />
                                    {tr('Верифікувати')}
                                </button>
                            )}
                            {f.status !== 'suspended' && (
                                <button
                                    type="button"
                                    onClick={() => setStatus(f, 'suspended')}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-red-400 hover:bg-red-500/10"
                                >
                                    <Ban className="size-4" />{' '}
                                    {tr('Призупинити')}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    if (
                                        confirm(
                                            tr(
                                                'Видалити сім’ю [{tag}] {name}? Вона зникне для всіх учасників.',
                                                { tag: f.tag, name: f.name },
                                            ),
                                        )
                                    ) {
                                        router.delete(
                                            `/admin/families/${f.id}`,
                                            { preserveScroll: true },
                                        );
                                    }
                                }}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-red-400 hover:bg-red-500/10"
                            >
                                <Trash2 className="size-4" /> {tr('Видалити')}
                            </button>
                        </div>
                    </article>
                ))}
                {families.data.length === 0 && (
                    <div className="gc-solid rounded-2xl px-6 py-14 text-center text-sm text-white/40">
                        {tr('Сімей у цьому статусі немає')}
                    </div>
                )}
            </div>
            <Pagination data={families} />
        </>
    );
}
