import type { Scrim } from '@/components/clans/scrims';
import type { FamilyDaily } from '@/components/families/daily-tasks';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Rally } from '@/lib/rally';
import type { MarkKind } from '@/components/families/map-stage';
import type { UserCard } from '@/types';

/**
 * «Зараз»: живі плитки — голосова кімната з друзями, трансляція друга, найближча подія сім’ї.
 * Немає нічого живого — секції немає.
 */
export type NowData = {
    shifts: {
        id: number;
        title: string;
        family: string;
        live: boolean;
        starts_at: string;
        ends_at: string;
        foreman: string | null;
        mine: boolean;
        swap?: boolean;
        progress: number;
        goal: number | null;
        href: string;
    }[];
    assets?: {
        id: number;
        name: string;
        kind: string;
        family: string;
        taken_at: string | null;
        href: string;
    }[];
    /** Завдання дня сім’ї з серією днів. */
    family_daily?: (FamilyDaily & { family: string; href: string }) | null;
    /** Скріми моїх кланів: сьогодні або чекають на мою відповідь. */
    scrims?: (Scrim & { href: string })[];
    newbie?: {
        xp: number;
        need_xp: number;
        days: number;
        need_days: number;
        auto: boolean;
        to_rank_title: string;
        mentor: { display: string } | null;
        family: string;
        href: string;
    } | null;
    rallies?: Rally[];
    map_marks?: {
        id: number;
        kind: MarkKind;
        kind_label: string;
        title: string;
        family: string;
        author: string | null;
        href: string;
    }[];
    polls?: {
        id: number;
        question: string;
        family: string;
        ends_at: string;
        voted: number;
        eligible: number;
        href: string;
    }[];
    chats: {
        id: number;
        title: string;
        avatar_url: string | null;
        unread: number;
        preview: string | null;
        author: string | null;
        href: string;
        media: {
            kind: 'voice' | 'image';
            url: string;
            duration: number | null;
            width: number | null;
            height: number | null;
        } | null;
    }[];
    /** Живі вікторини в моїх спільнотах (№225). */
    forum_topics?: {
        id: number;
        title: string;
        community: string;
        replies: number;
        href: string;
    }[];
    quizzes?: {
        id: number;
        title: string;
        community: string;
        index: number;
        total: number;
        href: string;
    }[];
    /** Турніри, де я граю: матчі наживо з поточним рахунком. */
    tournament_live?: {
        id: number;
        tournament: { id: number; title: string };
        a: { name: string } | null;
        b: { name: string } | null;
        score: string | null;
        href: string;
    }[];
    /** Матчі команд, за якими стежу: скоро гра чи щойно результат. */
    clan_follow?: {
        id: number;
        status: string;
        home: { display_name: string };
        away: { display_name: string };
        home_score: number | null;
        away_score: number | null;
        scheduled_at: string | null;
        comments: number;
        href: string;
    }[];
    /** Рейди моїх гільдій найближчі дві доби. */
    guild_raids?: {
        id: number;
        title: string;
        starts_at: string;
        roles: Record<string, { slots: number; taken: number; bench: number }>;
        mine: { role: string; slot: string } | null;
        clan: { name: string; slug: string };
        href: string;
    }[];
    /** Паті й гра з друзями: підбір, тренування сьогодні, виклик, гра друзів. */
    party?: {
        play_now: {
            searching: boolean;
            game: { name: string } | null;
            waiting: number;
            party: { href: string; title: string } | null;
        } | null;
        training: {
            title: string;
            time: string;
            streak: number;
        } | null;
        challenge: {
            title: string;
            table: { name: string; score: number; me: boolean }[];
        } | null;
        friends_playing: {
            game: { name: string; slug: string };
            now: number;
            friends: { id: number; name: string }[];
        } | null;
    } | null;
    /** Мої ігри з ПК, у які друзі грають просто зараз. */
    pc_library?: {
        kind: 'pc_library';
        title: string;
        cover: string | null;
        launcher: string;
        friends: { id: number; name: string }[];
        href: string;
    }[];
    /** Мій сервер: що чекає власника; свіжа відповідь на мою петицію; нове «шукаємо сервер». */
    server_hub?: (
        | {
              kind: 'owner';
              server: { name: string; slug: string };
              bugs: number;
              petitions: number;
              chronicle: number;
              whitelist?: number;
              href: string;
          }
        | { kind: 'seek'; title: string; href: string }
        | {
              kind: 'answer';
              title: string;
              status: string;
              server: { name: string; slug: string };
              href: string;
          }
        | {
              kind: 'whitelist';
              title: string;
              status: 'approved' | 'rejected';
              server: { name: string; slug: string };
              href: string;
          }
        | {
              kind: 'uptime';
              up: boolean;
              title: string;
              since: string | null;
              server: { name: string; slug: string };
              href: string;
          }
        | {
              kind: 'quest';
              title: string;
              progress: number;
              target: number;
              xp: number;
              server: { name: string; slug: string };
              href: string;
          }
    )[];
    /** Прогноз на відкритий матч ліги чужих кланів (за XP). */
    predict?: {
        id: number;
        home: { id: number; display_name: string; tag: string };
        away: { id: number; display_name: string; tag: string };
        scheduled_at: string | null;
        votes: number;
        points: number;
        href: string;
    } | null;
    /** Ліга кланів: незіграні матчі моїх кланів. */
    league?: {
        id: number;
        status: 'challenged' | 'accepted' | 'reported' | 'disputed';
        home: { id: number; display_name: string; tag: string };
        away: { id: number; display_name: string; tag: string };
        scheduled_at: string | null;
        my_clan_id: number;
        can_manage: boolean;
        reported_by_clan_id: number | null;
        /** Мій статус у складі на матч: запрошено / буду / не зможу. */
        lineup_status?: 'invited' | 'confirmed' | 'declined' | null;
        href: string;
    }[];
    /** Свіжі досягнення друзів (тиждень). */
    achievements?: {
        user: UserCard;
        key: string;
        title: string;
        icon: string;
        at: string;
    }[];
};

export const hm = (iso: string) =>
    new Date(iso).toLocaleTimeString('uk-UA', {
        hour: '2-digit',
        minute: '2-digit',
    });

/** «Зараз» з усіх розділів (/me/now): зміни сім’ї й обговорення; оновлення раз на хвилину. */
export function useNow() {
    const [data, setData] = useState<NowData | null>(null);
    useEffect(() => {
        const load = () =>
            void api<NowData>('GET', '/me/now')
                .then(setData)
                .catch(() => undefined);
        load();
        const timer = window.setInterval(load, 60_000);
        return () => window.clearInterval(timer);
    }, []);
    return data;
}
