import { Head, Link } from '@inertiajs/react';
import { Check, ChevronDown, Minus, Radio } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import type { GiftClan } from '@/components/billing/group-gift';
import { PlusTabs } from '@/components/billing/plus-tabs';
import { SubscriptionMark } from '@/components/gc/subscription-mark';
import type { Subscription } from '@/components/gc/subscription-mark';
import { annualSavings, openPurchase } from '@/lib/billing';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { usePlugin } from '@/lib/plugins';

type Kind = 'plus' | 'family' | 'household' | 'clan' | 'studio' | 'dev';
type Product = {
    key: string;
    kind: Kind;
    name: string;
    price: number;
    days: number;
};
type Pair = [number | null, number | null];
type Bots = {
    commands: number;
    keywords: number;
    schedule: number;
    filter: number;
};

type Props = {
    products: Product[];
    limits: Record<string, Pair>;
    reactions: number;
    frames: number;
    themes: number;
    family_discount: number;
    trial_days: number;
    state: { active: boolean; trial: boolean };
    clans: GiftClan[];
    clan_members: Pair;
    restream: Pair;
    costream: Pair;
    dev: {
        active: boolean;
        apps: number | null;
        rate: number | null;
        ai_quota: number | null;
        free: { apps: number; rate: number; bots: Bots };
        bots: Bots | null;
    } | null;
    studio: boolean;
};

type Cell = boolean | string;
type Row = [label: string, free: Cell, paid: Cell];
type Block = {
    id: string;
    mark: ReactNode;
    name: string;
    rows: Row[];
};

const uah = (n: number) => `${n.toLocaleString('uk-UA')} ₴`;
const cta =
    'inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-semibold transition';
const solid = cn(cta, 'bg-primary text-primary-foreground hover:opacity-90');
const quiet = cn(cta, 'gc-solid-2 text-(--gc-text) hover:bg-(--gc-l3)');

function Value({ v }: { v: Cell }) {
    if (v === true)
        return (
            <Check
                className="mx-auto size-5 text-emerald-600 dark:text-emerald-400"
                aria-label={tr('Так')}
            />
        );
    if (v === false)
        return (
            <Minus
                className="mx-auto size-4 text-(--gc-text-2) opacity-50"
                aria-label={tr('Ні')}
            />
        );

    return <span className="font-semibold tabular-nums">{v}</span>;
}

function Plan({
    mark,
    name,
    who,
    price,
    note,
    gives,
    children,
}: {
    mark: Subscription;
    name: string;
    who: string;
    price: number | null;
    note?: ReactNode;
    gives: string[];
    children: ReactNode;
}) {
    return (
        <section className="gc-solid flex flex-col rounded-2xl p-5">
            <SubscriptionMark kind={mark} detail className="size-12" />
            <h2 className="mt-3 font-display text-xl font-bold text-(--gc-text)">
                {name}
            </h2>
            <p className="mt-1 text-sm text-(--gc-text-2)">{who}</p>
            <p className="mt-4 font-display text-3xl font-bold text-(--gc-text) tabular-nums">
                {price === null ? '—' : uah(price)}
                <span className="ml-1.5 text-sm font-medium text-(--gc-text-2)">
                    {tr('/ місяць')}
                </span>
            </p>
            <div className="min-h-6 text-sm text-(--gc-text-2)">{note}</div>
            <ul className="mt-3 mb-5 space-y-2 text-sm text-(--gc-text)">
                {gives.map((line) => (
                    <li key={line} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-(--gc-text-2)" />
                        {line}
                    </li>
                ))}
            </ul>
            <div className="mt-auto space-y-2">{children}</div>
        </section>
    );
}

/** Кнопка для клану чи гільдії: свій — підключити, чужий — подарувати, немає — подивитися каталог. */
function GroupAction({ list, type }: { list: GiftClan[]; type: Subscription }) {
    const [id, setId] = useState(
        (list.find((c) => c.mine) ?? list[0])?.id ?? 0,
    );
    const picked = list.find((c) => c.id === id);
    if (!picked) {
        return (
            <Link href="/clans" className={quiet}>
                {type === 'guild'
                    ? tr('Знайти гільдію')
                    : tr('Знайти або створити клан')}
            </Link>
        );
    }

    return (
        <>
            {list.length > 1 ? (
                <select
                    value={id}
                    onChange={(e) => setId(Number(e.target.value))}
                    aria-label={tr('Для кого')}
                    className="gc-solid-2 h-11 w-full rounded-xl px-3 text-sm text-(--gc-text)"
                >
                    {list.map((c) => (
                        <option key={c.id} value={c.id}>
                            {c.name}
                        </option>
                    ))}
                </select>
            ) : (
                <p className="truncate text-sm text-(--gc-text-2)">
                    {picked.name}
                    {picked.until &&
                        ` · ${tr('діє до {date}', { date: formatDate(picked.until) })}`}
                </p>
            )}
            <button
                type="button"
                className={solid}
                onClick={() =>
                    openPurchase({
                        product: 'clan_month',
                        extra: {
                            clan_id: picked.id,
                            ...(picked.mine ? {} : { as_gift: 1 }),
                        },
                    })
                }
            >
                {!picked.mine
                    ? tr('Подарувати')
                    : picked.until
                      ? tr('Продовжити')
                      : tr('Підключити')}
            </button>
        </>
    );
}

/** «Усі підписки»: кому яка, скільки коштує й що змінює — простими словами, без дрібного шрифту. */
export default function PlusCompare(props: Props) {
    const livecastOn = usePlugin('livecast');
    const { products, limits, state, dev } = props;
    const price = (key: string) =>
        products.find((p) => p.key === key)?.price ?? null;
    const has = (kind: Kind) => products.some((p) => p.kind === kind);
    const month = price('plus_month');
    const year = price('plus_year');
    const { percent } = annualSavings(month ?? undefined, year ?? undefined);
    const lim = (key: string, i: 0 | 1): string => {
        const v = limits[key]?.[i];

        return v === null || v === undefined ? tr('стандарт') : String(v);
    };
    const pair = (label: string, p: Pair): Row => [
        label,
        tr('до {n}', { n: p[0] ?? 0 }),
        tr('до {n}', { n: p[1] ?? 0 }),
    ];
    const members = props.clan_members;
    const clans = props.clans.filter((c) => c.type === 'clan');
    const guilds = props.clans.filter((c) => c.type === 'guild');
    const groupGives = [
        tr('До {a} учасників замість {b}', {
            a: members[1] ?? 0,
            b: members[0] ?? 0,
        }),
        tr('Значок на картці в каталозі'),
        tr('Діє для всіх учасників одразу'),
    ];

    const blocks: Block[] = [
        {
            id: 'gamecon',
            mark: <SubscriptionMark detail className="size-7" />,
            name: 'GameCon+',
            rows: [
                [tr('Значок біля імені'), false, true],
                [tr('Колір і анімація ніку'), false, true],
                [tr('Рамки аватара (з рухом)'), false, String(props.frames)],
                [tr('Ексклюзивні теми профілю'), false, String(props.themes)],
                [tr('GIF-аватар і відеообкладинка'), false, true],
                [tr('Власна роль-підпис біля ніку'), false, true],
                [
                    tr('Персонажі RP'),
                    lim('characters', 0),
                    lim('characters', 1),
                ],
                [
                    tr('Фото в персонажа'),
                    lim('character_photos', 0),
                    lim('character_photos', 1),
                ],
                [
                    tr('Закріплені записи'),
                    lim('pinned_posts', 0),
                    lim('pinned_posts', 1),
                ],
                [
                    tr('Файли в чатах, МБ'),
                    lim('message_file_mb', 0),
                    lim('message_file_mb', 1),
                ],
                [
                    tr('Оголошення «Пошук паті»'),
                    lim('party_open', 0),
                    lim('party_open', 1),
                ],
                [tr('Підняти своє паті нагору'), false, tr('раз на добу')],
                [tr('Додаткові реакції'), false, `+${props.reactions}`],
                [tr('Набори стікерів GameCon+'), false, true],
            ],
        },
    ];
    if (has('clan')) {
        blocks.push({
            id: 'clan',
            mark: (
                <span className="flex gap-1">
                    <SubscriptionMark kind="clan" detail className="size-7" />
                    <SubscriptionMark kind="guild" detail className="size-7" />
                </span>
            ),
            name: tr('Клан+ і Гільдія+'),
            rows: [
                pair(tr('Учасники'), members),
                [tr('Значок на картці в каталозі'), false, true],
                [tr('Чат, голосові кімнати, заходи, ліга'), true, true],
            ],
        });
    }
    if (dev) {
        const b = dev.bots;
        blocks.push({
            id: 'dev',
            mark: <SubscriptionMark kind="dev" detail className="size-7" />,
            name: 'Dev Pro',
            rows: [
                ...(b
                    ? ([
                          [
                              tr('Команди бота'),
                              String(dev.free.bots.commands),
                              String(b.commands),
                          ],
                          [
                              tr('Автовідповіді бота'),
                              String(dev.free.bots.keywords),
                              String(b.keywords),
                          ],
                          [
                              tr('Пости бота за розкладом'),
                              dev.free.bots.schedule
                                  ? String(dev.free.bots.schedule)
                                  : false,
                              String(b.schedule),
                          ],
                      ] as Row[])
                    : []),
                ...(dev.apps !== null
                    ? ([
                          [
                              tr('Застосунки'),
                              String(dev.free.apps),
                              String(dev.apps),
                          ],
                      ] as Row[])
                    : []),
                ...(dev.rate !== null
                    ? ([
                          [
                              tr('Запити до API за хвилину'),
                              String(dev.free.rate),
                              String(dev.rate),
                          ],
                      ] as Row[])
                    : []),
                ...(dev.ai_quota !== null
                    ? ([
                          [
                              tr('ШІ-відповіді на місяць'),
                              false,
                              String(dev.ai_quota),
                          ],
                      ] as Row[])
                    : []),
            ],
        });
    }
    if (has('family')) {
        blocks.push({
            id: 'family',
            mark: <SubscriptionMark detail className="size-7" />,
            name: tr('GameCon+ для сім’ї'),
            rows: [
                [tr('Виділена картка сім’ї в каталозі'), false, true],
                [tr('Власні кольори сторінки сім’ї'), false, true],
                [
                    tr('Голосові кімнати сім’ї'),
                    lim('family_voice_rooms', 0),
                    lim('family_voice_rooms', 1),
                ],
            ],
        });
    }
    if (has('studio')) {
        blocks.push({
            id: 'studio',
            mark: <Radio className="size-6 text-(--gc-text)" />,
            name: tr('Студія+'),
            rows: [
                pair(tr('Платформи для рестріму'), props.restream),
                pair(tr('Стримери в спільному ефірі'), [
                    (props.costream[0] ?? 0) + 1,
                    (props.costream[1] ?? 0) + 1,
                ]),
            ],
        });
    }

    const more = (
        [
            has('household') && [
                tr('GameCon+ на 5 акаунтів'),
                tr('Для вас і чотирьох друзів. Дешевше, ніж п’ять окремих.'),
                price('household_month'),
                '/plus#household',
            ],
            has('family') && [
                tr('GameCon+ для сім’ї'),
                props.family_discount > 0
                    ? tr(
                          'Для RP-сім’ї, підключає лідер. З власним GameCon+ — на {n}% дешевше.',
                          { n: props.family_discount },
                      )
                    : tr('Для RP-сім’ї, підключає лідер.'),
                price('family_month'),
                '/plus#family',
            ],
            has('studio') && [
                tr('Студія+'),
                tr('Для стримерів: ефір одразу на кілька платформ.'),
                price('studio_month'),
                livecastOn ? '/livecast?tab=plus' : '/plus',
            ],
        ] as (false | [string, string, number | null, string])[]
    ).filter((row) => row !== false);

    const faq: [string, string][] = [
        [
            tr('Чи стане щось платним, якщо нічого не купувати?'),
            tr(
                'Ні. Стрічка, чати, дзвінки, сім’ї, клани, кіно й музика лишаються безкоштовними. Підписки додають оформлення, місце й зручності.',
            ),
        ],
        [
            tr('Чи спишуться гроші самі?'),
            tr(
                'Лише якщо ви самі ввімкнули автопродовження GameCon+ і зберегли картку. За 3 дні до списання напишемо, скільки й коли. Клан+, Гільдія+, Студія+ і Dev Pro — завжди разова оплата.',
            ),
        ],
        [
            tr('Як скасувати?'),
            tr(
                'Вимкніть автопродовження у вкладці «Оплата й підписки» — один перемикач. Підпискою з Google Play керуйте в Google Play. Доступ діятиме до кінця оплаченого строку.',
            ),
        ],
        [
            tr('Що буде, коли підписка закінчиться?'),
            tr(
                'Оформлення сховається, ліміти стануть звичайними. Створене вами не видаляється, а налаштування повернуться з новою підпискою.',
            ),
        ],
        [
            tr('Чи можна подарувати?'),
            tr(
                'Так: другу — з листівкою й датою вручення, своїй сім’ї, клану чи гільдії — одразу для всіх. Оплата разова.',
            ),
        ],
        [
            tr('Як повернути кошти?'),
            tr(
                'Для добровільного повернення GameCon+ зверніться до підтримки протягом 24 годин після оплати. Програма доступна раз на 90 днів. Законні вимоги розглядаємо окремо. Для покупок у Google Play дивіться розділ 10 політики повернення.',
            ),
        ],
    ];

    return (
        <>
            <Head title={tr('Усі підписки GameCon')} />
            <div className="mx-auto max-w-6xl space-y-5">
                <PlusTabs current="compare" />

                <header className="px-1">
                    <h1 className="font-display text-2xl font-bold text-balance text-(--gc-text) sm:text-3xl">
                        {tr('Яка підписка для чого')}
                    </h1>
                    <p className="mt-2 max-w-2xl text-(--gc-text-2)">
                        {tr(
                            'Кожна відповідає за своє, купувати всі не треба. Усе головне на GameCon працює безкоштовно.',
                        )}
                    </p>
                </header>

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <Plan
                        mark="gamecon"
                        name="GameCon+"
                        who={tr('Для вас і вашого профілю')}
                        price={month}
                        note={
                            year !== null &&
                            tr('або {price} на рік', { price: uah(year) }) +
                                (percent > 0
                                    ? `, ${tr('на {n}% дешевше', { n: percent })}`
                                    : '')
                        }
                        gives={[
                            tr('Колір ніку, рамки, теми, GIF-аватар'),
                            tr('Більше персонажів, фото й файлів'),
                            tr('Додаткові реакції та стікери'),
                        ]}
                    >
                        <Link href="/plus" className={solid}>
                            {state.active
                                ? tr('Мій GameCon+')
                                : state.trial
                                  ? tr('Спробувати {n} днів безкоштовно', {
                                        n: props.trial_days,
                                    })
                                  : tr('Обрати')}
                        </Link>
                    </Plan>
                    {has('clan') && (
                        <>
                            <Plan
                                mark="clan"
                                name={tr('Клан+')}
                                who={tr('Для клану, який росте')}
                                price={price('clan_month')}
                                note={tr('Одна оплата на весь клан')}
                                gives={groupGives}
                            >
                                <GroupAction list={clans} type="clan" />
                            </Plan>
                            <Plan
                                mark="guild"
                                name={tr('Гільдія+')}
                                who={tr('Те саме, але для гільдії')}
                                price={price('clan_month')}
                                note={tr('Одна оплата на всю гільдію')}
                                gives={groupGives}
                            >
                                <GroupAction list={guilds} type="guild" />
                            </Plan>
                        </>
                    )}
                    {dev && (
                        <Plan
                            mark="dev"
                            name="Dev Pro"
                            who={tr('Для тих, хто робить ботів і застосунки')}
                            price={price('dev_pro_month')}
                            gives={[
                                ...(dev.bots
                                    ? [
                                          tr('{n} команд бота замість {m}', {
                                              n: dev.bots.commands,
                                              m: dev.free.bots.commands,
                                          }),
                                      ]
                                    : []),
                                ...(dev.ai_quota !== null
                                    ? [tr('ШІ-відповіді для бота')]
                                    : []),
                                ...(dev.rate !== null
                                    ? [tr('Більше запитів до API')]
                                    : []),
                            ]}
                        >
                            <Link
                                href="/developers/pro"
                                className={dev.active ? quiet : solid}
                            >
                                {dev.active ? tr('Мій Dev Pro') : tr('Обрати')}
                            </Link>
                        </Plan>
                    )}
                </div>

                {more.length > 0 && (
                    <ul className="gc-solid divide-y divide-(--gc-hairline) rounded-2xl px-5">
                        {more.map(([name, text, cost, href]) => (
                            <li key={href}>
                                <Link
                                    href={href}
                                    className="group flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-3.5"
                                >
                                    <span className="font-semibold text-(--gc-text) underline-offset-4 group-hover:underline sm:w-56">
                                        {name}
                                    </span>
                                    <span className="order-last w-full text-sm text-(--gc-text-2) sm:order-none sm:w-auto sm:flex-1">
                                        {text}
                                    </span>
                                    {cost !== null && (
                                        <span className="ml-auto font-semibold text-(--gc-text) tabular-nums">
                                            {uah(cost)}
                                            <span className="ml-1 text-sm font-normal text-(--gc-text-2)">
                                                {tr('/ місяць')}
                                            </span>
                                        </span>
                                    )}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}

                <section className="gc-solid rounded-2xl p-3.5 sm:p-5">
                    <h2 className="px-1.5 font-display text-xl font-bold text-(--gc-text)">
                        {tr('Безкоштовно й з підпискою')}
                    </h2>
                    <table className="mt-3 w-full table-fixed text-sm text-(--gc-text)">
                        <thead>
                            <tr className="text-left text-(--gc-text-2)">
                                <th className="px-1.5 py-2 font-medium">
                                    {tr('Можливість')}
                                </th>
                                <th className="w-[5.5rem] py-2 text-center font-medium sm:w-36">
                                    {tr('Без неї')}
                                </th>
                                <th className="w-[5.5rem] py-2 text-center font-medium sm:w-36">
                                    {tr('З нею')}
                                </th>
                            </tr>
                        </thead>
                        {blocks.map((block) => (
                            <tbody key={block.id}>
                                <tr>
                                    <th
                                        colSpan={3}
                                        scope="colgroup"
                                        className="px-1.5 pt-6 pb-2 text-left"
                                    >
                                        <span className="flex items-center gap-2.5 text-base font-bold">
                                            {block.mark}
                                            {block.name}
                                        </span>
                                    </th>
                                </tr>
                                {block.rows.map(([label, free, paid]) => (
                                    <tr
                                        key={label}
                                        className="border-t border-(--gc-hairline)"
                                    >
                                        <th
                                            scope="row"
                                            className="px-1.5 py-2.5 text-left font-normal"
                                        >
                                            {label}
                                        </th>
                                        <td className="py-2.5 text-center text-(--gc-text-2)">
                                            <Value v={free} />
                                        </td>
                                        <td className="py-2.5 text-center">
                                            <Value v={paid} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        ))}
                    </table>
                </section>

                <section className="gc-solid rounded-2xl p-3.5 sm:p-5">
                    <h2 className="px-1.5 font-display text-xl font-bold text-(--gc-text)">
                        {tr('Часті питання')}
                    </h2>
                    <div className="mt-2 divide-y divide-(--gc-hairline)">
                        {faq.map(([q, a], i) => (
                            <details key={q} open={i === 0} className="group">
                                <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-1.5 py-3.5 font-semibold text-(--gc-text)">
                                    <span className="flex-1">{q}</span>
                                    <ChevronDown className="size-4 shrink-0 text-(--gc-text-2) transition-transform group-open:rotate-180" />
                                </summary>
                                <p className="max-w-3xl px-1.5 pb-4 leading-relaxed text-(--gc-text-2)">
                                    {a}
                                </p>
                            </details>
                        ))}
                    </div>
                    <p className="mt-3 px-1.5 text-sm text-(--gc-text-2)">
                        {tr('Докладно:')}{' '}
                        <Link
                            href="/pricing"
                            className="underline underline-offset-4"
                        >
                            {tr('ціни')}
                        </Link>
                        {', '}
                        <Link
                            href="/refund-policy"
                            className="underline underline-offset-4"
                        >
                            {tr('повернення коштів')}
                        </Link>
                        .
                    </p>
                </section>
            </div>
        </>
    );
}
