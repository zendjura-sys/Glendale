import { scrimStatus } from '@/components/clans/scrims';
import { dailyTask } from '@/components/families/daily-tasks';
import { eventTime } from '@/lib/event-time';
import { Link } from '@inertiajs/react';
import { Vote, KeyRound, Megaphone } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { MarkDot } from '@/components/families/map-stage';
import { hm } from '@/components/lobby/use-now';
import type { NowData } from '@/components/lobby/use-now';
import type { LiveBlockData } from '@/components/lobby/lobby';

/** Плитки сім’ї: зміни, завдання, збори, опитування, мітки, майно. Порядок у лобі задає порядок тут. */
export function familyTiles(tiles: LiveBlockData[], now: NowData | null) {
    for (const shift of now?.shifts ?? []) {
        tiles.push({
            key: `shift-${shift.id}`,
            category: 'families',
            sub: shift.swap ? 'swaps' : 'shifts',
            badge: shift.swap
                ? tr('Шукають заміну')
                : shift.live
                  ? tr('Виконується зміна')
                  : tr('Скоро зміна'),
            tone: shift.live ? 'live' : 'accent',
            node: (
                <Link
                    key={`shift-${shift.id}`}
                    href={shift.href}
                    className={cn(
                        'gc-now-tile',
                        shift.live && 'gc-now-tile--shift',
                    )}
                >
                    <span className="gc-now-tile__kicker">
                        {shift.family} ·{' '}
                        {shift.live
                            ? tr('до {time}', { time: hm(shift.ends_at) })
                            : tr('о {time}', { time: hm(shift.starts_at) })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {tr('Зміна')}: {shift.title}
                    </span>
                    <span className="mt-auto text-sm text-[var(--gc-text-2)]">
                        {shift.swap
                            ? tr('Бригадир шукає заміну — можна підмінити')
                            : shift.mine
                              ? tr('Ви бригадир')
                              : shift.foreman
                                ? tr('Бригадир: {name}', {
                                      name: shift.foreman,
                                  })
                                : tr('Вільна — можна взяти')}
                        {shift.goal ? ` · ${shift.progress}/${shift.goal}` : ''}
                    </span>
                </Link>
            ),
        });
    }
    const daily = now?.family_daily;
    const dailyNext = daily?.tasks.find((t) => !t.done);
    if (daily && dailyNext) {
        const done = daily.tasks.filter((t) => t.done).length;
        tiles.push({
            key: 'family-daily',
            category: 'families',
            sub: 'daily',
            badge: tr('Завдання дня'),
            tone: 'accent',
            node: (
                <Link
                    key="family-daily"
                    href={daily.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {daily.family} ·{' '}
                        {daily.streak > 0
                            ? tr('Днів поспіль: {n}', { n: daily.streak })
                            : tr('виконано {n} з {total}', {
                                  n: done,
                                  total: daily.tasks.length,
                              })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {dailyTask(dailyNext.key).label}
                    </span>
                    <span className="mt-auto flex items-center gap-3 pt-2 text-sm font-semibold tabular-nums">
                        {dailyNext.progress} / {dailyNext.target}
                        <progress
                            className="gc-progress"
                            value={dailyNext.progress}
                            max={dailyNext.target}
                            aria-label={dailyTask(dailyNext.key).label}
                        />
                    </span>
                </Link>
            ),
        });
    }
    for (const scrim of now?.scrims ?? []) {
        tiles.push({
            key: `scrim-${scrim.id}`,
            category: 'clans',
            sub: 'scrims',
            badge: tr('Скрім'),
            tone: scrim.my_turn ? 'alert' : 'accent',
            node: (
                <Link
                    key={`scrim-${scrim.id}`}
                    href={scrim.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {eventTime(scrim.starts_at)}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {scrim.home.tag} vs {scrim.away.tag}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        {scrimStatus(scrim)}
                    </span>
                </Link>
            ),
        });
    }
    if (now?.newbie) {
        const n = now.newbie;
        const pct = Math.min(
            100,
            Math.round((n.xp / Math.max(1, n.need_xp)) * 100),
        );
        tiles.push({
            key: 'newbie',
            category: 'families',
            sub: 'newbies',
            badge: tr('Новачок'),
            tone: 'accent',
            node: (
                <Link key="newbie" href={n.href} className="gc-now-tile">
                    <span className="gc-now-tile__kicker">
                        {n.family} ·{' '}
                        {tr('до рангу «{rank}»', { rank: n.to_rank_title })}
                    </span>
                    <span className="gc-now-tile__title">
                        {tr('{xp} з {need} XP', { xp: n.xp, need: n.need_xp })}
                    </span>
                    <span
                        className="h-1.5 overflow-hidden rounded-full bg-[var(--gc-l2)]"
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                    >
                        <span
                            className="block h-full rounded-full bg-[var(--gc-accent)]"
                            style={{ width: `${pct}%` }}
                        />
                    </span>
                    <span className="mt-auto text-sm text-[var(--gc-text-2)]">
                        {n.mentor
                            ? tr('Наставник — {name}', {
                                  name: n.mentor.display,
                              })
                            : tr('Наставника ще не призначили')}
                    </span>
                </Link>
            ),
        });
    }
    for (const poll of now?.polls ?? []) {
        tiles.push({
            key: `poll-${poll.id}`,
            category: 'families',
            sub: 'polls',
            badge: tr('Голосування'),
            tone: 'accent',
            node: (
                <Link
                    key={`poll-${poll.id}`}
                    href={poll.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {poll.family} ·{' '}
                        {tr('до {time}', { time: hm(poll.ends_at) })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {poll.question}
                    </span>
                    <span className="mt-auto flex items-center justify-between gap-2 text-sm text-[var(--gc-text-2)]">
                        {tr('проголосували {a} з {b}', {
                            a: poll.voted,
                            b: poll.eligible,
                        })}
                        <span className="gc-now-tile__cta">
                            <Vote className="size-4" />
                            {tr('Голосувати')}
                        </span>
                    </span>
                </Link>
            ),
        });
    }
    for (const rally of now?.rallies ?? []) {
        tiles.unshift({
            key: `rally-${rally.id}`,
            category: 'families',
            sub: 'rally',
            badge: tr('Терміновий збір'),
            tone: 'accent',
            node: (
                <Link
                    key={`rally-${rally.id}`}
                    href={rally.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {rally.family.name} · {rally.author}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {rally.place}
                    </span>
                    <span className="mt-auto flex items-center justify-between gap-2 text-sm text-[var(--gc-text-2)]">
                        {tr('Їдуть: {n}', { n: rally.going.length })}
                        <span className="gc-now-tile__cta">
                            <Megaphone className="size-4" />
                            {rally.my === 'going'
                                ? tr('Ви їдете')
                                : tr('Відповісти')}
                        </span>
                    </span>
                </Link>
            ),
        });
    }
    for (const mark of now?.map_marks ?? []) {
        tiles.push({
            key: `map-mark-${mark.id}`,
            category: 'families',
            sub: 'map',
            badge: tr('На мапі'),
            tone: 'accent',
            node: (
                <Link
                    key={`map-mark-${mark.id}`}
                    href={mark.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {mark.family} · {tr(mark.kind_label)}
                    </span>
                    <span className="flex items-center gap-2.5">
                        <MarkDot kind={mark.kind} />
                        <span className="gc-now-tile__title line-clamp-2">
                            {mark.title}
                        </span>
                    </span>
                    <span className="mt-auto text-sm text-[var(--gc-text-2)]">
                        {mark.author}
                    </span>
                </Link>
            ),
        });
    }
    for (const asset of now?.assets ?? []) {
        tiles.push({
            key: `asset-${asset.id}`,
            category: 'families',
            sub: 'assets',
            badge: tr('Майно'),
            tone: 'accent',
            node: (
                <Link
                    key={`asset-${asset.id}`}
                    href={asset.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {asset.family}
                        {asset.taken_at
                            ? ` · ${tr('з {time}', { time: hm(asset.taken_at) })}`
                            : ''}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {tr('У вас: {name}', { name: asset.name })}
                    </span>
                    <span className="mt-auto flex items-center justify-end gap-2 text-sm text-[var(--gc-text-2)]">
                        <span className="gc-now-tile__cta">
                            <KeyRound className="size-4" />
                            {tr('Повернути')}
                        </span>
                    </span>
                </Link>
            ),
        });
    }
}
