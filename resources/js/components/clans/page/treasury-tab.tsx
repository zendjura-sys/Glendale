import { formatText } from '@/components/gc/inline-format';

import { useForm } from '@inertiajs/react';
import { Check, Coins, X } from 'lucide-react';

import { UserAvatar } from '@/components/gc/user-avatar';

import { cn } from '@/lib/utils';

import { tr } from '@/lib/i18n';

import {
    Card,
    btn,
    ghost,
    input,
    num,
    post,
} from '@/components/clans/page/shared';
import type { Props } from '@/components/clans/page/shared';

export function TreasuryTab({
    base,
    clan,
    contributions,
    canManage,
}: {
    base: string;
    clan: Props['clan'];
    contributions: Props['contributions'];
    canManage: boolean;
}) {
    const give = useForm({ amount: '', comment: '' });
    const spend = useForm({ amount: '', comment: '' });
    const label = {
        pending: tr('очікує'),
        approved: '',
        rejected: tr('відхилено'),
    } as const;

    return (
        <>
            <Card
                title={tr('Скарбниця: {num} {currency}', {
                    num: num(clan.treasury ?? 0),
                    currency: clan.currency,
                })}
                icon={Coins}
            >
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        give.post(`${base}/contributions`, {
                            preserveScroll: true,
                            onSuccess: () => give.reset(),
                        });
                    }}
                    className="flex flex-wrap gap-2"
                >
                    <input
                        type="number"
                        min={1}
                        value={give.data.amount}
                        onChange={(e) => give.setData('amount', e.target.value)}
                        placeholder={tr('Сума, {currency}', {
                            currency: clan.currency,
                        })}
                        className={cn(input, 'w-40')}
                    />
                    <input
                        value={give.data.comment}
                        maxLength={200}
                        onChange={(e) =>
                            give.setData('comment', e.target.value)
                        }
                        placeholder={tr('Коментар')}
                        className={cn(input, 'min-w-[160px] flex-1')}
                    />
                    <button
                        type="submit"
                        disabled={give.processing}
                        className={btn}
                    >
                        {tr('Зробити внесок')}
                    </button>
                </form>
                <p className="mt-2 text-xs text-white/45">
                    {tr('Внесок зараховується після підтвердження скарбником.')}
                </p>
                {canManage && (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            spend.post(`${base}/spend`, {
                                preserveScroll: true,
                                onSuccess: () => spend.reset(),
                            });
                        }}
                        className="mt-4 flex flex-wrap gap-2 pt-4"
                    >
                        <input
                            type="number"
                            min={1}
                            value={spend.data.amount}
                            onChange={(e) =>
                                spend.setData('amount', e.target.value)
                            }
                            placeholder={tr('Витрата')}
                            className={cn(input, 'w-40')}
                        />
                        <input
                            value={spend.data.comment}
                            maxLength={200}
                            onChange={(e) =>
                                spend.setData('comment', e.target.value)
                            }
                            placeholder={tr('На що')}
                            className={cn(input, 'min-w-[160px] flex-1')}
                        />
                        <button
                            type="submit"
                            disabled={spend.processing}
                            className={ghost}
                        >
                            {tr('Записати витрату')}
                        </button>
                        {spend.errors.amount && (
                            <p className="w-full text-xs text-red-400">
                                {spend.errors.amount}
                            </p>
                        )}
                    </form>
                )}
            </Card>
            <Card title={tr('Історія')} icon={Coins}>
                {contributions.length === 0 && (
                    <p className="text-sm text-white/45">
                        {tr('Ще немає операцій.')}
                    </p>
                )}
                {contributions.map((c) => (
                    <div
                        key={c.id}
                        className="flex flex-wrap items-center gap-3 py-2 last:border-0"
                    >
                        {c.user && <UserAvatar user={c.user} size="xs" />}
                        <span className="min-w-0 flex-1 text-sm text-white/75">
                            {c.user?.name}{' '}
                            {c.comment && (
                                <span className="text-white/45">
                                    · {formatText(c.comment)}
                                </span>
                            )}
                        </span>
                        <span
                            className={cn(
                                'text-sm font-semibold',
                                c.amount < 0
                                    ? 'text-red-400'
                                    : 'text-emerald-300',
                            )}
                        >
                            {c.amount > 0 ? '+' : ''}
                            {num(c.amount)}
                        </span>
                        {c.status !== 'approved' && (
                            <span className="text-xs text-white/45">
                                {label[c.status]}
                            </span>
                        )}
                        {canManage && c.status === 'pending' && (
                            <span className="flex gap-1">
                                <button
                                    type="button"
                                    onClick={() =>
                                        post(`${base}/contributions/${c.id}`, {
                                            approve: true,
                                        })
                                    }
                                    className="rounded-lg bg-emerald-500/20 p-1.5 text-emerald-200"
                                    aria-label={tr('Підтвердити')}
                                >
                                    <Check className="size-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        post(`${base}/contributions/${c.id}`, {
                                            approve: false,
                                        })
                                    }
                                    className="rounded-lg bg-red-500/15 p-1.5 text-red-400"
                                    aria-label={tr('Відхилити')}
                                >
                                    <X className="size-4" />
                                </button>
                            </span>
                        )}
                    </div>
                ))}
            </Card>
        </>
    );
}
