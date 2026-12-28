import { Link, usePage } from '@inertiajs/react';
import { Check } from 'lucide-react';
import { PlusBadge } from '@/components/gc/plus';
import { SubscriptionMark } from '@/components/gc/subscription-mark';
import type { Subscription } from '@/components/gc/subscription-mark';
import { LegalShell } from '@/components/legal/legal-shell';
import type { LegalLabels } from '@/components/legal/legal-shell';
import { annualSavings, money } from '@/lib/billing';
import { tr } from '@/lib/i18n';
import { PRODUCT_LABELS } from '@/lib/plus';

type Product = {
    key: string;
    kind:
        | 'plus'
        | 'gift'
        | 'family'
        | 'promo'
        | 'phone'
        | 'balance'
        | 'household'
        | 'studio'
        | 'clan'
        | 'community'
        | 'dev'
        | 'cosmetic';
    name: string;
    price: number;
    days: number;
    recurring: boolean;
};

type Pair = [number | null, number | null];

type Props = {
    locale: string;
    labels: LegalLabels;
    products: Product[];
    /** Знижка на GameCon+ для сім’ї лідерам із власним GameCon+ (%). */
    family_plus_discount: number;
    /** Ліміти [без GameCon+, з GameCon+] з config/plus.php. */
    limits: Record<string, Pair>;
    reactions: number;
};

/** Бонуси з актуальних лімітів: змінили ліміт у config/plus.php — змінився й текст. */
const perks = (limits: Props['limits'], reactions: number): string[] => {
    const plus = (key: string) => limits[key]?.[1] ?? null;
    const list = [
        tr('Значок GameCon+ і колір ніку'),
        tr('GIF-аватар і обкладинка, рамка аватара, кольори профілю'),
    ];
    if (plus('characters') !== null) {
        list.push(
            tr('До {a} персонажів RP і {b} фото в кожного', {
                a: plus('characters') ?? 0,
                b: plus('character_photos') ?? 0,
            }),
        );
    }
    if (plus('pinned_posts') !== null) {
        list.push(
            tr('До {n} закріплених записів', { n: plus('pinned_posts') ?? 0 }),
        );
    }
    if (plus('message_file_mb') !== null) {
        list.push(
            tr('Файли в чатах до {n} МБ', { n: plus('message_file_mb') ?? 0 }),
        );
    }
    if (plus('party_open') !== null) {
        list.push(
            tr('{n} оголошень у «Пошук паті» й підняття раз на добу', {
                n: plus('party_open') ?? 0,
            }),
        );
    }
    if (reactions > 0) {
        list.push(tr('Стікери GameCon+ і ще {n} реакцій', { n: reactions }));
    }

    return list;
};

/** Групи — лише ті, що є в каталозі зараз, у сталому порядку. */
/** Знаки підписок біля назви групи цін. */
const MARKS: Partial<Record<Product['kind'], Subscription>> = {
    plus: 'gamecon',
    household: 'gamecon',
    family: 'gamecon',
    clan: 'clan',
    dev: 'dev',
};

const GROUPS = (): Record<Product['kind'], string> => ({
    plus: 'GameCon+',
    household: tr('GameCon+ на 5 акаунтів'),
    studio: tr('Студія+'),
    clan: tr('Клан+'),
    dev: 'GameCon Dev Pro',
    community: tr('Просування спільноти'),
    cosmetic: tr('Оформлення профілю'),
    family: tr('GameCon+ для сім’ї'),
    gift: tr('Подарунок другу'),
    promo: tr('Просування сервера'),
    phone: tr('Внутрішні номери +777'),
    balance: tr('Поповнення балансу GameCon (передоплата електронних послуг)'),
});

/**
 * Публічна сторінка цін (для гостей). Ціни — з config/plus.php, лише товари в продажу;
 * оплата — карткою через plata by mono.
 */
export default function Pricing({
    locale,
    labels,
    products,
    limits,
    reactions,
    family_plus_discount,
}: Props) {
    const user = usePage().props.auth?.user;
    const { saved, percent } = annualSavings(
        products.find((p) => p.key === 'plus_month')?.price,
        products.find((p) => p.key === 'plus_year')?.price,
    );
    const groups = (Object.keys(GROUPS()) as Product['kind'][])
        .filter((kind) => products.some((p) => p.kind === kind))
        .map((kind) => ({ kind, title: GROUPS()[kind] }));

    return (
        <LegalShell
            active="pricing"
            title={labels.pricing}
            locale={locale}
            labels={labels}
        >
            <section className="gc-solid rounded-2xl p-5 sm:p-9">
                <h1 className="flex items-center gap-2.5 font-display text-xl font-bold text-(--gc-text) sm:text-3xl">
                    <PlusBadge detail className="size-7" />
                    {labels.pricing}
                </h1>
                <p className="mt-2 text-sm text-(--gc-text-2)">
                    {tr(
                        'GameCon безкоштовний. GameCon+ — добровільна підписка з оформленням і зручностями; усе базове лишається безкоштовним.',
                    )}
                </p>
                <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                    {perks(limits, reactions).map((perk) => (
                        <li
                            key={perk}
                            className="flex gap-2 text-sm text-(--gc-text-2)"
                        >
                            <Check className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
                            {perk}
                        </li>
                    ))}
                </ul>

                <nav
                    className="mt-6 flex flex-wrap gap-2"
                    aria-label={labels.pricing}
                >
                    {groups.map((group) => (
                        <a
                            className="gc-solid-2 inline-flex min-h-10 items-center rounded-xl px-3 text-xs font-medium text-(--gc-text) hover:underline"
                            key={group.kind}
                            href={`#prices-${group.kind}`}
                        >
                            {group.title}
                        </a>
                    ))}
                </nav>
                <div className="mt-7 space-y-6">
                    {groups.map((group) => (
                        <div
                            key={group.kind}
                            className="scroll-mt-6"
                            id={`prices-${group.kind}`}
                        >
                            <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-bold text-(--gc-text)">
                                {MARKS[group.kind] && (
                                    <SubscriptionMark
                                        kind={MARKS[group.kind]}
                                        className="size-5"
                                    />
                                )}
                                {group.kind === 'clan' && (
                                    <SubscriptionMark
                                        kind="guild"
                                        className="size-5"
                                    />
                                )}
                                {group.title}
                            </h2>
                            <ul className="gc-solid-2 divide-y divide-current/10 rounded-2xl">
                                {products
                                    .filter((p) => p.kind === group.kind)
                                    .map((p) => (
                                        <li
                                            key={p.key}
                                            className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm"
                                        >
                                            <span className="min-w-0 flex-1 text-(--gc-text-2)">
                                                {PRODUCT_LABELS()[p.key] ??
                                                    p.name}
                                                {p.key === 'plus_year' &&
                                                    percent > 0 && (
                                                        <span className="ml-2 inline-block rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                                                            −{percent}%
                                                        </span>
                                                    )}
                                                {p.key === 'plus_year' &&
                                                    saved > 0 && (
                                                        <span className="mt-1 block text-xs text-(--gc-text-2)">
                                                            {tr(
                                                                'Економія за рік проти 12 місячних платежів — {sum}',
                                                                {
                                                                    sum: money(
                                                                        saved,
                                                                    ),
                                                                },
                                                            )}
                                                        </span>
                                                    )}
                                                {![
                                                    'cosmetic',
                                                    'phone',
                                                    'balance',
                                                ].includes(p.kind) &&
                                                    p.days > 0 && (
                                                        <span className="mt-1 block text-xs text-(--gc-text-2)">
                                                            {tr(
                                                                'Термін у днях — {n}',
                                                                { n: p.days },
                                                            )}
                                                        </span>
                                                    )}
                                            </span>
                                            <span className="font-semibold text-(--gc-text) tabular-nums">
                                                {p.price.toLocaleString(
                                                    'uk-UA',
                                                )}{' '}
                                                ₴
                                            </span>
                                            <span className="w-full text-xs text-(--gc-text-2) sm:w-auto">
                                                {p.recurring
                                                    ? tr(
                                                          'автопродовження за бажанням',
                                                      )
                                                    : tr('разова оплата')}
                                            </span>
                                        </li>
                                    ))}
                            </ul>
                            {group.kind === 'family' &&
                                family_plus_discount > 0 && (
                                    <p className="mt-2 text-xs leading-relaxed text-(--gc-text-2)">
                                        {tr(
                                            '−{n}% для лідерів із власним GameCon+: якщо лідер сім’ї сам має GameCon+, GameCon+ для сім’ї коштує на {n}% менше — і при першій оплаті, і при автопродовженні, поки його підписка активна.',
                                            { n: family_plus_discount },
                                        )}
                                    </p>
                                )}
                        </div>
                    ))}
                </div>

                <p className="mt-6 text-xs text-(--gc-text-2)">
                    {tr(
                        'Ціни сайту в гривнях. Остаточну суму зі знижками та списанням з балансу ви побачите перед підтвердженням. На сайті та в застосунку прямого завантаження карткові платежі обробляє plata by mono. У версії з Google Play ціни й умови показує Google Play.',
                    )}{' '}
                    <Link
                        href={`/terms?lang=${locale}`}
                        className="font-medium underline"
                    >
                        {labels.terms}
                    </Link>{' '}
                    ·{' '}
                    <Link
                        href={`/refund-policy?lang=${locale}`}
                        className="font-medium underline"
                    >
                        {labels.refund}
                    </Link>
                    .
                </p>
                <Link
                    href={user ? '/plus' : '/register'}
                    className="mt-3.5 inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                >
                    {user ? tr('Оформити GameCon+') : tr('Зареєструватися')}
                </Link>
            </section>
        </LegalShell>
    );
}
