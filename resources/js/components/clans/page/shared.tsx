import type { Declined, DeclineReplies } from '@/components/gc/decline-dialog';
import type { DeputyData } from '@/components/gc/deputy';
import type { AbsencePanelData, AbsenceState } from '@/components/gc/absence';
import type { DonationJar } from '@/components/gc/donation-jar';
import type { LeadershipState } from '@/components/leader/leadership-card';
import type { ClanLeagueState } from '@/components/clans/league';
import type { ClanShift } from '@/components/clans/shifts-tab';

import { router } from '@inertiajs/react';
import { Users } from 'lucide-react';

import type { Pack } from '@/components/billing/pack-plus';

import type { ReactNode } from 'react';

import type { ClanCard, UserCard } from '@/types';

import type { ScrimBoard } from '@/components/clans/scrims';

import { LOCALE } from '@/lib/i18n';

export type Member = {
    id: number;
    user: UserCard | null;
    nickname: string | null;
    rank: number;
    rank_title: string;
    is_owner: boolean;
    contributed: number;
    note: string | null;
    answers?: string[];
    joined_at: string | null;
    applied_at: string;
    events?: number;
    away?: boolean;
    absence?: AbsenceState | null;
};

export type Mvp = {
    month: string;
    winner: { user: UserCard; votes: number; month: string } | null;
    leaders: { user: UserCard; votes: number }[];
    my_vote: number | null;
};

export type Props = {
    absence?: AbsencePanelData | null;
    deputy?: DeputyData | null;
    plus_pack?: Pack | null;
    mvp?: Mvp | null;
    /** Ліга кланів (null — плагін вимкнено або сезону ще немає). */
    league?: ClanLeagueState | null;
    /** Вкладка «Статистика» кіберкоманди (CS2, Dota 2). */
    team_stats?: boolean;
    raids?: boolean;
    /** Стежити за командою (null — функцію вимкнено). */
    follow?: { on: boolean; count: number } | null;
    clan: ClanCard & {
        description: string | null;
        rules: string | null;
        features: string[];
        options?: Record<string, boolean | number>;
        currency: string;
        treasury: number | null;
        owner: UserCard | null;
        rank_titles: Record<number, string>;
        conversation_id: number | null;
        created_at: string | null;
        questions: string[];
    };
    me: (Member & { can: Record<string, boolean> }) | null;
    leadership?: LeadershipState | null;
    /** Банка Monobank клану (відкладений проп). */
    donation?: DonationJar | null;
    jar?: { url: string | null; note: string | null } | null;
    application: { applied_at: string } | null;
    /** Відмова в попередній заявці: причина й коли можна знову. */
    declined: Declined | null;
    decline_replies: DeclineReplies | null;
    features: Record<string, { label: string; text: string }>;
    can_staff_delete?: boolean;
    join_modes: Record<string, string>;
    members: Member[];
    applications: Member[];
    news: {
        id: number;
        title: string;
        body: string;
        is_pinned: boolean;
        user: UserCard | null;
        created_at: string;
        mine: boolean;
    }[];
    shifts?: ClanShift[];
    events: {
        id: number;
        title: string;
        description: string | null;
        starts_at: string;
        going_count: number;
        going: boolean;
        repeat: string | null;
        cover_url: string | null;
        ics_url: string;
        bracket: {
            teams: string[];
            semi: [number | null, number | null][];
            final: [number | null, number | null];
        } | null;
    }[];
    contributions: {
        id: number;
        amount: number;
        comment: string | null;
        status: 'pending' | 'approved' | 'rejected';
        user: UserCard | null;
        created_at: string;
    }[];
    rating: Member[];
    permissions: {
        labels: Record<string, string>;
        matrix: Record<string, number[]>;
    } | null;
    settings: {
        name: string;
        tag: string;
        description: string | null;
        rules: string | null;
        join_mode: string;
        is_recruiting: boolean;
        currency: string;
        questions: string[];
    } | null;
    logs: {
        id: number;
        text: string;
        actor: string | null;
        created_at: string;
    }[];
    allies: { name: string; slug: string }[];
    alliance_requests: { id: number; name: string; slug: string }[];
    /** Скріми з іншими кланами; null — функцію вимкнено. */
    scrims: ScrimBoard | null;
};

export const input =
    'input-glass h-10 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/30 focus:outline-none';

export const area =
    'input-glass w-full rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none';

export const btn =
    'btn-glow inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';

export const ghost =
    'gc-solid inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3.5 text-sm text-white/75 hover:text-white';

export const num = (n: number) => new Intl.NumberFormat(LOCALE).format(n);

export function Card({
    title,
    icon: Icon,
    actions,
    children,
}: {
    title: string;
    icon: typeof Users;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
            <div className="mb-3 flex items-center gap-2">
                <Icon className="size-4 text-sky-400" />
                <h2 className="flex-1 font-display text-base font-semibold text-white">
                    {title}
                </h2>
                {actions}
            </div>
            {children}
        </section>
    );
}

export const post = (url: string, data: Record<string, unknown> = {}) =>
    router.post(url, data as never, { preserveScroll: true });
