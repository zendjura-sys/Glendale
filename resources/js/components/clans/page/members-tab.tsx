import { DeputyPanel } from '@/components/gc/deputy';
import type { DeputyData } from '@/components/gc/deputy';
import { AbsenceBadge, AbsencePanel } from '@/components/gc/absence';
import type { AbsencePanelData } from '@/components/gc/absence';
import { formatText } from '@/components/gc/inline-format';

import { router } from '@inertiajs/react';
import { useState } from 'react';
import { BellRing, Crown, UserPlus, Users } from 'lucide-react';

import { DeclineDialog } from '@/components/gc/decline-dialog';
import type { DeclineReplies } from '@/components/gc/decline-dialog';
import { UserAvatar } from '@/components/gc/user-avatar';

import { tr } from '@/lib/i18n';

import { Card, btn, ghost, post } from '@/components/clans/page/shared';
import type { Member, Props } from '@/components/clans/page/shared';

export function MembersTab({
    base,
    me,
    members,
    applications,
    declineReplies,
    rankTitles,
    clanId,
    absence,
    deputy,
}: {
    base: string;
    clanId: number;
    absence?: AbsencePanelData | null;
    deputy?: DeputyData | null;
    me: Props['me'];
    members: Member[];
    applications: Member[];
    declineReplies: DeclineReplies | null;
    rankTitles: Record<number, string>;
}) {
    const manage = !!me?.can['members.manage'];
    const act = (m: Member, action: string, rank?: number) =>
        post(`${base}/members/${m.id}`, { action, ...(rank ? { rank } : {}) });

    const [declining, setDeclining] = useState<Member | null>(null);

    return (
        <>
            {declining && declineReplies && (
                <DeclineDialog
                    name={declining.user?.name ?? ''}
                    url={`${base}/members/${declining.id}`}
                    repliesUrl={`${base}/decline-replies`}
                    replies={declineReplies}
                    extra={{ action: 'decline' }}
                    onClose={() => setDeclining(null)}
                />
            )}
            {deputy && (
                <DeputyPanel
                    kind="clan"
                    id={clanId}
                    data={deputy}
                    people={members
                        .filter(
                            (m) => m.user && (deputy.current || !m.is_owner),
                        )
                        .map((m) => ({
                            id: m.user!.id,
                            name: m.user!.name,
                        }))}
                />
            )}
            {absence && (
                <AbsencePanel
                    key={absence.max_days}
                    kind="clan"
                    id={clanId}
                    data={absence}
                />
            )}
            {manage && applications.length > 0 && (
                <Card
                    title={tr('Заявки ({length})', {
                        length: applications.length,
                    })}
                    icon={UserPlus}
                >
                    {applications.map((m) => (
                        <div
                            key={m.id}
                            className="flex flex-wrap items-center gap-3 py-2"
                        >
                            {m.user && <UserAvatar user={m.user} size="sm" />}
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm text-white">
                                    {m.user?.name}
                                </span>
                                {m.note && (
                                    <span className="block text-xs text-white/50">
                                        {formatText(m.note)}
                                    </span>
                                )}
                                {m.answers && m.answers.length > 0 && (
                                    <span className="block text-xs text-white/45">
                                        {m.answers.join(' · ')}
                                    </span>
                                )}
                            </span>
                            <button
                                type="button"
                                onClick={() => act(m, 'accept')}
                                className={btn}
                            >
                                {tr('Прийняти')}
                            </button>
                            <button
                                type="button"
                                onClick={() => setDeclining(m)}
                                className={ghost}
                            >
                                {tr('Відхилити')}
                            </button>
                        </div>
                    ))}
                </Card>
            )}
            <Card
                title={tr('Склад ({length})', { length: members.length })}
                icon={Users}
            >
                {members.map((m) => {
                    const canTouch =
                        manage &&
                        !m.is_owner &&
                        me &&
                        m.id !== me.id &&
                        (me.is_owner || me.rank > m.rank);

                    return (
                        <div
                            key={m.id}
                            className="flex flex-wrap items-center gap-3 py-2 last:border-0"
                        >
                            {m.user && <UserAvatar user={m.user} size="sm" />}
                            <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5 text-sm text-white">
                                    {m.nickname || m.user?.name}{' '}
                                    {m.is_owner && (
                                        <Crown className="size-3.5 text-amber-300" />
                                    )}
                                </span>
                                <span className="block text-xs text-white/50">
                                    {m.rank_title}
                                    {m.away && ` · ${tr('давно не заходив')}`}
                                </span>
                                {m.absence && <AbsenceBadge data={m.absence} />}
                            </span>
                            {manage && m.away && me && m.id !== me.id && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.post(
                                            `${base}/members/${m.id}/nudge`,
                                            {},
                                            { preserveScroll: true },
                                        )
                                    }
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-300/10 px-3 text-xs font-medium text-amber-100 hover:bg-amber-300/20"
                                >
                                    <BellRing className="size-3.5" />
                                    {tr('Нагадати')}
                                </button>
                            )}
                            {canTouch && (
                                <>
                                    <select
                                        value={m.rank}
                                        onChange={(e) =>
                                            act(
                                                m,
                                                'rank',
                                                Number(e.target.value),
                                            )
                                        }
                                        className="input-glass h-9 rounded-lg px-2 text-xs text-white"
                                        aria-label={tr('Ранг')}
                                    >
                                        {[1, 2, 3, 4]
                                            .filter(
                                                (r) =>
                                                    me.is_owner || r < me.rank,
                                            )
                                            .map((r) => (
                                                <option key={r} value={r}>
                                                    {rankTitles[r]}
                                                </option>
                                            ))}
                                    </select>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            confirm(
                                                tr('Виключити {name}?', {
                                                    name: m.user?.name,
                                                }),
                                            ) && act(m, 'kick')
                                        }
                                        className="text-xs text-red-400 hover:underline"
                                    >
                                        {tr('Виключити')}
                                    </button>
                                </>
                            )}
                            {me?.is_owner && !m.is_owner && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        confirm(
                                            tr(
                                                'Запропонувати лідерство {name}? Лідер зміниться, лише коли людина погодиться.',
                                                {
                                                    name: m.user?.name,
                                                },
                                            ),
                                        ) && act(m, 'transfer')
                                    }
                                    className="text-xs text-amber-200 hover:underline"
                                >
                                    {tr('Зробити лідером')}
                                </button>
                            )}
                        </div>
                    );
                })}
            </Card>
        </>
    );
}
