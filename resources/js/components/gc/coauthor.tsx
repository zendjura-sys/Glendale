import { Check, UserPlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { PostItem, UserCard } from '@/types';

const failed = (error: unknown) =>
    toast.error(
        error instanceof ApiError
            ? error.message
            : tr('Не вдалося. Спробуйте ще раз.'),
    );

/** Смужка під шапкою запису: автор чекає відповіді або мене самого кличуть у співавтори. */
export function CoauthorInvite({
    post,
    invite,
    onChange,
}: {
    post: PostItem;
    invite: { mine: boolean; name: string };
    onChange: (post: PostItem) => void;
}) {
    const [busy, setBusy] = useState(false);
    const answer = async (method: 'POST' | 'DELETE', path: string) => {
        setBusy(true);
        try {
            const r = await api<{ post: PostItem | null }>(
                method,
                `/posts/${post.id}/coauthor${path}`,
            );
            onChange(r.post ?? { ...post, coauthor_invite: undefined });
            if (path) {
                toast.success(tr('Запис тепер і на вашій сторінці.'));
            }
        } catch (error) {
            failed(error);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="gc-solid-2 mt-3 flex flex-wrap items-center gap-2 rounded-2xl p-3 text-sm">
            <UserPlus className="size-4 shrink-0 text-(--gc-text-2)" />
            <p className="min-w-40 flex-1">
                {invite.mine
                    ? tr(
                          '{name} кличе вас у співавтори. Запис побачать і ваші друзі.',
                          { name: post.author.name },
                      )
                    : tr('{name} ще не відповідає на запрошення.', {
                          name: invite.name,
                      })}
            </p>
            {invite.mine && (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => void answer('POST', '/accept')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-control bg-primary px-4 font-semibold text-white disabled:opacity-50"
                >
                    <Check className="size-4" /> {tr('Погодитися')}
                </button>
            )}
            <button
                type="button"
                disabled={busy}
                onClick={() => void answer('DELETE', '')}
                className="h-9 rounded-control px-3 font-medium text-(--gc-text-2) hover:text-(--gc-text)"
            >
                {invite.mine ? tr('Відмовитися') : tr('Скасувати запрошення')}
            </button>
        </div>
    );
}

/** Вибір друга, якого автор кличе в співавтори. */
export function CoauthorPicker({
    postId,
    onDone,
}: {
    postId: number;
    onDone: (post: PostItem | null) => void;
}) {
    const [q, setQ] = useState('');
    const [friends, setFriends] = useState<UserCard[] | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let live = true;
        const timer = window.setTimeout(
            () => {
                api<{ friends: UserCard[] }>(
                    'GET',
                    `/posts/${postId}/coauthor?q=${encodeURIComponent(q.trim())}`,
                )
                    .then((r) => live && setFriends(r.friends))
                    .catch(() => live && setFriends([]));
            },
            q ? 250 : 0,
        );

        return () => {
            live = false;
            window.clearTimeout(timer);
        };
    }, [postId, q]);

    const invite = async (friend: UserCard) => {
        setBusy(true);
        try {
            const r = await api<{ post: PostItem }>(
                'POST',
                `/posts/${postId}/coauthor`,
                { user_id: friend.id },
            );
            toast.success(tr('Запрошення надіслано.'));
            onDone(r.post);
        } catch (error) {
            failed(error);
            setBusy(false);
        }
    };

    return (
        <div className="gc-solid-2 mt-3 space-y-2 rounded-2xl p-3">
            <div className="flex items-center gap-2">
                <p className="flex-1 text-sm font-medium">
                    {tr('Кого покликати в співавтори?')}
                </p>
                <button
                    type="button"
                    onClick={() => onDone(null)}
                    aria-label={tr('Закрити')}
                    className="grid size-8 place-items-center rounded-full text-(--gc-text-2) hover:text-(--gc-text)"
                >
                    <X className="size-4" />
                </button>
            </div>
            <p className="text-xs text-(--gc-text-2)">
                {tr(
                    'Після згоди запис з’явиться на обох сторінках. Редагувати й видаляти його зможете лише ви.',
                )}
            </p>
            <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label={tr('Знайти друга')}
                placeholder={tr('Знайти друга')}
                className="input-glass h-10 w-full rounded-xl px-3 text-sm focus:outline-none"
            />
            {friends === null ? (
                <p className="py-2 text-xs text-(--gc-text-2)">
                    {tr('Завантаження…')}
                </p>
            ) : friends.length === 0 ? (
                <p className="py-2 text-sm text-(--gc-text-2)">
                    {q.trim()
                        ? tr('Такого друга немає.')
                        : tr('Покликати можна лише друга, а список порожній.')}
                </p>
            ) : (
                <ul className="max-h-60 overflow-y-auto">
                    {friends.map((friend) => (
                        <li key={friend.id}>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => void invite(friend)}
                                className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-(--gc-l3)"
                            >
                                <UserAvatar user={friend} size="sm" />
                                <span className="min-w-0 truncate text-sm font-medium">
                                    {friend.name}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
