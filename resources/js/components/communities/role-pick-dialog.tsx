import { Link } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { btnPrimary, Modal } from '@/components/families/ui';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChannelCard } from './channel-dialog';

type Role = {
    id: number;
    name: string;
    color: string | null;
    permissions: string[];
};

/** Реакції чату — той самий набір, що й у меню повідомлення. */
const EMOJI = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🎉', '👎'];

/** Повідомлення «реакція — роль»: керівник призначає кожній ролі свою реакцію. */
export function RolePickDialog({
    slug,
    channel,
    onClose,
}: {
    slug: string;
    channel: ChannelCard;
    onClose: () => void;
}) {
    const [roles, setRoles] = useState<Role[] | null>(null);
    const [text, setText] = useState(
        tr('Оберіть свою роль — натисніть кнопку нижче.'),
    );
    const [pick, setPick] = useState<Record<number, string>>({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        void api<{ roles: Role[] }>('GET', `/c/${slug}/roles`)
            .then((r) =>
                setRoles(r.roles.filter((x) => x.permissions.length === 0)),
            )
            .catch(() => setRoles([]));
    }, [slug]);

    const items = Object.entries(pick).map(([id, emoji]) => ({
        role_id: Number(id),
        emoji,
    }));
    const choose = (id: number, emoji: string) =>
        setPick((now) => {
            const next = Object.fromEntries(
                Object.entries(now).filter(
                    ([key, value]) => value !== emoji && Number(key) !== id,
                ),
            );

            return now[id] === emoji ? next : { ...next, [id]: emoji };
        });
    const send = () => {
        setBusy(true);
        api<{ message: string }>(
            'POST',
            `/c/${slug}/channels/${channel.id}/role-pick`,
            { text, items },
        )
            .then((r) => {
                toast.success(r.message);
                onClose();
            })
            .catch(
                (e) =>
                    void toast.error(
                        e instanceof Error
                            ? e.message
                            : tr('Не вдалося. Спробуйте ще раз.'),
                    ),
            )
            .finally(() => setBusy(false));
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={tr('Ролі за реакцією')}
            description={tr(
                'Учасник натискає реакцію під повідомленням і одразу отримує роль. З одного повідомлення — одна роль.',
            )}
            footer={
                <button
                    type="button"
                    disabled={busy || !items.length || text.trim().length < 2}
                    onClick={send}
                    className={btnPrimary}
                >
                    {tr('Надіслати в #{name}', { name: channel.name })}
                </button>
            }
        >
            <label className="block space-y-1.5 text-sm font-medium text-white/80">
                {tr('Текст повідомлення')}
                <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    maxLength={1000}
                    rows={2}
                    className="input-glass w-full resize-y rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none"
                />
            </label>
            {roles?.length === 0 && (
                <p className="text-sm text-white/60">
                    {tr('Спершу додайте ролі без прав на сторінці спільноти.')}{' '}
                    <Link
                        href={`/c/${slug}`}
                        className="text-sky-400 hover:text-white"
                    >
                        {tr('До спільноти')}
                    </Link>
                </p>
            )}
            <ul className="space-y-3">
                {roles?.map((role) => (
                    <li key={role.id}>
                        <p className="mb-1.5 flex items-center gap-2 text-sm font-medium text-white">
                            <span
                                className="size-2.5 rounded-full"
                                style={{
                                    background:
                                        role.color ?? 'var(--gc-text-2)',
                                }}
                            />
                            {role.name}
                        </p>
                        <div className="flex flex-wrap gap-1">
                            {EMOJI.map((emoji) => (
                                <button
                                    key={emoji}
                                    type="button"
                                    aria-pressed={pick[role.id] === emoji}
                                    aria-label={`${role.name}: ${emoji}`}
                                    onClick={() => choose(role.id, emoji)}
                                    className={cn(
                                        'flex size-10 items-center justify-center rounded-xl text-lg transition',
                                        pick[role.id] === emoji
                                            ? 'bg-primary/30 ring-1 ring-primary'
                                            : 'gc-solid-2 hover:bg-[var(--gc-l3)]',
                                        pick[role.id] !== emoji &&
                                            Object.values(pick).includes(
                                                emoji,
                                            ) &&
                                            'opacity-40',
                                    )}
                                >
                                    {emoji}
                                </button>
                            ))}
                        </div>
                    </li>
                ))}
            </ul>
        </Modal>
    );
}
