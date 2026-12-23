import { useState } from 'react';
import { Gift } from 'lucide-react';
import { SubscriptionMark } from '@/components/gc/subscription-mark';
import { periodLabel, useKind } from '@/lib/billing';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type GiftFamily = {
    id: number;
    name: string;
    tag: string;
    until: string | null;
};
export type GiftClan = GiftFamily & {
    type: 'clan' | 'guild';
    slug: string;
    mine: boolean;
};
export type GiftGroups = { families: GiftFamily[]; clans: GiftClan[] };
type To = 'friend' | 'family' | 'clan';

/** Кому подарунок: другу, своїй сім’ї чи своєму клану. Без сімей і кланів вибору немає. */
export function GiftToTabs({
    value,
    onChange,
    groups,
}: {
    value: To;
    onChange: (to: To) => void;
    groups?: GiftGroups;
}) {
    const items: [To, string][] = [['friend', tr('Другу')]];
    if (groups?.families.length) items.push(['family', tr('Сім’ї')]);
    if (groups?.clans.length) items.push(['clan', tr('Клану чи гільдії')]);
    if (items.length < 2) return null;

    return (
        <div
            role="group"
            aria-label={tr('Кому подарунок')}
            className="gc-solid-2 flex w-full gap-1 rounded-xl p-1 sm:w-fit"
        >
            {items.map(([key, label]) => (
                <button
                    key={key}
                    type="button"
                    aria-pressed={value === key}
                    onClick={() => onChange(key)}
                    className={cn(
                        'h-9 flex-1 rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition sm:flex-none',
                        value === key
                            ? 'bg-primary text-primary-foreground'
                            : 'text-(--gc-text-2) hover:text-(--gc-text)',
                    )}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}

/** Подарунок групі: оберіть свою сім’ю чи клан — підписка вмикається для всіх одразу. */
export function GroupGift({
    kind,
    groups,
    buy,
}: {
    kind: 'family' | 'clan';
    groups: GiftGroups;
    buy: (product: string, extra?: Record<string, string | number>) => void;
}) {
    const list: (GiftFamily | GiftClan)[] =
        kind === 'family' ? groups.families : groups.clans;
    const plans = useKind(kind);
    const [id, setId] = useState(list[0]?.id ?? 0);
    const picked = list.find((g) => g.id === id);

    return (
        <div className="space-y-4">
            <ul className="flex flex-wrap gap-2">
                {list.map((g) => (
                    <li key={g.id}>
                        <button
                            type="button"
                            aria-pressed={g.id === id}
                            onClick={() => setId(g.id)}
                            className={cn(
                                'gc-solid-2 flex min-h-12 items-center gap-2.5 rounded-xl px-3.5 py-2 text-left transition',
                                g.id === id
                                    ? 'outline-2 outline-primary'
                                    : 'hover:bg-(--gc-l3)',
                            )}
                        >
                            <SubscriptionMark
                                kind={'type' in g ? g.type : 'gamecon'}
                                detail
                                className="size-7"
                            />
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-(--gc-text)">
                                    {g.name}
                                </span>
                                <span className="block text-xs text-(--gc-text-2)">
                                    {g.until
                                        ? tr('Діє до {date}', {
                                              date: formatDate(g.until),
                                          })
                                        : tr('Підписки ще немає')}
                                </span>
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
            <p className="max-w-2xl text-sm text-(--gc-text-2)">
                {picked?.until
                    ? tr(
                          'Дні додадуться після чинної підписки. Оплата разова: далі з вас нічого не спишеться.',
                      )
                    : tr(
                          'Підписка ввімкнеться одразу для всіх, а лідер отримає сповіщення, що це ваш подарунок. Оплата разова: далі з вас нічого не спишеться.',
                      )}
            </p>
            {plans.length === 0 ? (
                <p className="text-sm text-(--gc-text-2)">
                    {tr('Зараз не продається')}
                </p>
            ) : (
                <div className="flex flex-wrap gap-3">
                    {plans.map(([product, plan]) => (
                        <button
                            key={product}
                            type="button"
                            disabled={!picked}
                            onClick={() =>
                                buy(product, {
                                    [`${kind}_id`]: id,
                                    as_gift: 1,
                                })
                            }
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40"
                        >
                            <Gift className="size-4" />
                            {tr('Подарувати')} · {periodLabel(plan)}
                            <span className="tabular-nums">
                                {plan.price.toLocaleString('uk-UA')} ₴
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
