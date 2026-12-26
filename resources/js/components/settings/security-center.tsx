import { Link } from '@inertiajs/react';
import { CheckCircle2, CircleAlert, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { GcIdShield } from '@/components/gc/gc-id';
import { UserAvatar } from '@/components/gc/user-avatar';
import { SettingsCard } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

type Item = {
    key: string;
    label: string;
    ok: boolean;
    level: 'ok' | 'warn' | 'danger';
    hint: string;
    href: string;
};
type Check = { score: number; total: number; items: Item[] };
type Trusted = {
    contacts: UserCard[];
    friends: UserCard[];
    min: number;
    max: number;
    ready: boolean;
};

/** Перевірка безпеки одним екраном: що вже гаразд і що варто виправити. */
export function SecurityCheckCard() {
    const [check, setCheck] = useState<Check | null>(null);
    useEffect(() => {
        api<Check>('GET', '/settings/security-check')
            .then(setCheck)
            .catch(() => setCheck(null));
    }, []);
    if (!check) return null;

    return (
        <SettingsCard
            title="GC ID Protect"
            icon={<GcIdShield className="h-6" />}
            description={tr('Перевірка безпеки: виконано {score} з {total}', {
                score: check.score,
                total: check.total,
            })}
        >
            <ul className="space-y-2">
                {check.items.map((i) => (
                    <li key={i.key} className="flex items-start gap-2.5">
                        {i.ok ? (
                            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300" />
                        ) : i.level === 'danger' ? (
                            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-red-300" />
                        ) : (
                            <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-200" />
                        )}
                        <span className="min-w-0 flex-1 text-sm">
                            <span
                                className={cn(
                                    'block',
                                    i.ok
                                        ? 'text-white/70'
                                        : 'font-medium text-white',
                                )}
                            >
                                {i.label}
                            </span>
                            {!i.ok && (
                                <Link
                                    href={i.href}
                                    className="text-xs text-white/50 hover:text-white"
                                >
                                    {i.hint}
                                </Link>
                            )}
                        </span>
                    </li>
                ))}
            </ul>
        </SettingsCard>
    );
}

/** Довірені друзі для відновлення: 3–5 друзів, які дадуть коди, якщо ви не зможете увійти. */
export function TrustedFriendsCard() {
    const [state, setState] = useState<Trusted | null>(null);
    const [picked, setPicked] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        api<Trusted>('GET', '/settings/trusted-friends')
            .then((s) => {
                setState(s);
                setPicked(s.contacts.map((c) => c.id));
            })
            .catch(() => setState(null));
    }, []);
    if (!state) return null;
    const save = () => {
        setBusy(true);
        api<Trusted>('PUT', '/settings/trusted-friends', { contacts: picked })
            .then((s) => {
                setState(s);
                toast.success(tr('Довірених друзів збережено.'));
            })
            .catch((e: { message?: string }) =>
                toast.error(e.message ?? tr('Не вдалося. Спробуйте ще раз.')),
            )
            .finally(() => setBusy(false));
    };

    return (
        <div id="trusted">
            <SettingsCard
                title={tr('Довірені друзі')}
                description={tr(
                    'Оберіть 3–5 друзів. Якщо забудете пароль, вони дадуть коди — і ви повернете акаунт. Доступу до акаунта друзі не мають.',
                )}
            >
                {state.friends.length === 0 ? (
                    <p className="text-sm text-white/50">
                        {tr('Спершу додайте друзів.')}
                    </p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {state.friends.map((f) => {
                            const on = picked.includes(f.id);
                            return (
                                <button
                                    key={f.id}
                                    type="button"
                                    aria-pressed={on}
                                    disabled={!on && picked.length >= state.max}
                                    onClick={() =>
                                        setPicked((p) =>
                                            on
                                                ? p.filter((id) => id !== f.id)
                                                : [...p, f.id],
                                        )
                                    }
                                    className={cn(
                                        'flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm transition disabled:opacity-40',
                                        on
                                            ? 'bg-primary text-primary-foreground'
                                            : 'gc-solid-2 text-white/75 hover:text-white',
                                    )}
                                >
                                    <UserAvatar user={f} size="xs" />
                                    {f.name}
                                </button>
                            );
                        })}
                    </div>
                )}
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        disabled={
                            busy ||
                            (picked.length > 0 && picked.length < state.min)
                        }
                        onClick={save}
                        className="gc-pill-primary"
                    >
                        {tr('Зберегти')}
                    </button>
                    <span className="text-xs text-white/45">
                        {tr('Обрано {n} з {max}', {
                            n: picked.length,
                            max: state.max,
                        })}
                    </span>
                </div>
            </SettingsCard>
        </div>
    );
}
