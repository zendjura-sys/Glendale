import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    AppWindow,
    Bot,
    Check,
    Gauge,
    LifeBuoy,
    Minus,
    Sparkles,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { tr } from '@/lib/i18n';

type BotLimits = {
    commands: number;
    keywords: number;
    schedule: number;
    filter: number;
};

type Pro = {
    offered: boolean;
    price: number;
    days: number;
    features: { key: string; label: string }[];
    apps: number | null;
    rate: number | null;
    ai_quota: number | null;
    active: boolean;
    until: string | null;
    ai_used: number;
    free: { apps: number; rate: number; bots: BotLimits };
    bots: BotLimits | null;
};

type Feature = {
    icon: ReactNode;
    title: string;
    text: string;
    free: string;
    pro: string;
    extra?: ReactNode;
};

function Stat({ free, pro }: { free: string; pro: string }) {
    return (
        <div className="mt-4 grid grid-cols-2 overflow-hidden rounded-xl border border-white/10 text-sm">
            <div className="bg-white/[0.03] px-3 py-2">
                <p className="text-[11px] tracking-wide text-white/45 uppercase">
                    {tr('Безкоштовно')}
                </p>
                <p className="font-medium text-white/70">{free}</p>
            </div>
            <div className="border-l border-white/10 bg-primary/10 px-3 py-2">
                <p className="text-[11px] tracking-wide text-primary uppercase">
                    Dev Pro
                </p>
                <p className="font-semibold text-white">{pro}</p>
            </div>
        </div>
    );
}

function BotTable({ free, pro }: { free: BotLimits; pro: BotLimits }) {
    const rows: [string, ReactNode, ReactNode][] = [
        [tr('Команди через «/»'), free.commands, pro.commands],
        [tr('Автовідповіді на слова'), free.keywords, pro.keywords],
        [tr('Слова у фільтрі'), free.filter, pro.filter],
        [
            tr('Тайм-аут за заборонені слова'),
            <Minus key="f" className="size-4 text-white/30" />,
            <Check key="p" className="size-4 text-emerald-400" />,
        ],
        [
            tr('Розклад постів'),
            <Minus key="f" className="size-4 text-white/30" />,
            pro.schedule,
        ],
        [
            tr('Випадкові варіанти відповіді'),
            <Minus key="f" className="size-4 text-white/30" />,
            <Check key="p" className="size-4 text-emerald-400" />,
        ],
        [
            tr('ШІ-відповіді в командах'),
            <Minus key="f" className="size-4 text-white/30" />,
            <Check key="p" className="size-4 text-emerald-400" />,
        ],
    ];

    return (
        <table className="mt-4 w-full text-sm">
            <thead>
                <tr className="text-left text-[11px] tracking-wide text-white/45 uppercase">
                    <th className="pb-1.5 font-medium">{tr('Конструктор')}</th>
                    <th className="w-24 pb-1.5 font-medium">
                        {tr('Безкоштовно')}
                    </th>
                    <th className="w-20 pb-1.5 font-medium text-primary">
                        Dev Pro
                    </th>
                </tr>
            </thead>
            <tbody>
                {rows.map(([label, f, p]) => (
                    <tr key={label} className="border-t border-white/[0.06]">
                        <td className="py-1.5 text-white/75">{label}</td>
                        <td className="py-1.5 text-white/60 tabular-nums">
                            {f}
                        </td>
                        <td className="py-1.5 font-semibold text-white tabular-nums">
                            {p}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/** /developers/pro: що дає GameCon Dev Pro — кожна функція окремо, порівняння й оплата. */
export default function DeveloperPro({ pro }: { pro: Pro }) {
    const { auth } = usePage().props;
    const [agree, setAgree] = useState(false);
    const [busy, setBusy] = useState(false);
    const on = (key: string) => pro.features.some((f) => f.key === key);

    const features: (Feature & { key: string })[] = [];
    if (on('bots') && pro.bots) {
        features.push({
            key: 'bots',
            icon: <Bot className="size-5" />,
            title: tr('Конструктор ботів без обмежень'),
            text: tr(
                'Збирайте бота для сім’ї, клану, гільдії чи спільноти без коду: більше команд і автовідповідей, пости за розкладом, випадкові варіанти відповіді й відповіді від ШІ.',
            ),
            free: '',
            pro: '',
            extra: <BotTable free={pro.free.bots} pro={pro.bots} />,
        });
    }
    if (on('apps') && pro.apps !== null) {
        features.push({
            key: 'apps',
            icon: <AppWindow className="size-5" />,
            title: tr('Більше застосунків'),
            text: tr(
                'Окремий застосунок на кожен сайт, бота чи ігровий сервер — зі своїми ключами, вебхуками й списком людей, що підключилися.',
            ),
            free: tr('до {n} застосунків', { n: pro.free.apps }),
            pro: tr('до {n} застосунків', { n: pro.apps }),
        });
    }
    if (on('rate') && pro.rate !== null) {
        features.push({
            key: 'rate',
            icon: <Gauge className="size-5" />,
            title: tr('Вищий ліміт запитів API'),
            text: tr(
                'Для навантажених інтеграцій: синхронізація профілів, таблиці лідерів, статистика серверів. Ліміт діє на всі ваші застосунки разом.',
            ),
            free: tr('{n} запитів за хвилину', { n: pro.free.rate }),
            pro: tr('{n} запитів за хвилину', { n: pro.rate }),
        });
    }
    if (on('ai') && pro.ai_quota !== null) {
        features.push({
            key: 'ai',
            icon: <Sparkles className="size-5" />,
            title: tr('ШІ-відповіді для форуму й ботів'),
            text: tr(
                'Готові відповіді від ШІ у ваших ботах і через API: POST /api/developer/v1/server/ai/reply. Ключі ШІ не потрібні — усе працює на стороні GameCon.',
            ),
            free: tr('немає'),
            pro: tr('{n} відповідей на місяць', { n: pro.ai_quota }),
        });
    }
    if (on('support')) {
        features.push({
            key: 'support',
            icon: <LifeBuoy className="size-5" />,
            title: tr('Пріоритет у підтримці'),
            text: tr(
                'Ваші звернення щодо API, ботів і застосунків розглядаємо першими.',
            ),
            free: tr('загальна черга'),
            pro: tr('першими в черзі'),
        });
    }

    const buy = () =>
        router.post(
            '/developers/pro',
            { consent: true },
            {
                preserveScroll: true,
                onStart: () => setBusy(true),
                onFinish: () => setBusy(false),
            },
        );

    return (
        <>
            <Head title="GameCon Dev Pro" />
            <div className="mx-auto max-w-4xl space-y-5">
                <Link
                    href="/developers"
                    className="text-sm text-white/50 hover:text-white"
                >
                    ← {tr('Розробникам')}
                </Link>

                <section className="grid gap-5 md:grid-cols-[1fr_300px] md:items-start">
                    <div className="space-y-3 pt-1">
                        <p className="flex items-center gap-2 text-sm font-semibold text-primary">
                            <Sparkles className="size-4" />
                            GameCon Dev Pro
                        </p>
                        <h1 className="font-display text-3xl leading-tight font-bold text-balance text-white md:text-4xl">
                            {tr(
                                'Більше простору для ваших ботів, застосунків і інтеграцій',
                            )}
                        </h1>
                        <p className="max-w-xl text-white/60">
                            {tr(
                                'Безкоштовного вистачає, щоб почати. Dev Pro знімає обмеження, коли бот чи сервіс росте: більше команд, застосунків і запитів, ШІ та пріоритетна підтримка.',
                            )}
                        </p>
                    </div>

                    <aside className="gc-solid space-y-3 rounded-2xl p-4">
                        {pro.active && pro.until && (
                            <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
                                {tr('Dev Pro діє до {date}', {
                                    date: new Date(
                                        pro.until,
                                    ).toLocaleDateString(),
                                })}
                            </p>
                        )}
                        <p className="flex items-baseline gap-1.5">
                            <span className="font-display text-4xl font-bold text-white tabular-nums">
                                {pro.price}
                            </span>
                            <span className="text-white/60">
                                {tr('₴ за {days} днів', { days: pro.days })}
                            </span>
                        </p>
                        {!pro.offered ? (
                            <p className="text-sm text-white/60">
                                {tr('Зараз Dev Pro не продається.')}
                            </p>
                        ) : auth.user ? (
                            <>
                                <label className="flex items-start gap-2 text-xs text-white/60">
                                    <input
                                        type="checkbox"
                                        checked={agree}
                                        onChange={(e) =>
                                            setAgree(e.target.checked)
                                        }
                                        className="mt-0.5"
                                    />
                                    {tr(
                                        'Прошу почати надання послуги одразу після оплати.',
                                    )}
                                </label>
                                <button
                                    type="button"
                                    disabled={busy || !agree}
                                    onClick={buy}
                                    className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                                >
                                    {pro.active
                                        ? tr('Продовжити на {days} днів', {
                                              days: pro.days,
                                          })
                                        : tr('Підключити Dev Pro')}
                                </button>
                            </>
                        ) : (
                            <Link
                                href="/login"
                                className="block w-full rounded-xl bg-primary px-4 py-2.5 text-center text-sm font-semibold text-white"
                            >
                                {tr('Увійдіть, щоб підключити')}
                            </Link>
                        )}
                        <p className="text-xs leading-relaxed text-white/45">
                            {tr(
                                'Разова оплата карткою через банк, без автосписань. Продовження додає {days} днів до поточного строку.',
                                { days: pro.days },
                            )}
                        </p>
                        {pro.active && pro.ai_quota !== null && (
                            <p className="text-xs text-white/50">
                                {tr(
                                    'ШІ-відповідей цього місяця: {used} з {quota}',
                                    {
                                        used: pro.ai_used,
                                        quota: pro.ai_quota,
                                    },
                                )}
                            </p>
                        )}
                    </aside>
                </section>

                <section className="space-y-3">
                    <h2 className="font-display text-xl font-bold text-white">
                        {tr('Що входить у підписку')}
                    </h2>
                    <div className="grid gap-3 md:grid-cols-2">
                        {features.map((f) => (
                            <article
                                key={f.key}
                                className={`gc-solid rounded-2xl p-4 ${f.key === 'bots' ? 'md:col-span-2' : ''}`}
                            >
                                <div className="flex items-center gap-2.5">
                                    <span className="grid size-9 place-items-center rounded-xl bg-primary/15 text-primary">
                                        {f.icon}
                                    </span>
                                    <h3 className="font-semibold text-white">
                                        {f.title}
                                    </h3>
                                </div>
                                <p className="mt-2 text-sm leading-relaxed text-white/60">
                                    {f.text}
                                </p>
                                {f.extra ?? <Stat free={f.free} pro={f.pro} />}
                            </article>
                        ))}
                    </div>
                    {features.length === 0 && (
                        <p className="text-sm text-white/50">
                            {tr('Склад підписки ще не налаштовано.')}
                        </p>
                    )}
                </section>

                <section className="gc-solid-2 space-y-3 rounded-2xl p-4 text-sm">
                    <h2 className="font-semibold text-white">
                        {tr('Питання')}
                    </h2>
                    {[
                        [
                            tr('Що буде, коли строк закінчиться?'),
                            tr(
                                'Боти й застосунки продовжать працювати з безкоштовними лімітами: зайві команди, автовідповіді й розклад тимчасово вимкнуться, але нічого не видаляється. Після продовження все повернеться.',
                            ),
                        ],
                        [
                            tr('Чи можна купити в застосунку Android?'),
                            tr(
                                'Dev Pro підключається лише на сайті. Боти, створені на сайті, працюють і в застосунку.',
                            ),
                        ],
                        [
                            tr('Потрібен свій сервер?'),
                            tr(
                                'Ні. Бот із конструктора працює на GameCon. Свій сервер чи VDS потрібен лише тим, хто пише бота кодом.',
                            ),
                        ],
                    ].map(([q, a]) => (
                        <div key={q}>
                            <p className="font-medium text-white/85">{q}</p>
                            <p className="mt-0.5 text-white/55">{a}</p>
                        </div>
                    ))}
                    <p className="text-white/45">
                        <Link
                            href="/developers/bots"
                            className="text-primary hover:underline"
                        >
                            {tr('Документація ботів')}
                        </Link>
                    </p>
                </section>
            </div>
        </>
    );
}
