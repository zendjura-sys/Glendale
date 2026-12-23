import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Ban,
    Check,
    Flag,
    Gavel,
    MessageSquareWarning,
    Sparkles,
    Trash2,
    UserX,
    VolumeX,
} from 'lucide-react';
import { useState } from 'react';
import {
    Appeals,
    FeedbackList,
    Newcomers,
    PeopleReports,
    Reporters,
} from '@/components/admin/people-moderation';
import type {
    AppealItem,
    FeedbackItem,
    NewcomerItem,
    PersonReport,
    ReporterItem,
} from '@/components/admin/people-moderation';
import { ImageFlags } from '@/components/admin/image-flags';
import type { ImageFlagItem } from '@/components/admin/image-flags';
import { PageHeader, StatCard } from '@/components/gc/admin';
import { UserAvatar } from '@/components/gc/user-avatar';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';
import { LOCALE, tr } from '@/lib/i18n';
import {
    BulkBar,
    SelectBox,
    UrgentMark,
    useReportSelection,
} from '@/components/admin/bulk-reports';
import { MasterDetail } from '@/components/admin/master-detail';
import { ModerationQueue } from '@/components/admin/moderation-queue';
import type { QueueItem } from '@/components/admin/moderation-queue';

type Report = {
    id: number;
    count: number;
    reasons: string[];
    comments: string[];
    reporters: string[];
    trusted?: boolean;
    urgent?: boolean;
    ai: { severity: 'low' | 'medium' | 'high'; reason: string } | null;
    created_at: string;
    message: {
        id: number;
        body: string | null;
        type: string;
        deleted: boolean;
        created_at: string | null;
        author: UserCard | null;
        chat: string;
    } | null;
};

type Settings = {
    profanity: 'mask' | 'block' | 'off';
    extra_words: string[];
    flood_limit: number;
    repeat_limit: number;
    new_account_link_hours: number;
    toxic: 'off' | 'soft' | 'strict';
};

type Props = {
    queue?: QueueItem[];
    reports: Report[];
    muted: (UserCard & { muted_until: string; mute_reason: string | null })[];
    settings: Settings;
    mute_hours: number[];
    bulk_limit: number;
    stats: {
        pending: number;
        resolved_week: number;
        people: number;
        appeals: number;
        appeals_overdue?: number;
        feedback: number;
    };
    people: PersonReport[];
    appeals: AppealItem[];
    feedback: FeedbackItem[];
    images?: ImageFlagItem[];
    newcomers?: NewcomerItem[];
    reporters?: ReporterItem[];
};

const PROFANITY = {
    mask: tr('Замінювати зірочками'),
    block: tr('Не пропускати'),
    off: tr('Вимкнено'),
} as const;

const hoursLabel = (h: number) =>
    h < 24
        ? tr('{h} год', { h })
        : h % 24 === 0
          ? tr('{v} дн', { v: h / 24 })
          : tr('{h} год', { h });

const kyiv = (iso: string) =>
    new Date(iso).toLocaleString(LOCALE, {
        timeZone: 'Europe/Kyiv',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });

/** Адмінка → Модерація: скарги на повідомлення, заглушені, автомодерація. */
export default function AdminModeration({
    reports,
    muted,
    settings,
    mute_hours,
    bulk_limit,
    stats,
    people,
    appeals,
    feedback,
    images = [],
    newcomers = [],
    reporters = [],
    queue = [],
}: Props) {
    const form = useForm({
        ...settings,
        extra_words: settings.extra_words.join('\n'),
    });
    const [hours, setHours] = useState<Record<number, number>>({});
    const selection = useReportSelection(reports, bulk_limit);

    const resolve = (report: Report, action: 'delete' | 'mute' | 'dismiss') =>
        router.post(
            `/admin/moderation/reports/${report.id}`,
            {
                action,
                hours: action === 'mute' ? (hours[report.id] ?? 24) : null,
            },
            { preserveScroll: true },
        );

    return (
        <>
            <Head title={tr('Модерація — адмінка')} />
            <PageHeader
                title={tr('Модерація')}
                description={tr(
                    'Скарги на повідомлення в чатах, заглушені користувачі й автоматичний фільтр мату та спаму.',
                )}
            />

            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard
                    label={tr('Скарг на розгляді')}
                    value={stats.pending}
                    icon={Flag}
                />
                <StatCard
                    label={tr('Розглянуто за тиждень')}
                    value={stats.resolved_week}
                    icon={Check}
                    delay={50}
                />
                <StatCard
                    label={tr('Скарг на людей')}
                    value={stats.people}
                    icon={UserX}
                    delay={100}
                />
                <StatCard
                    label={
                        stats.appeals_overdue
                            ? tr('Оскаржень · прострочено {count}', {
                                  count: stats.appeals_overdue,
                              })
                            : tr('Оскаржень')
                    }
                    value={stats.appeals}
                    icon={Gavel}
                    delay={150}
                />
            </div>

            <ModerationQueue items={queue} />

            <section className="gc-solid mb-6 rounded-2xl p-3.5 sm:p-4">
                <h2 className="mb-3 font-display text-lg font-semibold text-white">
                    {tr('Скарги')}
                </h2>
                <BulkBar
                    type="reports"
                    selection={selection}
                    muteHours={mute_hours}
                    hoursLabel={hoursLabel}
                />
                <MasterDetail
                    items={reports}
                    renderSelect={
                        reports.length > 1
                            ? (r) => (
                                  <SelectBox
                                      selection={selection}
                                      id={r.id}
                                      label={tr('Вибрати скаргу: {name}', {
                                          name:
                                              r.message?.author?.name ??
                                              tr('Видалений користувач'),
                                      })}
                                  />
                              )
                            : undefined
                    }
                    getKey={(r) => r.id}
                    empty={tr('Нових скарг немає.')}
                    renderRow={(r) => (
                        <>
                            <span className="flex items-center gap-2 text-xs text-white/50">
                                <span className="rounded-md bg-red-500/15 px-1.5 py-0.5 font-semibold text-red-400 tabular-nums">
                                    {r.count}
                                </span>
                                {r.ai?.severity === 'high' && (
                                    <Sparkles className="size-3.5 text-red-400" />
                                )}
                                <span className="truncate">
                                    {r.message?.chat}
                                </span>
                                <span className="ml-auto shrink-0">
                                    {timeAgo(r.created_at)}
                                </span>
                            </span>
                            <span className="mt-1 block truncate text-sm font-semibold text-white">
                                {r.message?.author?.name ??
                                    tr('Видалений користувач')}
                            </span>
                            <span className="block truncate text-sm text-white/60">
                                {r.message?.body ?? r.reasons.join(', ')}
                            </span>
                        </>
                    )}
                    renderDetail={(r) => (
                        <article
                            key={r.id}
                            id={`mod-report-${r.id}`}
                            className="gc-solid-2 rounded-2xl p-3"
                        >
                            <div className="flex flex-wrap items-center gap-2 text-xs text-white/50">
                                <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-red-400">
                                    {r.count}{' '}
                                    {r.count === 1 ? tr('скарга') : tr('скарг')}
                                </span>
                                {r.urgent && <UrgentMark />}
                                {r.trusted && (
                                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-200">
                                        {tr('Довірений скаржник')}
                                    </span>
                                )}
                                {r.reasons.map((reason) => (
                                    <span
                                        key={reason}
                                        className="gc-solid-2 rounded-md px-2 py-0.5"
                                    >
                                        {reason}
                                    </span>
                                ))}
                                <span>· {r.message?.chat}</span>
                                <span className="ml-auto">
                                    {timeAgo(r.created_at)}
                                </span>
                            </div>
                            {r.message && (
                                <div className="mt-2 flex items-start gap-2.5">
                                    {r.message.author && (
                                        <Link
                                            href={`/${r.message.author.username}`}
                                        >
                                            <UserAvatar
                                                user={r.message.author}
                                                size="sm"
                                            />
                                        </Link>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-white">
                                            {r.message.author?.name ??
                                                tr('Видалений користувач')}
                                        </p>
                                        <p
                                            className={cn(
                                                'text-sm whitespace-pre-line',
                                                r.message.deleted
                                                    ? 'text-white/35 line-through'
                                                    : 'text-white/80',
                                            )}
                                        >
                                            {r.message.body ??
                                                `[${r.message.type}]`}
                                        </p>
                                    </div>
                                </div>
                            )}
                            {r.ai && (
                                <p className="mt-2 flex items-start gap-2 text-xs text-white/60">
                                    <span
                                        className={cn(
                                            'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-semibold',
                                            r.ai.severity === 'high'
                                                ? 'bg-red-500/15 text-red-400'
                                                : r.ai.severity === 'medium'
                                                  ? 'bg-amber-500/15 text-amber-200'
                                                  : 'gc-solid-2 text-white/60',
                                        )}
                                    >
                                        <Sparkles className="size-3" />
                                        {r.ai.severity === 'high'
                                            ? tr('ШІ: терміново')
                                            : r.ai.severity === 'medium'
                                              ? tr('ШІ: варто глянути')
                                              : tr('ШІ: порушень не видно')}
                                    </span>
                                    <span className="pt-0.5">
                                        {r.ai.reason}
                                    </span>
                                </p>
                            )}
                            {r.comments.length > 0 && (
                                <p className="mt-2 text-xs text-white/50">
                                    {tr('Коментарі:')} {r.comments.join(' · ')}
                                </p>
                            )}
                            <p className="mt-1 text-xs text-white/35">
                                {tr('Поскаржилися:')} {r.reporters.join(', ')}
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => resolve(r, 'delete')}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-red-500/15 px-3 text-sm text-red-400 hover:bg-red-500/25"
                                >
                                    <Trash2 className="size-4" />{' '}
                                    {tr('Видалити')}
                                </button>
                                <span className="inline-flex items-center gap-1">
                                    <select
                                        value={hours[r.id] ?? 24}
                                        onChange={(e) =>
                                            setHours({
                                                ...hours,
                                                [r.id]: Number(e.target.value),
                                            })
                                        }
                                        className="input-glass h-9 rounded-xl px-2 text-sm text-white"
                                        aria-label={tr('На скільки заглушити')}
                                    >
                                        {mute_hours.map((h) => (
                                            <option key={h} value={h}>
                                                {hoursLabel(h)}
                                            </option>
                                        ))}
                                    </select>
                                    <button
                                        type="button"
                                        onClick={() => resolve(r, 'mute')}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 text-sm text-amber-200 hover:bg-amber-500/25"
                                    >
                                        <VolumeX className="size-4" />{' '}
                                        {tr('Видалити й заглушити')}
                                    </button>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => resolve(r, 'dismiss')}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/55 hover:bg-[var(--gc-l3)] hover:text-white"
                                >
                                    <Ban className="size-4" /> {tr('Відхилити')}
                                </button>
                            </div>
                        </article>
                    )}
                />
            </section>

            <PeopleReports
                people={people}
                muteHours={mute_hours}
                hoursLabel={hoursLabel}
                bulkLimit={bulk_limit}
            />

            <ImageFlags flags={images} />

            <Appeals appeals={appeals} />

            <Newcomers items={newcomers} />

            <Reporters items={reporters} />

            <FeedbackList feedback={feedback} />

            {muted.length > 0 && (
                <section className="gc-solid mb-6 rounded-2xl p-3.5 sm:p-4">
                    <h2 className="mb-3 font-display text-lg font-semibold text-white">
                        {tr('Заглушені')}
                    </h2>
                    <div className="divide-y divide-white/[0.05]">
                        {muted.map((u) => (
                            <div
                                key={u.id}
                                className="flex items-center gap-3 py-2"
                            >
                                <UserAvatar user={u} size="sm" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm text-white">
                                        {u.name}
                                    </span>
                                    <span className="block truncate text-xs text-white/45">
                                        {tr('до')} {kyiv(u.muted_until)}
                                        {u.mute_reason && ` · ${u.mute_reason}`}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.post(
                                            `/admin/moderation/users/${u.id}/unmute`,
                                            {},
                                            { preserveScroll: true },
                                        )
                                    }
                                    className="min-h-9 px-2 text-sm text-sky-400 hover:text-white"
                                >
                                    {tr('Зняти мут')}
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                <h2 className="mb-1 flex items-center gap-2 font-display text-lg font-semibold text-white">
                    <MessageSquareWarning className="size-5 text-sky-400" />
                    {tr('Автомодерація')}
                </h2>
                <p className="mb-4 text-sm text-white/50">
                    {tr(
                        'Мат у повідомленнях, записах і коментарях; спам і флуд у чатах; посилання від щойно зареєстрованих.',
                    )}
                </p>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.put('/admin/moderation/settings', {
                            preserveScroll: true,
                        });
                    }}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                >
                    <label className="block">
                        <span className="mb-1 block text-xs text-white/50">
                            {tr('Мат')}
                        </span>
                        <select
                            value={form.data.profanity}
                            onChange={(e) =>
                                form.setData(
                                    'profanity',
                                    e.target.value as Settings['profanity'],
                                )
                            }
                            className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white"
                        >
                            {Object.entries(PROFANITY).map(([key, label]) => (
                                <option key={key} value={key}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="block">
                        <span className="mb-1 block text-xs text-white/50">
                            {tr('Токсичні коментарі')}
                        </span>
                        <select
                            value={form.data.toxic}
                            onChange={(e) =>
                                form.setData(
                                    'toxic',
                                    e.target.value as Settings['toxic'],
                                )
                            }
                            className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white"
                        >
                            <option value="off">{tr('Не приховувати')}</option>
                            <option value="soft">
                                {tr('Приховувати образи й погрози')}
                            </option>
                            <option value="strict">
                                {tr('Суворо: і грубість теж')}
                            </option>
                        </select>
                    </label>
                    <label className="block">
                        <span className="mb-1 block text-xs text-white/50">
                            {tr('Повідомлень за хвилину (0 — без обмеження)')}
                        </span>
                        <input
                            type="number"
                            min={0}
                            max={200}
                            value={form.data.flood_limit}
                            onChange={(e) =>
                                form.setData(
                                    'flood_limit',
                                    Number(e.target.value),
                                )
                            }
                            className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white"
                        />
                    </label>
                    <label className="block">
                        <span className="mb-1 block text-xs text-white/50">
                            {tr('Однакових повідомлень поспіль (0 — вимкнено)')}
                        </span>
                        <input
                            type="number"
                            min={0}
                            max={50}
                            value={form.data.repeat_limit}
                            onChange={(e) =>
                                form.setData(
                                    'repeat_limit',
                                    Number(e.target.value),
                                )
                            }
                            className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white"
                        />
                    </label>
                    <label className="block">
                        <span className="mb-1 block text-xs text-white/50">
                            {tr(
                                'Посилання — через стільки годин після реєстрації (0 — одразу)',
                            )}
                        </span>
                        <input
                            type="number"
                            min={0}
                            max={720}
                            value={form.data.new_account_link_hours}
                            onChange={(e) =>
                                form.setData(
                                    'new_account_link_hours',
                                    Number(e.target.value),
                                )
                            }
                            className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white"
                        />
                    </label>
                    <label className="block sm:col-span-2">
                        <span className="mb-1 block text-xs text-white/50">
                            {tr(
                                'Додаткові заборонені слова (по одному в рядку)',
                            )}
                        </span>
                        <textarea
                            data-plain
                            value={form.data.extra_words}
                            onChange={(e) =>
                                form.setData('extra_words', e.target.value)
                            }
                            rows={4}
                            className="input-glass w-full rounded-xl px-3 py-2 text-sm text-white"
                        />
                    </label>
                    <button
                        type="submit"
                        disabled={form.processing}
                        className="btn-glow h-10 rounded-xl text-sm font-semibold disabled:opacity-50 sm:col-span-2"
                    >
                        {tr('Зберегти')}
                    </button>
                </form>
            </section>
        </>
    );
}
