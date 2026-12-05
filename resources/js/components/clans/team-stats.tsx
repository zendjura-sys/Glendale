import { BarChart3, Download, FileText, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { initials } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Player = {
    member_id: number;
    user: {
        id: number;
        name: string;
        username: string;
        avatar_url: string | null;
    };
    role: string | null;
    role_label: string | null;
    steam: boolean;
    nickname: string | null;
    level: number | null;
    elo: number | null;
    rank: string | null;
    url: string | null;
    games: number;
    wins: number;
    win_rate: number;
    kd: number;
};

type Row = {
    name: string;
    games: number;
    wins: number;
    win_rate: number;
    kd: number;
};

type TeamStats = {
    game: 'cs2' | 'dota';
    roles: Record<string, string>;
    players: Player[];
    maps: Row[];
    by_role: {
        role: string;
        label: string;
        players: number;
        games: number;
        win_rate: number;
        kd: number;
    }[];
    team: {
        players: number;
        linked: number;
        games: number;
        win_rate: number;
        kd: number;
    };
    can_manage: boolean;
    me: number | null;
    report_url: string;
    csv_url: string;
};

const rate = (v: number) => (v >= 50 ? 'text-emerald-300' : 'text-red-300');

/**
 * Статистика кіберкоманди: склад із ролями, порівняння за мапами (героями) й ролями,
 * звіт для тренера (друк у PDF) і CSV.
 */
export function ClanTeamStatsPanel({ slug }: { slug: string }) {
    const [data, setData] = useState<TeamStats | null>(null);
    const [error, setError] = useState<string | null>(null);
    const load = useCallback(() => {
        api<TeamStats>('GET', `/clans/${slug}/team-stats`)
            .then(setData)
            .catch((e: Error) => setError(e.message));
    }, [slug]);
    useEffect(load, [load]);

    const setRole = (member: number, role: string) =>
        api('POST', `/clans/${slug}/team-stats/members/${member}/role`, {
            role: role || null,
        })
            .then(load)
            .catch((e: Error) => setError(e.message));

    if (data === null) {
        return (
            <section className="gc-solid grid place-items-center rounded-2xl p-8 text-sm text-white/55">
                {error ?? (
                    <span className="inline-flex items-center gap-2">
                        <Loader2 className="size-4 animate-spin" />
                        {tr('Збираємо матчі складу…')}
                    </span>
                )}
            </section>
        );
    }

    const cs = data.game === 'cs2';
    const kdLabel = cs ? 'K/D' : 'KDA';

    return (
        <div className="space-y-3.5">
            <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                    <BarChart3 className="size-4 text-sky-400" />
                    <h2 className="flex-1 font-display text-base font-semibold text-white">
                        {cs
                            ? tr('Статистика команди · CS2 (Faceit)')
                            : tr('Статистика команди · Dota 2')}
                    </h2>
                    <a
                        href={data.report_url}
                        target="_blank"
                        rel="noopener"
                        className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold"
                    >
                        <FileText className="size-4" />
                        {tr('PDF для тренера')}
                    </a>
                    <a
                        href={data.csv_url}
                        className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/75 hover:text-white"
                    >
                        <Download className="size-4" />
                        CSV
                    </a>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                        [
                            [
                                `${data.team.linked}/${data.team.players}`,
                                tr('гравців з даними'),
                            ],
                            [String(data.team.games), tr('матчів у вибірці')],
                            [`${data.team.win_rate}%`, tr('перемог')],
                            [data.team.kd.toFixed(2), kdLabel],
                        ] as const
                    ).map(([value, label]) => (
                        <div
                            key={label}
                            className="gc-solid-2 rounded-xl px-3 py-2"
                        >
                            <span className="block font-display text-xl font-semibold text-white tabular-nums">
                                {value}
                            </span>
                            <span className="text-[11px] text-white/45">
                                {label}
                            </span>
                        </div>
                    ))}
                </div>
                {data.team.linked < data.team.players && (
                    <p className="mt-2 text-xs text-white/45">
                        {tr(
                            'Без даних — гравці, які не прив’язали Steam у налаштуваннях профілю.',
                        )}
                    </p>
                )}
            </section>

            <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                <h3 className="mb-2 font-display text-sm font-semibold text-white">
                    {tr('Склад')}
                </h3>
                <ul className="space-y-1.5">
                    {data.players.map((p) => {
                        const editable =
                            data.can_manage || data.me === p.member_id;
                        return (
                            <li
                                key={p.member_id}
                                className="gc-solid-2 flex flex-wrap items-center gap-3 rounded-xl px-3 py-2"
                            >
                                {p.user.avatar_url ? (
                                    <img
                                        src={p.user.avatar_url}
                                        alt=""
                                        className="size-8 rounded-full object-cover"
                                    />
                                ) : (
                                    <span className="grid size-8 place-items-center rounded-full bg-white/10 text-xs font-semibold text-white/75">
                                        {initials(p.user.name)}
                                    </span>
                                )}
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium text-white">
                                        {p.user.name}
                                    </span>
                                    <span className="block truncate text-[11px] text-white/45">
                                        {!p.steam
                                            ? tr('Steam не прив’язано')
                                            : p.nickname === null
                                              ? tr('немає даних')
                                              : cs
                                                ? tr(
                                                      '{nick} · рівень {level} · {elo} ELO',
                                                      {
                                                          nick: p.nickname,
                                                          level: p.level ?? 0,
                                                          elo: p.elo ?? 0,
                                                      },
                                                  )
                                                : [p.nickname, p.rank]
                                                      .filter(Boolean)
                                                      .join(' · ')}
                                    </span>
                                </span>
                                {editable ? (
                                    <select
                                        value={p.role ?? ''}
                                        aria-label={tr('Роль у команді')}
                                        onChange={(e) =>
                                            setRole(p.member_id, e.target.value)
                                        }
                                        className="input-glass h-8 rounded-control px-2 text-xs text-white"
                                    >
                                        <option value="">
                                            {tr('Без ролі')}
                                        </option>
                                        {Object.entries(data.roles).map(
                                            ([key, label]) => (
                                                <option key={key} value={key}>
                                                    {label}
                                                </option>
                                            ),
                                        )}
                                    </select>
                                ) : (
                                    p.role_label && (
                                        <span className="rounded-chip bg-white/5 px-2 py-0.5 text-xs text-white/70">
                                            {p.role_label}
                                        </span>
                                    )
                                )}
                                <span className="w-24 text-right text-xs text-white/55 tabular-nums">
                                    {p.games > 0 ? (
                                        <>
                                            <span className={rate(p.win_rate)}>
                                                {p.win_rate}%
                                            </span>{' '}
                                            · {kdLabel} {p.kd.toFixed(2)}
                                        </>
                                    ) : (
                                        '—'
                                    )}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            </section>

            <div className="grid gap-3.5 md:grid-cols-2">
                <StatTable
                    title={cs ? tr('Мапи') : tr('Герої')}
                    empty={tr('Ще немає матчів зі статистикою.')}
                    head={[
                        cs ? tr('Мапа') : tr('Герой'),
                        tr('Матчів'),
                        tr('Перемог'),
                        kdLabel,
                    ]}
                    rows={data.maps.map((m) => [
                        m.name,
                        m.games,
                        m.win_rate,
                        m.kd,
                    ])}
                />
                <StatTable
                    title={tr('Ролі')}
                    empty={tr(
                        'Призначте гравцям ролі — і тут з’явиться порівняння.',
                    )}
                    head={[tr('Роль'), tr('Матчів'), tr('Перемог'), kdLabel]}
                    rows={data.by_role.map((r) => [
                        `${r.label} · ${r.players}`,
                        r.games,
                        r.win_rate,
                        r.kd,
                    ])}
                />
            </div>
        </div>
    );
}

function StatTable({
    title,
    head,
    rows,
    empty,
}: {
    title: string;
    head: string[];
    rows: [string, number, number, number][];
    empty: string;
}) {
    return (
        <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
            <h3 className="mb-2 font-display text-sm font-semibold text-white">
                {title}
            </h3>
            {rows.length === 0 ? (
                <p className="text-sm text-white/50">{empty}</p>
            ) : (
                <table className="w-full text-sm tabular-nums">
                    <thead>
                        <tr className="text-left text-[11px] text-white/45">
                            {head.map((h, i) => (
                                <th
                                    key={h}
                                    className={cn(
                                        'pb-1.5 font-medium',
                                        i > 0 && 'text-right',
                                    )}
                                >
                                    {h}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map(([name, games, winRate, kd]) => (
                            <tr key={name} className="border-t border-white/5">
                                <td className="py-1.5 text-white">{name}</td>
                                <td className="py-1.5 text-right text-white/70">
                                    {games}
                                </td>
                                <td
                                    className={cn(
                                        'py-1.5 text-right',
                                        rate(winRate),
                                    )}
                                >
                                    {winRate}%
                                </td>
                                <td className="py-1.5 text-right text-white/70">
                                    {kd.toFixed(2)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </section>
    );
}
