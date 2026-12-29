import { Link } from '@inertiajs/react';
import { Headphones, UserRoundSearch } from 'lucide-react';
import type { RailData } from '@/components/gc/rail-widgets';
import { UserAvatar } from '@/components/gc/user-avatar';
import { Sk } from '@/components/gc/skeletons';
import { tr } from '@/lib/i18n';
import type { Line } from '@/lib/lines';
import type { UserCard } from '@/types';

type Near = { user: UserCard; line: Line; text: string; href: string };

/** Хто з друзів поруч і чим зайнятий: голос, гра, музика, просто онлайн. Кожен один раз, цікавіше попереду. */
export function nearbyFriends(data: RailData, me?: number): Near[] {
    const chat = new Map(data.contacts.map((c) => [c.id, c.chat_id]));
    const talk = (user: UserCard) => {
        const id = chat.get(user.id);
        return id ? `/messages/${id}` : `/${user.username}`;
    };
    const list: Near[] = [
        ...(data.voice ?? []).flatMap((room) =>
            room.people.map((user) => ({
                user,
                line: 'play' as const,
                text: tr('Голос: {name}', { name: room.name }),
                href: room.href,
            })),
        ),
        ...(data.in_game ?? []).map((user) => ({
            user,
            line: 'home' as const,
            text: user.playing?.label ?? tr('У грі'),
            href: talk(user),
        })),
        ...data.contacts
            .filter((c) => c.listening)
            .map((c) => ({
                user: c,
                line: 'media' as const,
                text: c.listening?.track.title ?? tr('Слухає музику'),
                href: talk(c),
            })),
        ...data.contacts
            .filter((c) => c.is_online)
            .map((c) => ({
                user: c,
                line: 'talk' as const,
                text: c.status || tr('Онлайн'),
                href: talk(c),
            })),
    ];
    // Себе серед своїх не показуємо.
    const seen = new Set<number>(me ? [me] : []);

    return list.filter(({ user }) => {
        if (seen.has(user.id)) return false;
        seen.add(user.id);
        return true;
    });
}

/** Смуга «Свої поруч» угорі лобі (ПК і планшет). */
export function NearbyFriends({
    data,
    party,
    me,
}: {
    /** null — ще завантажується. */
    data: RailData | null;
    /** Розділ «Пошук паті» є в режимі людини. */
    party: boolean;
    /** Хто дивиться. */
    me?: number;
}) {
    if (!data) {
        return (
            <section className="gc-nearby" aria-hidden>
                <div className="gc-nearby__title">{tr('Свої поруч')}</div>
                <div className="gc-nearby__row">
                    <div className="gc-nearby__list">
                        {[0, 1, 2, 3].map((n) => (
                            <span key={n} className="gc-nearby__item">
                                <Sk className="size-[50px] shrink-0 rounded-full" />
                                <span className="grid gap-2">
                                    <Sk className="h-3.5 w-20" />
                                    <Sk className="h-3 w-28" />
                                </span>
                            </span>
                        ))}
                    </div>
                </div>
            </section>
        );
    }
    const people = nearbyFriends(data, me).slice(0, 8);
    const room = data.voice?.find((r) => r.count > 0);
    if (people.length === 0) return null;

    return (
        <section className="gc-nearby">
            <h2 className="gc-nearby__title">{tr('Свої поруч')}</h2>
            <div className="gc-nearby__row">
                <ul className="gc-nearby__list">
                    {people.map(({ user, line, text, href }) => (
                        <li key={user.id} data-line={line}>
                            <Link href={href} className="gc-nearby__item">
                                <span className="gc-nearby__ring">
                                    <UserAvatar user={user} size="md" />
                                </span>
                                <span className="min-w-0">
                                    <span className="gc-nearby__name">
                                        {user.first_name || user.name}
                                    </span>
                                    <span className="gc-nearby__text">
                                        {text}
                                    </span>
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
                {room ? (
                    <Link href={room.href} className="gc-soft-btn">
                        <Headphones className="size-4" />
                        {tr('Присісти поруч')}
                    </Link>
                ) : (
                    party && (
                        <Link href="/party" className="gc-soft-btn">
                            <UserRoundSearch className="size-4" />
                            {tr('Зібрати паті')}
                        </Link>
                    )
                )}
            </div>
        </section>
    );
}
