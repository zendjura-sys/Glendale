import { Link } from '@inertiajs/react';
import { Eye, Gamepad2, Swords, Dumbbell, Trophy, Zap } from 'lucide-react';
import { LOCALE, tr } from '@/lib/i18n';
import type { NowData } from '@/components/lobby/use-now';
import type { LiveBlockData } from '@/components/lobby/lobby';

/** Плитки ігор: компанія, бібліотека, рейди, турніри. Порядок у лобі задає порядок тут. */
export function gameTiles(tiles: LiveBlockData[], now: NowData | null) {
    const party = now?.party;
    if (party?.play_now) {
        const p = party.play_now;
        tiles.push({
            key: 'party-play-now',
            category: 'party',
            sub: 'play_now',
            badge: p.party ? tr('Зібрано') : tr('Підбір'),
            tone: 'live',
            node: (
                <Link
                    key="party-play-now"
                    href={p.party?.href ?? '/party'}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Хочу грати зараз')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {p.party ? p.party.title : (p.game?.name ?? '')}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Zap className="size-4" />
                        {p.party
                            ? tr('Приєднатися до голосу')
                            : tr('У черзі: {n}', { n: p.waiting })}
                    </span>
                </Link>
            ),
        });
    }
    if (party?.friends_playing) {
        const f = party.friends_playing;
        tiles.push({
            key: 'party-friends-playing',
            category: 'party',
            sub: 'friends_playing',
            badge: tr('Грають'),
            tone: 'live',
            node: (
                <Link
                    key="party-friends-playing"
                    href="/party/hub#friends"
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Друзі грають, а ви ні')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {f.game.name}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Gamepad2 className="size-4" />
                        {tr('Покликати в паті')} · {f.now}
                    </span>
                </Link>
            ),
        });
    }
    if (party?.training) {
        const t = party.training;
        tiles.push({
            key: 'party-training',
            category: 'party',
            sub: 'trainings',
            badge: tr('Сьогодні'),
            tone: 'accent',
            node: (
                <Link
                    key="party-training"
                    href="/party/hub#trainings"
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Тренування о {time}', { time: t.time })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {t.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Dumbbell className="size-4" />
                        {tr('Відмітитись «Був»')} ·{' '}
                        {tr('серія {n}', { n: t.streak })}
                    </span>
                </Link>
            ),
        });
    }
    if (party?.challenge) {
        const c = party.challenge;
        const me = c.table.findIndex((r) => r.me);
        tiles.push({
            key: 'party-challenge',
            category: 'party',
            sub: 'challenges',
            badge: tr('Виклик'),
            tone: 'accent',
            node: (
                <Link
                    key="party-challenge"
                    href="/party/hub#challenges"
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Виклик між друзями')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {c.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Trophy className="size-4" />
                        {tr('Ви на {n} місці', { n: me + 1 })}
                    </span>
                </Link>
            ),
        });
    }
    for (const game of now?.pc_library ?? []) {
        tiles.push({
            key: `pc-library-${game.title}`,
            category: 'games',
            sub: 'pc_library',
            badge: tr('Грають'),
            tone: 'live',
            node: (
                <Link
                    key={`pc-library-${game.title}`}
                    href={game.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Є у вас на ПК')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {game.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Gamepad2 className="size-4" />
                        {game.friends.length === 1
                            ? tr('{name} зараз у грі', {
                                  name: game.friends[0].name,
                              })
                            : tr('Друзів у грі: {n}', {
                                  n: game.friends.length,
                              })}
                    </span>
                </Link>
            ),
        });
    }
    for (const raid of now?.guild_raids ?? []) {
        const free = Object.values(raid.roles).reduce(
            (sum, r) => sum + Math.max(0, r.slots - r.taken),
            0,
        );
        tiles.push({
            key: `guild-raid-${raid.id}`,
            category: 'clans',
            sub: 'raids',
            badge: raid.mine ? tr('Ви в рейді') : tr('Рейд'),
            tone: raid.mine ? 'accent' : 'live',
            node: (
                <Link
                    key={`guild-raid-${raid.id}`}
                    href={raid.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {raid.clan.name} ·{' '}
                        {new Date(raid.starts_at).toLocaleString(LOCALE, {
                            weekday: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                        })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {raid.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Swords className="size-4" />
                        {raid.mine
                            ? raid.mine.slot === 'main'
                                ? tr('Ви в основі')
                                : tr('Ви в запасі')
                            : free > 0
                              ? tr('Вільних слотів: {n}', { n: free })
                              : tr('Записатися в запас')}
                    </span>
                </Link>
            ),
        });
    }
    for (const match of now?.tournament_live ?? []) {
        tiles.push({
            key: `tournament-live-${match.id}`,
            category: 'events',
            sub: 'live',
            badge: tr('Наживо'),
            tone: 'live',
            node: (
                <Link
                    key={`tournament-live-${match.id}`}
                    href={match.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {match.tournament.title}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {match.a?.name ?? '—'}{' '}
                        <span className="tabular-nums">
                            {match.score ?? 'vs'}
                        </span>{' '}
                        {match.b?.name ?? '—'}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Eye className="size-4" />
                        {tr('Дивитися матч')}
                    </span>
                </Link>
            ),
        });
    }
}
