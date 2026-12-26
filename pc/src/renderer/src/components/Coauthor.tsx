import { Check, UserMinus, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Modal, useToast } from '@/components/kit';
import type { Post } from '@/components/Post';
import { Avatar } from '@/components/ui';
import { api, type User } from '@/lib/api';
import { useMe } from '@/lib/me';

type Change = (post: Post | null) => void;

/** Смужка під шапкою запису: мене кличуть у співавтори або автор чекає відповіді. */
export function CoauthorInvite({ post, onChange }: { post: Post; onChange: Change }) {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const invite = post.coauthor_invite;
    if (!invite) return null;
    const answer = async (yes: boolean): Promise<void> => {
        setBusy(true);
        try {
            const r = await api<{ post: Post | null }>(yes ? 'POST' : 'DELETE', `/api/v1/site/posts/${post.id}/coauthor${yes ? '/accept' : ''}`);
            onChange(r.post);
            if (yes) toast('Запис тепер і на вашій сторінці.');
        } catch (e) {
            toast((e as Error).message, 'error');
        }
        setBusy(false);
    };
    return (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-ink/[0.05] p-3 text-sm">
            <UserPlus size={16} className="shrink-0 text-ink/65" />
            <p className="min-w-40 flex-1">{invite.mine ? `${post.author.name} кличе вас у співавтори. Запис побачать і ваші друзі.` : `${invite.name} ще не відповідає на запрошення.`}</p>
            {invite.mine && (
                <Button small tone="primary" disabled={busy} onClick={() => void answer(true)}>
                    <Check size={15} /> Погодитися
                </Button>
            )}
            <Button small disabled={busy} onClick={() => void answer(false)}>
                {invite.mine ? 'Відмовитися' : 'Скасувати запрошення'}
            </Button>
        </div>
    );
}

/** Кнопка в шапці запису: покликати друга, прибрати співавтора або вийти самому. */
export function CoauthorButton({ post, onChange }: { post: Post; onChange: Change }) {
    const { me } = useMe();
    const toast = useToast();
    const [open, setOpen] = useState(false);
    const mine = post.author.id === me?.id;
    const style = 'grid h-9 w-9 place-items-center rounded-xl text-ink/65 hover:bg-ink/10 hover:text-ink';
    if (post.coauthor && (mine || post.coauthor.id === me?.id)) {
        const label = mine ? 'Прибрати співавтора' : 'Вийти зі співавторів';
        const leave = async (): Promise<void> => {
            if (!window.confirm(`${label}?`)) return;
            await api<{ post: Post | null }>('DELETE', `/api/v1/site/posts/${post.id}/coauthor`).then(
                (r) => {
                    onChange(r.post);
                    toast(mine ? 'Співавтора прибрано.' : 'Ви більше не співавтор цього запису.');
                },
                (e: Error) => toast(e.message, 'error'),
            );
        };
        return (
            <button type="button" onClick={() => void leave()} aria-label={label} title={label} className={style}>
                <UserMinus size={16} />
            </button>
        );
    }
    if (!post.can?.invite_coauthor) return null;
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} aria-label="Покликати співавтора" title="Покликати співавтора" className={style}>
                <UserPlus size={16} />
            </button>
            {open && <Picker post={post} onClose={() => setOpen(false)} onChange={onChange} />}
        </>
    );
}

function Picker({ post, onClose, onChange }: { post: Post; onClose: () => void; onChange: Change }) {
    const toast = useToast();
    const [q, setQ] = useState('');
    const [friends, setFriends] = useState<User[] | null>(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let live = true;
        const timer = setTimeout(
            () => {
                api<{ friends: User[] }>('GET', `/api/v1/site/posts/${post.id}/coauthor?q=${encodeURIComponent(q.trim())}`).then(
                    (r) => live && setFriends(r.friends),
                    () => live && setFriends([]),
                );
            },
            q ? 250 : 0,
        );
        return () => {
            live = false;
            clearTimeout(timer);
        };
    }, [post.id, q]);
    const invite = async (friend: User): Promise<void> => {
        setBusy(true);
        try {
            onChange((await api<{ post: Post }>('POST', `/api/v1/site/posts/${post.id}/coauthor`, { user_id: friend.id })).post);
            toast('Запрошення надіслано.');
            onClose();
        } catch (e) {
            toast((e as Error).message, 'error');
            setBusy(false);
        }
    };
    return (
        <Modal title="Кого покликати в співавтори?" onClose={onClose}>
            <p className="mb-3 text-sm text-ink/65">Після згоди запис з’явиться на обох сторінках. Редагувати й видаляти його зможете лише ви.</p>
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Знайти друга" placeholder="Знайти друга" className="mb-2 h-10 w-full rounded-xl bg-ink/[0.05] px-3 text-sm outline-none ring-1 ring-ink/10 focus:ring-gc-accent/50" />
            {friends?.length === 0 && <p className="py-4 text-sm text-ink/65">{q.trim() ? 'Такого друга немає.' : 'Покликати можна лише друга, а список порожній.'}</p>}
            <div className="max-h-80 overflow-y-auto">
                {friends?.map((f) => (
                    <button key={f.id} type="button" disabled={busy} onClick={() => void invite(f)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-ink/[0.07]">
                        <Avatar user={f} size={34} dot={f.is_online ? 'online' : null} />
                        <span className="truncate text-sm font-medium">{f.name}</span>
                    </button>
                ))}
            </div>
        </Modal>
    );
}
