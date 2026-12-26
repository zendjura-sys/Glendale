import { DeputyPanel } from '@/components/gc/deputy';
import type { DeputyData } from '@/components/gc/deputy';
import { AbsenceBadge, AbsencePanel } from '@/components/gc/absence';
import type { AbsencePanelData, AbsenceState } from '@/components/gc/absence';
import {
    ProbationBadge,
    ProbationManage,
} from '@/components/families/probation';
import type { ProbationState } from '@/components/families/probation';
import { formatText } from '@/components/gc/inline-format';
import { router, useForm } from '@inertiajs/react';
import {
    BellRing,
    Check,
    Crown,
    GraduationCap,
    KeyRound,
    Search,
    Settings2,
    Sprout,
    TriangleAlert,
    UserCheck,
    Users,
    X,
    ScrollText,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { DiscordIcon } from '@/components/auth/brand-icons';
import { FamilyShell } from '@/components/families/family-shell';
import { FamilyAiHelper } from '@/components/families/ai-helper';
import {
    Empty,
    Modal,
    Panel,
    RankBadge,
    Segmented,
    btnDanger,
    btnGhost,
    btnPrimary,
    btnSuccess,
} from '@/components/families/ui';
import { selectClass } from '@/components/gc/admin';
import { DeclineDialog } from '@/components/gc/decline-dialog';
import type { DeclineReplies } from '@/components/gc/decline-dialog';
import { UserAvatar } from '@/components/gc/user-avatar';
import { Field, inputClass } from '@/components/servers/server-form';
import { lastSeen, timeAgo } from '@/lib/format';
import { uah } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { FamilyShellProps, MemberCard } from '@/types';
import { tr } from '@/lib/i18n';

type Member = MemberCard & {
    joined_at: string | null;
    is_owner: boolean;
    balance: number | null;
    warns: number;
    manageable: boolean;
    last_seen_at: string | null;
    away: boolean;
    gender?: string | null;
    /** Новачок: XP до авторангу (null — уже не новачок). */
    newbie: { xp: number; need_xp: number } | null;
    /** Випробувальний термін: до коли й чи час вирішувати. */
    probation: ProbationState | null;
    absence?: AbsenceState | null;
    mentor_id: number | null;
    /** Скільки новачків довів до рангу — бейдж «Наставник». */
    mentees: number;
};

type Application = MemberCard & {
    note: string | null;
    applied_at: string;
    answers?: { question: string; answer: string }[];
};

type Props = FamilyShellProps & {
    tab: 'members' | 'applications';
    members: Member[];
    applications: Application[];
    permissions: Record<string, string>;
    matrix: Record<string, number[]>;
    voice_rooms: Record<string, string>;
    warn_limit: number;
    decline_replies: DeclineReplies | null;
    absence?: AbsencePanelData | null;
    deputy?: DeputyData | null;
};

export default function FamilyMembers(props: Props) {
    const {
        family,
        me,
        can,
        tab,
        members,
        applications,
        permissions,
        matrix,
        voice_rooms,
        warn_limit,
        absence,
    } = props;
    const base = `/f/${family.slug}`;
    const mentorName = (id: number) =>
        members.find((x) => x.id === id)?.display;
    const [q, setQ] = useState('');
    const [editing, setEditing] = useState<Member | null>(null);
    const [declining, setDeclining] = useState<Application | null>(null);
    const [ranksOpen, setRanksOpen] = useState(false);

    const filtered = useMemo(
        () =>
            members.filter((m) =>
                `${m.display} ${m.duties ?? ''} ${m.discord ?? ''}`
                    .toLowerCase()
                    .includes(q.toLowerCase()),
            ),
        [members, q],
    );

    const switchTab = (value: Props['tab']) =>
        router.get(
            `${base}/members`,
            { tab: value === 'members' ? undefined : value },
            { preserveScroll: true, preserveState: true, replace: true },
        );

    return (
        <FamilyShell {...props} title={tr('Учасники')}>
            {declining && props.decline_replies && (
                <DeclineDialog
                    name={declining.display}
                    url={`${base}/members/${declining.id}/decline`}
                    repliesUrl={`${base}/decline-replies`}
                    replies={props.decline_replies}
                    onClose={() => setDeclining(null)}
                />
            )}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
                {can['members.manage'] && (
                    <Segmented
                        className="max-w-full"
                        value={tab}
                        onChange={switchTab}
                        options={[
                            {
                                value: 'members',
                                label: tr('Учасники · {length}', {
                                    length: members.length,
                                }),
                            },
                            {
                                value: 'applications',
                                label: tr('Заявки'),
                                badge: applications.length,
                            },
                        ]}
                    />
                )}
                {tab === 'members' && (
                    <label className="input-glass flex h-10 w-full min-w-0 items-center gap-2 rounded-xl px-3 sm:max-w-xs sm:flex-1">
                        <Search className="size-4 text-white/35" />
                        <input
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            placeholder={tr('Нік, ID або обов’язки')}
                            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none"
                        />
                    </label>
                )}
                {can['ranks.manage'] && (
                    <button
                        type="button"
                        onClick={() => setRanksOpen(true)}
                        className={cn(btnGhost, 'ml-auto')}
                    >
                        <KeyRound className="size-4" /> {tr('Ранги й права')}
                    </button>
                )}
            </div>

            {tab === 'applications' ? (
                <Panel title={tr('Заявки на вступ')} icon={UserCheck}>
                    {applications.length === 0 ? (
                        <Empty
                            icon={UserCheck}
                            text={tr('Нових заявок немає')}
                        />
                    ) : (
                        <div className="space-y-2">
                            {applications.map((a) => (
                                <div
                                    key={a.id}
                                    className="gc-solid-2 flex flex-col gap-3 rounded-2xl p-3 sm:flex-row sm:items-center"
                                >
                                    <div className="flex min-w-0 flex-1 gap-3">
                                        <UserAvatar
                                            user={{
                                                name: a.nickname,
                                                avatar_url: a.avatar_url,
                                            }}
                                            size="md"
                                        />
                                        <div className="min-w-0">
                                            <div className="truncate font-mono text-sm font-semibold text-white">
                                                {a.display}
                                            </div>
                                            <div className="truncate text-xs text-white/40">
                                                {a.username && (
                                                    <a
                                                        href={`/${a.username}`}
                                                        className="hover:underline"
                                                    >
                                                        @{a.username}
                                                    </a>
                                                )}
                                                {a.username ? ' · ' : ''}
                                                {timeAgo(a.applied_at)}
                                            </div>
                                            {a.note && (
                                                <p className="mt-1 text-sm break-words text-white/65">
                                                    {formatText(a.note)}
                                                </p>
                                            )}
                                            {(a.answers ?? []).length > 0 && (
                                                <dl className="mt-2 space-y-1.5 rounded-xl bg-white/[0.04] p-2.5">
                                                    {a.answers!.map((qa) => (
                                                        <div key={qa.question}>
                                                            <dt className="text-xs text-white/45">
                                                                {qa.question}
                                                            </dt>
                                                            <dd className="text-sm break-words text-white/80">
                                                                {formatText(
                                                                    qa.answer,
                                                                )}
                                                            </dd>
                                                        </div>
                                                    ))}
                                                </dl>
                                            )}
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                router.post(
                                                    `${base}/members/${a.id}/accept`,
                                                    {},
                                                    { preserveScroll: true },
                                                )
                                            }
                                            className={cn(
                                                btnSuccess,
                                                'h-9 w-full sm:w-auto',
                                            )}
                                        >
                                            <Check className="size-3.5" />{' '}
                                            {tr('Прийняти')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeclining(a)}
                                            className={cn(
                                                btnDanger,
                                                'h-9 w-full sm:w-auto',
                                            )}
                                        >
                                            <X className="size-3.5" />{' '}
                                            {tr('Відхилити')}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Panel>
            ) : (
                <>
                    {props.deputy && (
                        <DeputyPanel
                            kind="family"
                            id={props.family.id}
                            data={props.deputy}
                            people={props.members
                                .filter(
                                    (m) =>
                                        props.deputy?.current || m.id !== me.id,
                                )
                                .map((m) => ({
                                    id: m.user_id,
                                    name: m.display,
                                }))}
                        />
                    )}
                    {absence && (
                        <AbsencePanel
                            key={absence.max_days}
                            kind="family"
                            id={family.id}
                            data={absence}
                        />
                    )}
                    <Panel padded={false} className="overflow-hidden">
                        {filtered.length === 0 ? (
                            <Empty
                                icon={Users}
                                text={tr('Нікого не знайдено')}
                            />
                        ) : (
                            <ul className="divide-y divide-white/[0.05]">
                                {filtered.map((m) => (
                                    <li
                                        key={m.id}
                                        className="flex flex-wrap items-center gap-2.5 px-3 py-2.5 sm:flex-nowrap"
                                    >
                                        <UserAvatar
                                            user={{
                                                name: m.nickname,
                                                avatar_url: m.avatar_url,
                                                is_online: m.is_online,
                                            }}
                                            size="md"
                                            showOnline
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-mono text-sm font-semibold text-white">
                                                    {m.display}
                                                </span>
                                                {m.is_owner && (
                                                    <Crown className="size-4 text-amber-400" />
                                                )}
                                                <RankBadge
                                                    rank={m.rank}
                                                    title={m.rank_title}
                                                />
                                                {m.newbie && (
                                                    <span
                                                        className="inline-flex items-center gap-1 rounded-chip bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-400"
                                                        title={tr(
                                                            'Новачок: досвід до авторангу',
                                                        )}
                                                    >
                                                        <Sprout
                                                            className="size-3"
                                                            aria-hidden
                                                        />
                                                        {tr('{xp}/{need} XP', {
                                                            xp: m.newbie.xp,
                                                            need: m.newbie
                                                                .need_xp,
                                                        })}
                                                    </span>
                                                )}
                                                {m.probation && (
                                                    <ProbationBadge
                                                        data={m.probation}
                                                    />
                                                )}
                                                {m.absence && (
                                                    <AbsenceBadge
                                                        data={m.absence}
                                                    />
                                                )}
                                                {m.mentees > 0 && (
                                                    <span
                                                        className="inline-flex items-center gap-1 rounded-chip bg-[var(--gc-accent)]/15 px-2 py-0.5 text-xs text-[var(--gc-accent)]"
                                                        title={tr(
                                                            'Наставник: довів новачків до рангу — {n}',
                                                            { n: m.mentees },
                                                        )}
                                                    >
                                                        <GraduationCap
                                                            className="size-3"
                                                            aria-hidden
                                                        />
                                                        {tr('Наставник')}
                                                        {m.mentees > 1 &&
                                                            ` ×${m.mentees}`}
                                                    </span>
                                                )}
                                                {m.warns > 0 && (
                                                    <span
                                                        className="inline-flex items-center gap-1 rounded-chip bg-red-500/10 px-2 py-0.5 text-xs text-red-400"
                                                        title={tr(
                                                            'Попередження',
                                                        )}
                                                    >
                                                        <TriangleAlert
                                                            className="size-3"
                                                            aria-hidden
                                                        />
                                                        {m.warns}/{warn_limit}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="mt-0.5 truncate text-xs text-white/40">
                                                {m.duties && (
                                                    <span className="text-[#c4b5fd]">
                                                        {m.duties} ·{' '}
                                                    </span>
                                                )}
                                                {m.discord && (
                                                    <span className="text-(--gc-accent)">
                                                        <DiscordIcon className="mr-1 inline size-3 align-[-1px]" />
                                                        {m.discord} ·{' '}
                                                    </span>
                                                )}
                                                {m.mentor_id &&
                                                    mentorName(m.mentor_id) && (
                                                        <span className="text-emerald-400/80">
                                                            {tr(
                                                                'наставник {name}',
                                                                {
                                                                    name: mentorName(
                                                                        m.mentor_id,
                                                                    ),
                                                                },
                                                            )}{' '}
                                                            ·{' '}
                                                        </span>
                                                    )}
                                                {m.is_online
                                                    ? tr('онлайн')
                                                    : lastSeen(
                                                          m.last_seen_at,
                                                          m.gender,
                                                      )}
                                                {m.joined_at &&
                                                    tr(' · у сім’ї {replace}', {
                                                        replace: timeAgo(
                                                            m.joined_at,
                                                        ).replace(' тому', ''),
                                                    })}
                                            </div>
                                        </div>
                                        {can['members.manage'] &&
                                            m.id !== me.id &&
                                            !m.is_online &&
                                            m.away && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        router.post(
                                                            `${base}/members/${m.id}/nudge`,
                                                            {},
                                                            {
                                                                preserveScroll: true,
                                                            },
                                                        )
                                                    }
                                                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-amber-300/10 px-3 text-xs font-medium text-amber-400 hover:bg-amber-300/20"
                                                    title={tr(
                                                        'Давно не заходив — надіслати нагадування',
                                                    )}
                                                >
                                                    <BellRing className="size-3.5" />
                                                    {tr('Нагадати')}
                                                </button>
                                            )}
                                        {m.balance !== null && (
                                            <span
                                                className={cn(
                                                    'text-sm font-semibold whitespace-nowrap',
                                                    m.balance < 0
                                                        ? 'text-red-400'
                                                        : 'text-emerald-400',
                                                )}
                                            >
                                                {uah(m.balance)}
                                            </span>
                                        )}
                                        {(m.manageable ||
                                            (can.owner && m.id !== me.id) ||
                                            (m.id === me.id &&
                                                (can['ranks.manage'] ||
                                                    can[
                                                        'members.manage'
                                                    ]))) && (
                                            <button
                                                type="button"
                                                onClick={() => setEditing(m)}
                                                className="flex size-9 items-center justify-center rounded-xl text-white/50 hover:bg-[var(--gc-l3)] hover:text-white"
                                                aria-label={tr('Керувати')}
                                            >
                                                <Settings2 className="size-4" />
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                </>
            )}

            {editing && (
                <MemberDialog
                    key={editing.id}
                    base={base}
                    member={editing}
                    members={members}
                    meRank={me.rank}
                    isSelf={editing.id === me.id}
                    can={can}
                    titles={family.rank_titles}
                    onClose={() => setEditing(null)}
                />
            )}
            {ranksOpen && (
                <RanksDialog
                    action={`${base}/ranks`}
                    titles={family.rank_titles}
                    permissions={permissions}
                    voiceRooms={voice_rooms}
                    matrix={matrix}
                    maxRank={can.owner ? 9 : me.rank - 1}
                    onClose={() => setRanksOpen(false)}
                />
            )}
        </FamilyShell>
    );
}

function MemberDialog({
    base,
    member,
    members,
    meRank,
    isSelf,
    can,
    titles,
    onClose,
}: {
    base: string;
    member: Member;
    members: Member[];
    meRank: number;
    isSelf: boolean;
    can: FamilyShellProps['can'];
    titles: Record<string, string>;
    onClose: () => void;
}) {
    const form = useForm({
        rank: member.rank,
        duties: member.duties ?? '',
        rp_nickname: member.nickname,
        static_id: member.static_id,
    });
    const [kickReason, setKickReason] = useState('');
    const maxRank = Math.min(9, can.owner ? 9 : meRank - 1);
    const manage = member.manageable;
    const url = `${base}/members/${member.id}`;

    const save = (fields: (keyof typeof form.data)[]) => {
        form.transform(
            (d) =>
                Object.fromEntries(
                    fields.map((f) => [f, d[f]]),
                ) as typeof form.data,
        );
        form.patch(url, { preserveScroll: true, onSuccess: onClose });
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={member.display}
            description={tr('Ранг {rank} · {v}', {
                rank: member.rank,
                v: member.rank_title ?? '',
            })}
            wide
        >
            {can['audit.view'] && (
                <button
                    type="button"
                    onClick={() =>
                        router.visit(`${base}/audit?member=${member.id}`)
                    }
                    className={cn(btnGhost, 'mb-3 h-9 px-3 text-sm')}
                >
                    <ScrollText className="size-4" />
                    {tr('Журнал дій учасника')}
                </button>
            )}
            {manage && !member.is_owner && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                    <Field label={tr('Ранг')} error={form.errors.rank}>
                        <select
                            value={form.data.rank}
                            onChange={(e) =>
                                form.setData('rank', Number(e.target.value))
                            }
                            className={cn(selectClass, 'h-11 w-full')}
                        >
                            {Array.from(
                                { length: maxRank },
                                (_, i) => i + 1,
                            ).map((r) => (
                                <option key={r} value={r}>
                                    {r} — {titles[r]}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <div className="flex items-end">
                        <button
                            type="button"
                            onClick={() => save(['rank'])}
                            className={cn(btnPrimary, 'h-11')}
                        >
                            {tr('Змінити ранг')}
                        </button>
                    </div>
                </div>
            )}

            {member.rank === 9 &&
                (manage || (isSelf && can['ranks.manage'])) && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                        <Field
                            label={tr('Обов’язки')}
                            hint={tr(
                                'Напр. «Казначей», «Відповідальний за склад»',
                            )}
                            error={form.errors.duties}
                        >
                            <input
                                value={form.data.duties}
                                onChange={(e) =>
                                    form.setData('duties', e.target.value)
                                }
                                maxLength={160}
                                className={inputClass}
                            />
                        </Field>
                        <div className="flex items-end">
                            <button
                                type="button"
                                onClick={() => save(['duties'])}
                                className={cn(btnGhost, 'h-11')}
                            >
                                {tr('Зберегти')}
                            </button>
                        </div>
                    </div>
                )}

            {can['members.manage'] && (manage || isSelf) && (
                <div className="gc-solid-2 grid grid-cols-1 gap-3 rounded-2xl p-3 sm:grid-cols-[1fr_140px_auto]">
                    <Field label={tr('RP-нік')} error={form.errors.rp_nickname}>
                        <input
                            value={form.data.rp_nickname}
                            onChange={(e) =>
                                form.setData('rp_nickname', e.target.value)
                            }
                            className={cn(inputClass, 'font-mono')}
                        />
                    </Field>
                    <Field label="Static ID" error={form.errors.static_id}>
                        <input
                            value={form.data.static_id}
                            onChange={(e) =>
                                form.setData(
                                    'static_id',
                                    e.target.value.replace(/\D/g, ''),
                                )
                            }
                            className={cn(inputClass, 'font-mono')}
                        />
                    </Field>
                    <div className="flex items-end">
                        <button
                            type="button"
                            onClick={() => save(['rp_nickname', 'static_id'])}
                            className={cn(btnGhost, 'h-11')}
                        >
                            {tr('Оновити')}
                        </button>
                    </div>
                </div>
            )}

            {can['members.manage'] &&
                manage &&
                !member.is_owner &&
                (member.probation || member.newbie) && (
                    <ProbationManage
                        url={url}
                        probation={member.probation}
                        onDone={onClose}
                    />
                )}

            {can['members.manage'] && member.newbie && (
                <div className="gc-solid-2 rounded-2xl p-3">
                    <Field
                        label={tr('Наставник новачка')}
                        hint={tr(
                            'Допомагає освоїтися; коли новачок отримає ранг — наставник отримає бейдж.',
                        )}
                    >
                        <select
                            value={member.mentor_id ?? ''}
                            onChange={(e) =>
                                router.post(
                                    `${url}/mentor`,
                                    {
                                        mentor_id: e.target.value
                                            ? Number(e.target.value)
                                            : null,
                                    },
                                    {
                                        preserveScroll: true,
                                        onSuccess: onClose,
                                    },
                                )
                            }
                            className={cn(selectClass, 'h-11 w-full')}
                        >
                            <option value="">{tr('Без наставника')}</option>
                            {members
                                .filter((m) => !m.newbie && m.id !== member.id)
                                .map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {m.display} — {m.rank_title}
                                    </option>
                                ))}
                        </select>
                    </Field>
                </div>
            )}

            {manage && !member.is_owner && (
                <div className="rounded-2xl bg-red-500/[0.05] p-3">
                    <div className="mb-2 text-sm font-semibold text-red-400">
                        {tr('Виключити з сім’ї')}
                    </div>
                    <div className="flex gap-2">
                        <input
                            value={kickReason}
                            onChange={(e) => setKickReason(e.target.value)}
                            placeholder={tr('Причина (обов’язково)')}
                            className={cn(inputClass, 'h-10')}
                        />
                        <button
                            type="button"
                            disabled={kickReason.trim().length < 3}
                            onClick={() =>
                                router.post(
                                    `${url}/kick`,
                                    { reason: kickReason },
                                    {
                                        preserveScroll: true,
                                        onSuccess: onClose,
                                    },
                                )
                            }
                            className={btnDanger}
                        >
                            {tr('Виключити')}
                        </button>
                    </div>
                </div>
            )}

            {can.owner && !isSelf && (
                <button
                    type="button"
                    onClick={() =>
                        confirm(
                            tr(
                                'Запропонувати лідерство {name}? Лідер зміниться, лише коли людина погодиться.',
                                { name: member.display },
                            ),
                        ) &&
                        router.post(
                            `${url}/transfer`,
                            {},
                            { preserveScroll: true, onSuccess: onClose },
                        )
                    }
                    className={cn(btnGhost, 'w-full text-amber-400')}
                >
                    <Crown className="size-4" /> {tr('Передати лідерство')}
                </button>
            )}
        </Modal>
    );
}

function RanksDialog({
    action,
    titles,
    permissions,
    voiceRooms,
    matrix,
    maxRank,
    onClose,
}: {
    action: string;
    titles: Record<string, string>;
    permissions: Record<string, string>;
    voiceRooms: Record<string, string>;
    matrix: Record<string, number[]>;
    maxRank: number;
    onClose: () => void;
}) {
    const form = useForm({
        titles: Array.from({ length: 10 }, (_, i) => titles[i + 1] ?? ''),
        matrix,
    });
    const ranks = Array.from({ length: 9 }, (_, i) => i + 1);
    const templates = RANK_TEMPLATES();

    const row = (perm: string, label: string) => (
        <tr key={perm}>
            <td className="py-2 pr-2 text-white/70">{label}</td>
            {ranks.map((r) => {
                const on = (form.data.matrix[perm] ?? []).includes(r);
                const locked = r > maxRank;

                return (
                    <td key={r} className="text-center">
                        <button
                            type="button"
                            disabled={locked}
                            onClick={() => toggle(perm, r)}
                            className={cn(
                                'size-6 rounded-md transition disabled:cursor-not-allowed',
                                on
                                    ? 'bg-[var(--gc-accent-strong)] text-white'
                                    : 'gc-solid-2 hover:bg-white/10',
                                locked && 'opacity-30',
                            )}
                            aria-label={tr('{label}: ранг {r}', { label, r })}
                        >
                            {on && <Check className="mx-auto size-3.5" />}
                        </button>
                    </td>
                );
            })}
        </tr>
    );

    const toggle = (perm: string, rank: number) => {
        const current = form.data.matrix[perm] ?? [];
        form.setData('matrix', {
            ...form.data.matrix,
            [perm]: current.includes(rank)
                ? current.filter((r) => r !== rank)
                : [...current, rank].sort((a, b) => a - b),
        });
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={tr('Ранги й права')}
            description={tr(
                'Лідер (ранг 10) має всі права. Видати право рангу, вищому за ваш, неможливо.',
            )}
            wide
            footer={
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        className={btnGhost}
                    >
                        {tr('Скасувати')}
                    </button>
                    <button
                        type="button"
                        disabled={form.processing}
                        onClick={() =>
                            form.put(action, {
                                preserveScroll: true,
                                onSuccess: onClose,
                            })
                        }
                        className={btnPrimary}
                    >
                        {tr('Зберегти')}
                    </button>
                </>
            }
        >
            <div className="mb-3">
                <FamilyAiHelper<{ ranks: Record<string, string> }>
                    url={`/f/${action.split('/')[2] ?? ''}/ai/ranks`}
                    field="style"
                    label={tr('Назви рангів у вашому стилі')}
                    placeholder={tr(
                        'Напр.: італійська мафія 30-х, військова частина, кіберпанк-банда',
                    )}
                    button={tr('Придумати')}
                    onResult={(r) =>
                        form.setData(
                            'titles',
                            Array.from(
                                { length: 10 },
                                (_, i) =>
                                    r.ranks[String(i + 1)] ??
                                    form.data.titles[i],
                            ),
                        )
                    }
                />
            </div>
            <label className="mb-3 flex flex-wrap items-center gap-2 text-sm text-white/60">
                {tr('Шаблон назв:')}
                <select
                    defaultValue=""
                    onChange={(e) => {
                        const picked = templates.find(
                            (t) => t.key === e.target.value,
                        );
                        if (picked) {
                            form.setData('titles', [...picked.titles]);
                        }
                    }}
                    className={cn(selectClass, 'h-9')}
                >
                    <option value="">{tr('Обрати…')}</option>
                    {templates.map((t) => (
                        <option key={t.key} value={t.key}>
                            {t.label}
                        </option>
                    ))}
                </select>
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {form.data.titles.map((t, i) => (
                    <label key={i} className="block">
                        <span className="mb-1 block text-xs text-white/45">
                            {tr('Ранг')} {i + 1}
                        </span>
                        <input
                            value={t}
                            maxLength={24}
                            onChange={(e) =>
                                form.setData(
                                    'titles',
                                    form.data.titles.map((x, j) =>
                                        j === i ? e.target.value : x,
                                    ),
                                )
                            }
                            className={cn(inputClass, 'h-9 text-xs')}
                        />
                    </label>
                ))}
            </div>

            <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-xs">
                    <thead>
                        <tr className="text-white/40">
                            <th className="py-2 text-left font-medium">
                                {tr('Право')}
                            </th>
                            {ranks.map((r) => (
                                <th key={r} className="w-9 py-2 font-medium">
                                    {r}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                        {Object.entries(permissions).map(([perm, label]) =>
                            row(perm, label),
                        )}
                        {Object.keys(voiceRooms).length > 0 && (
                            <tr>
                                <td
                                    colSpan={10}
                                    className="pt-4 pb-1 text-xs font-semibold text-white/45"
                                >
                                    {tr('Голосові кімнати — хто може заходити')}
                                </td>
                            </tr>
                        )}
                        {Object.entries(voiceRooms).map(([perm, label]) =>
                            row(perm, label),
                        )}
                    </tbody>
                </table>
            </div>
        </Modal>
    );
}

/** Готові назви десяти рангів: обираєте шаблон, далі можна підправити окремі назви. */
function RANK_TEMPLATES(): { key: string; label: string; titles: string[] }[] {
    return [
        {
            key: 'family',
            label: tr('Сім’я (типовий)'),
            titles: [
                tr('Новачок'),
                tr('Учасник'),
                tr('Боєць'),
                tr('Досвідчений'),
                tr('Ветеран'),
                tr('Старший'),
                tr('Офіцер'),
                tr('Капітан'),
                tr('Заступник'),
                tr('Лідер'),
            ],
        },
        {
            key: 'mafia',
            label: tr('Мафія'),
            titles: [
                tr('Аутсайдер'),
                tr('Партнер'),
                tr('Солдат'),
                tr('Бригадир'),
                tr('Капо'),
                tr('Старший капо'),
                tr('Радник'),
                tr('Консильєрі'),
                tr('Андербос'),
                tr('Дон'),
            ],
        },
        {
            key: 'army',
            label: tr('Армія'),
            titles: [
                tr('Рекрут'),
                tr('Рядовий'),
                tr('Єфрейтор'),
                tr('Сержант'),
                tr('Старшина'),
                tr('Лейтенант'),
                tr('Капітан'),
                tr('Майор'),
                tr('Полковник'),
                tr('Генерал'),
            ],
        },
        {
            key: 'gang',
            label: tr('Банда'),
            titles: [
                tr('Новенький'),
                tr('Свій'),
                tr('Боєць'),
                tr('Бувалий'),
                tr('Ветеран'),
                tr('Правиця'),
                tr('Наглядач'),
                tr('Авторитет'),
                tr('Права рука'),
                tr('Бос'),
            ],
        },
        {
            key: 'business',
            label: tr('Бізнес'),
            titles: [
                tr('Стажист'),
                tr('Співробітник'),
                tr('Спеціаліст'),
                tr('Старший спеціаліст'),
                tr('Тімлід'),
                tr('Менеджер'),
                tr('Керівник відділу'),
                tr('Директор'),
                tr('Віцепрезидент'),
                tr('Президент'),
            ],
        },
    ];
}
