import { Link } from '@inertiajs/react';
import {
    Sparkles,
    Swords,
    Target,
    MessageSquare,
    MessagesSquare,
    Server,
} from 'lucide-react';
import { LOCALE, tr } from '@/lib/i18n';
import type { NowData } from '@/components/lobby/use-now';
import type { LiveBlockData } from '@/components/lobby/lobby';

/** Плитки кланів і спільнот: форум, вікторини, ліга, прогнози, сервери. Порядок у лобі задає порядок тут. */
export function clanTiles(tiles: LiveBlockData[], now: NowData | null) {
    for (const topic of now?.forum_topics ?? []) {
        tiles.push({
            key: `forum-${topic.id}`,
            category: 'communities',
            sub: 'forums',
            badge: tr('Форум'),
            tone: 'accent',
            node: (
                <Link
                    key={`forum-${topic.id}`}
                    href={topic.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {topic.community}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {topic.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <MessagesSquare className="size-4" />
                        {tr('Відповідей: {n}', { n: topic.replies })}
                    </span>
                </Link>
            ),
        });
    }
    for (const quiz of now?.quizzes ?? []) {
        tiles.push({
            key: `quiz-${quiz.id}`,
            category: 'communities',
            sub: 'quiz',
            badge: tr('Вікторина'),
            tone: 'live',
            node: (
                <Link
                    key={`quiz-${quiz.id}`}
                    href={quiz.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {quiz.community} ·{' '}
                        {tr('питання {n}/{total}', {
                            n: quiz.index,
                            total: quiz.total,
                        })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {quiz.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Sparkles className="size-4" />
                        {tr('Грати')}
                    </span>
                </Link>
            ),
        });
    }
    for (const match of now?.league ?? []) {
        const isAway = match.away.id === match.my_clan_id;
        // Чия черга діяти: суперник приймає виклик, інша сторона підтверджує результат.
        const myTurn =
            match.can_manage &&
            ((match.status === 'challenged' && isAway) ||
                (match.status === 'reported' &&
                    match.reported_by_clan_id !== match.my_clan_id));
        const invited = match.lineup_status === 'invited';
        tiles.push({
            key: `league-${match.id}`,
            category: 'clans',
            sub: invited ? 'lineup' : 'league',
            badge: invited
                ? tr('Склад')
                : match.status === 'challenged'
                  ? tr('Виклик')
                  : match.status === 'reported'
                    ? tr('Результат')
                    : match.status === 'disputed'
                      ? tr('Спір')
                      : tr('Матч ліги'),
            tone:
                myTurn || invited || match.status === 'disputed'
                    ? 'alert'
                    : 'accent',
            node: (
                <Link
                    key={`league-${match.id}`}
                    href={match.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Ліга кланів')}
                        {match.scheduled_at
                            ? ` · ${new Date(match.scheduled_at).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                            : ''}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        [{match.home.tag}] {match.home.display_name} vs [
                        {match.away.tag}] {match.away.display_name}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Swords className="size-4" />
                        {invited
                            ? tr('Підтвердити участь')
                            : myTurn
                              ? match.status === 'challenged'
                                  ? tr('Прийняти виклик')
                                  : tr('Підтвердити результат')
                              : tr('Відкрити')}
                    </span>
                </Link>
            ),
        });
    }
    if (now?.predict) {
        const match = now.predict;
        tiles.push({
            key: `predict-${match.id}`,
            category: 'clans',
            sub: 'predictions',
            badge: tr('Прогноз'),
            tone: 'accent',
            node: (
                <Link
                    key={`predict-${match.id}`}
                    href={match.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Хто переможе?')} ·{' '}
                        {tr('{points} XP за влучний', { points: match.points })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        [{match.home.tag}] {match.home.display_name} vs [
                        {match.away.tag}] {match.away.display_name}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Target className="size-4" />
                        {match.votes > 0
                            ? tr('Зробити прогноз · вже {count}', {
                                  count: match.votes,
                              })
                            : tr('Зробити прогноз першим')}
                    </span>
                </Link>
            ),
        });
    }
    for (const match of now?.clan_follow ?? []) {
        const played = match.home_score !== null && match.away_score !== null;
        tiles.push({
            key: `clan-follow-${match.id}`,
            category: 'clans',
            sub: 'follow',
            badge: played ? tr('Результат') : tr('Скоро матч'),
            tone: played ? 'accent' : 'live',
            node: (
                <Link
                    key={`clan-follow-${match.id}`}
                    href={match.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {played
                            ? tr('Команда, за якою стежите')
                            : match.scheduled_at
                              ? new Date(match.scheduled_at).toLocaleString(
                                    LOCALE,
                                    {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    },
                                )
                              : tr('Скоро')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {match.home.display_name}{' '}
                        <span className="tabular-nums">
                            {played
                                ? `${match.home_score}:${match.away_score}`
                                : 'vs'}
                        </span>{' '}
                        {match.away.display_name}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <MessageSquare className="size-4" />
                        {match.comments > 0
                            ? tr('Обговорення · {n}', { n: match.comments })
                            : tr('Обговорити матч')}
                    </span>
                </Link>
            ),
        });
    }
    for (const item of now?.server_hub ?? []) {
        const key = `server-hub-${item.kind}-${item.href}`;
        tiles.push({
            key,
            category: 'servers',
            sub:
                item.kind === 'answer'
                    ? 'petitions'
                    : item.kind === 'whitelist'
                      ? 'whitelist'
                      : item.kind === 'quest'
                        ? 'quests'
                        : item.kind,
            badge: {
                owner: tr('Мій сервер'),
                seek: tr('Шукають сервер'),
                answer: tr('Відповідь'),
                whitelist: tr('Вайтлист'),
                uptime:
                    item.kind === 'uptime' && item.up
                        ? tr('Знову онлайн')
                        : tr('Сервер впав'),
                quest: tr('Квест {p}/{t}', {
                    p: item.kind === 'quest' ? item.progress : 0,
                    t: item.kind === 'quest' ? item.target : 0,
                }),
            }[item.kind],
            tone:
                item.kind === 'owner' || (item.kind === 'uptime' && item.up)
                    ? 'live'
                    : 'accent',
            node: (
                <Link key={key} href={item.href} className="gc-now-tile">
                    <span className="gc-now-tile__kicker">
                        {item.kind === 'seek'
                            ? tr('Дошка «Шукаємо»')
                            : item.server.name}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {item.kind === 'owner'
                            ? [
                                  item.bugs > 0 &&
                                      tr('{n} нових багів', { n: item.bugs }),
                                  item.petitions > 0 &&
                                      tr('{n} петицій', { n: item.petitions }),
                                  item.chronicle > 0 &&
                                      tr('{n} правок історії', {
                                          n: item.chronicle,
                                      }),
                                  (item.whitelist ?? 0) > 0 &&
                                      tr('{n} заявок у вайтлист', {
                                          n: item.whitelist,
                                      }),
                              ]
                                  .filter(Boolean)
                                  .join(' · ')
                            : item.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Server className="size-4" />
                        {item.kind === 'owner'
                            ? tr('Відкрити кабінет')
                            : item.kind === 'seek'
                              ? tr('Запропонувати свій сервер')
                              : item.kind === 'whitelist'
                                ? item.status === 'approved'
                                    ? tr('Вас прийнято у вайтлист')
                                    : tr('Заявку відхилено')
                                : item.kind === 'uptime'
                                  ? item.up
                                      ? tr('Можна заходити')
                                      : tr('Напишемо, коли запрацює')
                                  : item.kind === 'quest'
                                    ? tr('+{xp} XP за виконання', {
                                          xp: item.xp,
                                      })
                                    : tr('Власник відповів на петицію')}
                    </span>
                </Link>
            ),
        });
    }
}
