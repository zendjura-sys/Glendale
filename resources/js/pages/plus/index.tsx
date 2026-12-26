import { Head, Link, usePage } from '@inertiajs/react';
import {
    CalendarDays,
    Check,
    Image as ImageIcon,
    Layers,
    Shield,
    Sparkles,
    Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { PlusTabs } from '@/components/billing/plus-tabs';
import { PlusBadge } from '@/components/gc/plus';
import {
    annualSavings,
    money,
    perPeriod,
    periodLabel,
    useKind,
} from '@/lib/billing';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { buyProduct, PRODUCT_LABELS } from '@/lib/plus';
import { cn } from '@/lib/utils';
import type { Props } from '@/components/plus/plus-types';
import { primary } from '@/components/plus/buttons';
import { StyleEditor } from '@/components/plus/style-editor';
import { GiftForm, TrialOffer, RedeemForm } from '@/components/plus/gift-form';
import { HouseholdPlans, FamilyPlans } from '@/components/plus/shared-plans';
import { OtherPurchases, TitleForm } from '@/components/plus/purchases';

const PERKS = (): { icon: LucideIcon; title: string; text: string }[] => [
    {
        icon: Sparkles,
        title: tr('Значок і колір ніку'),
        text: tr(
            'Позначка GameCon+ біля імені всюди на сайті, 8 кольорів і 3 градієнти ніку.',
        ),
    },
    {
        icon: ImageIcon,
        title: tr('Анімований профіль'),
        text: tr(
            'GIF-аватар і GIF-обкладинка, рамка аватара (сезонна змінюється щомісяця), власні кольори сторінки.',
        ),
    },
    {
        icon: Layers,
        title: tr('Більше місця'),
        text: tr(
            'До 25 персонажів RP і 20 фото в кожного, 5 закріплених записів, файли в чатах до 200 МБ, 5 оголошень у «Пошук паті».',
        ),
    },
    {
        icon: Users,
        title: tr('Увага й зручність'),
        text: tr(
            'Раз на добу — підняти своє паті нагору на годину. Набори стікерів GameCon+ і ще 5 реакцій.',
        ),
    },
    {
        icon: Shield,
        title: tr('Чесно для всіх'),
        text: tr(
            'Бонусне 4-те завдання дня дає досвід у рівень, але не очки сезону — рейтинг лишається чесним.',
        ),
    },
];

export default function PlusPage({
    state,
    style,
    options,
    families,
    household,
    payments,
    title,
    friends,
    sent_gifts,
    gift_groups,
    trial,
}: Props) {
    const plans = useKind('plus');
    const monthly = plans.find(([key]) => key === 'plus_month')?.[1].price;
    const annual = plans.find(([key]) => key === 'plus_year')?.[1].price;
    const { saved, percent: savings } = annualSavings(monthly, annual);
    const user = usePage().props.auth.user;
    const busy: string | null = null;
    const buy = (
        product: string,
        extra: Record<string, string | number> = {},
    ) => buyProduct(product, extra);

    return (
        <>
            <Head title="GameCon+" />
            <div className="mx-auto max-w-4xl space-y-3.5">
                <PlusTabs current="plus" />
                <section className="gc-solid rounded-2xl p-3.5 sm:p-7">
                    <h1 className="flex items-center gap-2.5 font-display text-xl font-bold text-(--gc-text) sm:text-3xl">
                        <PlusBadge detail className="size-7" />
                        GameCon+
                    </h1>
                    <p className="mt-2 max-w-2xl text-sm text-(--gc-text-2)">
                        {tr(
                            'Підтримайте GameCon і отримайте оформлення, більше місця й зручності. Усе, що вже безкоштовне, лишається безкоштовним.',
                        )}{' '}
                        <Link
                            href="/plus/compare"
                            className="font-semibold text-sky-700 hover:underline dark:text-sky-300"
                        >
                            {tr('Порівняти всі підписки')}
                        </Link>
                    </p>
                    {state.active && (
                        <div className="gc-solid-2 mt-3 flex items-center gap-3 rounded-2xl px-4 py-3">
                            <Check className="size-5 shrink-0 text-emerald-300" />
                            <span className="text-sm text-(--gc-text)">
                                {state.until
                                    ? tr('GameCon+ активний до {date}', {
                                          date: formatDate(state.until),
                                      })
                                    : tr('GameCon+ активний')}
                                <span
                                    className={cn(
                                        state.renewal?.failed
                                            ? 'text-amber-200'
                                            : 'text-(--gc-text-2)',
                                    )}
                                >
                                    {' · '}
                                    {state.renewal
                                        ? state.renewal.failed
                                            ? tr(
                                                  'автопродовження не вдалося — перевірте картку',
                                              )
                                            : tr('автопродовження карткою')
                                        : state.by_partner
                                          ? tr(
                                                'Його дає ваша партнерська програма. Купувати GameCon+ не потрібно.',
                                            )
                                          : tr('без автопродовження')}
                                </span>
                            </span>
                        </div>
                    )}

                    {trial?.available && !state.active && (
                        <TrialOffer days={trial.days} />
                    )}

                    <div className="mt-6 grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]">
                        {plans.map(([product, plan]) => (
                            <div
                                key={product}
                                className="gc-solid-2 flex flex-col gap-4 rounded-2xl p-5"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="flex items-center gap-2 font-semibold text-(--gc-text)">
                                        <CalendarDays className="size-5 text-(--gc-text-2)" />
                                        {periodLabel(plan)}
                                        {product === 'plus_year' &&
                                            savings > 0 && (
                                                <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground tabular-nums">
                                                    −{savings}%
                                                </span>
                                            )}
                                    </span>
                                    {plan.badge &&
                                        !(
                                            product === 'plus_year' &&
                                            savings > 0 &&
                                            plan.badge.includes('%')
                                        ) && (
                                            <span className="rounded-chip bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                                                {plan.badge}
                                            </span>
                                        )}
                                </div>
                                <p className="font-display text-3xl font-bold tracking-tight text-(--gc-text) tabular-nums">
                                    {plan.old_price != null &&
                                        plan.old_price > plan.price && (
                                            <span className="mr-2 text-lg text-(--gc-text-2) line-through">
                                                {plan.old_price.toLocaleString(
                                                    'uk-UA',
                                                )}
                                            </span>
                                        )}
                                    {plan.price.toLocaleString('uk-UA')} ₴
                                    <span className="ml-1 text-sm font-medium text-(--gc-text-2)">
                                        {perPeriod(plan.days)}
                                    </span>
                                </p>
                                {product === 'plus_year' && saved > 0 && (
                                    <p className="-mt-2 text-sm font-medium text-(--gc-text-2)">
                                        {tr('Економія за рік — {sum}', {
                                            sum: money(saved),
                                        })}
                                    </p>
                                )}
                                <button
                                    type="button"
                                    className={cn(
                                        primary,
                                        'mt-auto h-12 w-full rounded-xl',
                                    )}
                                    onClick={() => buy(product)}
                                >
                                    {state.active
                                        ? tr('Продовжити')
                                        : tr('Підписатися')}
                                </button>
                            </div>
                        ))}
                        {plans.length === 0 && (
                            <p className="text-sm text-white/45">
                                {tr('Зараз GameCon+ не продається.')}
                            </p>
                        )}
                    </div>
                    <p className="mt-3 text-xs text-white/40">
                        {tr(
                            'Оплата через plata by mono карткою Visa або Mastercard, Apple Pay чи Google Pay. Автопродовження вмикаєте ви самі: ціна списується зі збереженої картки за добу до кінця періоду, вимкнути можна будь-коли в «Оплата й підписки». Дні нової покупки додаються після чинного періоду. Повернення — див. «Повернення коштів».',
                        )}
                    </p>
                </section>

                <section className="grid gap-3 sm:grid-cols-2">
                    {PERKS().map(({ icon: Icon, title, text }) => (
                        <div key={title} className="gc-solid rounded-2xl p-3.5">
                            <span className="flex items-center gap-2 font-semibold text-white">
                                <Icon className="size-4 text-indigo-300" />
                                {title}
                            </span>
                            <p className="mt-1.5 text-sm text-white/55">
                                {text}
                            </p>
                        </div>
                    ))}
                </section>

                {state.active && user && (
                    <StyleEditor
                        style={style}
                        options={options}
                        preview={user}
                    />
                )}

                {state.active && <TitleForm title={title} />}

                <GiftForm
                    buy={buy}
                    busy={busy}
                    friends={friends ?? []}
                    sent={sent_gifts ?? []}
                    groups={gift_groups}
                />
                <RedeemForm />

                {household && <HouseholdPlans initial={household} buy={buy} />}

                <FamilyPlans
                    families={families}
                    options={options}
                    buy={buy}
                    busy={busy}
                    plus={state.active}
                />

                <OtherPurchases />

                {payments.length > 0 && (
                    <section className="gc-solid rounded-2xl p-3.5">
                        <h2 className="font-display text-lg font-bold text-white">
                            {tr('Історія оплат')}
                        </h2>
                        <ul className="mt-3 divide-y divide-white/[0.06]">
                            {payments.map((p) => (
                                <li
                                    key={p.id}
                                    className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm"
                                >
                                    <span className="min-w-0 flex-1 text-white">
                                        {PRODUCT_LABELS()[p.product] ??
                                            p.product}
                                    </span>
                                    <span className="text-white/45">
                                        {formatDate(p.created_at)}
                                    </span>
                                    <span className="text-white/80 tabular-nums">
                                        {(p.amount / 100).toFixed(2)}{' '}
                                        {p.currency}
                                    </span>
                                    {p.status === 'refunded' && (
                                        <span className="text-xs text-amber-200">
                                            {tr('Повернено')}
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </>
    );
}
