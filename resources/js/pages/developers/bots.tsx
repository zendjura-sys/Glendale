import { Head, Link, router, usePage } from '@inertiajs/react';
import { Blocks, Code2, Copy, Download, FileCode2, Server } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import type { BuilderConfig } from '@/components/developers/bot-builder';
import { BotSimulator, chipsFor } from '@/components/developers/bot-simulator';
import type { SimResult } from '@/components/developers/bot-simulator';
import { api as request } from '@/lib/api';
import { tr } from '@/lib/i18n';

type Props = {
    base: string;
    permissions: { bit: string; label: string }[];
    default_permissions: string;
    events: Record<string, string>;
    limits: {
        free: { commands: number; keywords: number; schedule: number };
        pro: { commands: number; keywords: number; schedule: number };
        app: number;
    };
    templates: CodeTemplate[];
    examples: Example[];
};

type Example = {
    key: string;
    name: string;
    description: string;
    config: Partial<BuilderConfig>;
};

type CodeTemplate = {
    key: string;
    name: string;
    description: string;
    run: string;
    files: string[];
    main: string;
    code: string;
};

const SECTIONS = [
    ['examples', tr('Спробувати зараз')],
    ['start', 'Швидкий старт'],
    ['templates', 'Шаблони коду'],
    ['auth', 'Авторизація'],
    ['objects', 'Групи, канали, id'],
    ['permissions', 'Права'],
    ['commands', 'Команди «/»'],
    ['interactions', 'Взаємодії'],
    ['messages', 'Повідомлення'],
    ['gateway', tr('Шлюз і gamecon.js')],
    ['events', 'Події'],
    ['node', 'Приклад: Node.js'],
    ['python', 'Приклад: Python'],
    ['vds', tr('Розміщення на VDS')],
    ['limits', 'Ліміти'],
] as const;

function Code({ children }: { children: string }) {
    return (
        <div className="group relative">
            <pre className="overflow-x-auto rounded-xl bg-black/40 p-3 font-mono text-[12.5px] leading-relaxed text-white/85">
                {children}
            </pre>
            <button
                type="button"
                aria-label={tr('Копіювати')}
                onClick={() => {
                    void navigator.clipboard?.writeText(children);
                    toast.success(tr('Скопійовано.'));
                }}
                className="absolute top-2 right-2 rounded-lg bg-white/10 p-1.5 text-white/70 opacity-0 transition group-hover:opacity-100 hover:bg-white/20"
            >
                <Copy className="size-3.5" />
            </button>
        </div>
    );
}

function Section({
    id,
    title,
    children,
}: {
    id: string;
    title: string;
    children: ReactNode;
}) {
    return (
        <section
            id={id}
            className="gc-solid scroll-mt-24 space-y-3 rounded-2xl p-4 text-sm leading-relaxed text-white/75"
        >
            <h2 className="font-display text-xl font-bold text-white">
                {title}
            </h2>
            {children}
        </section>
    );
}

function Table({ rows, head }: { head: string[]; rows: ReactNode[][] }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
                <thead className="text-white/50">
                    <tr>
                        {head.map((h) => (
                            <th key={h} className="py-1.5 pr-4 font-medium">
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                    {rows.map((row, i) => (
                        <tr key={i}>
                            {row.map((cell, j) => (
                                <td key={j} className="py-1.5 pr-4 align-top">
                                    {cell}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/** Готові боти конструктора: як зібрано крок за кроком і пробний чат поруч. */
function Examples({ examples }: { examples: Example[] }) {
    const user = usePage().props.auth.user;
    const [key, setKey] = useState(examples[0]?.key ?? '');
    const [busy, setBusy] = useState(false);
    const current = examples.find((e) => e.key === key) ?? examples[0];
    if (!current) return null;
    const { commands = [], keywords = [], welcome, filter } = current.config;
    const words = (filter?.words ?? []).slice(0, 6);
    const says = (reply: BuilderConfig['commands'][number]['reply']) =>
        [reply.content, reply.embed?.title, reply.embed?.description]
            .filter(Boolean)
            .join('\n');
    const steps: { title: string; text: string; buttons?: string[] }[] = [
        ...commands.map((c) => ({
            title: tr('Команда /{name}', { name: c.name }),
            text: says(c.reply),
            buttons: (c.reply.buttons ?? []).map((b) => b.label),
        })),
        ...keywords.map((k) => ({
            title: tr('Автовідповідь на «{text}»', { text: k.text }),
            text: says(k.reply),
        })),
        ...(words.length > 0
            ? [{ title: tr('Фільтр слів'), text: words.join(', ') }]
            : []),
        ...(welcome ? [{ title: tr('Привітання'), text: says(welcome) }] : []),
    ];

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
                {examples.map((e) => (
                    <button
                        key={e.key}
                        type="button"
                        aria-pressed={e.key === current.key}
                        onClick={() => setKey(e.key)}
                        className={
                            e.key === current.key
                                ? 'rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground'
                                : 'gc-soft-btn rounded-xl px-3 py-2 text-sm font-medium'
                        }
                    >
                        {tr(e.name)}
                    </button>
                ))}
            </div>
            <p>{tr(current.description)}</p>
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 space-y-3">
                    <ol className="space-y-3">
                        {steps.map((step, i) => (
                            <li key={step.title} className="flex gap-3">
                                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                                    {i + 1}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="font-semibold text-foreground">
                                        {step.title}
                                    </p>
                                    <p className="mt-0.5 text-[13px] break-words whitespace-pre-wrap text-muted-foreground">
                                        {step.text}
                                    </p>
                                    {(step.buttons ?? []).length > 0 && (
                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                            {tr('Кнопки')}:{' '}
                                            {step.buttons?.join(' · ')}
                                        </p>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ol>
                    <p className="text-xs text-muted-foreground">
                        {tr(
                            'У фігурних дужках — змінні: бот підставить ім’я, назву групи, випадкове число чи варіант.',
                        )}
                    </p>
                    {user && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                                router.post(
                                    '/developers/bots/from-example',
                                    { example: current.key },
                                    {
                                        onStart: () => setBusy(true),
                                        onFinish: () => setBusy(false),
                                        onError: (errors) =>
                                            toast.error(
                                                Object.values(errors)[0],
                                            ),
                                    },
                                )
                            }
                            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                        >
                            {tr('Взяти цього бота собі')}
                        </button>
                    )}
                </div>
                {user ? (
                    <BotSimulator
                        key={current.key}
                        name={tr(current.name)}
                        chips={chipsFor(current.config)}
                        ask={(input) =>
                            request<SimResult>('POST', '/developers/bots/try', {
                                example: current.key,
                                ...input,
                            })
                        }
                    />
                ) : (
                    <p className="gc-solid-2 rounded-2xl p-5 text-center">
                        <Link
                            href="/login"
                            className="font-semibold text-primary hover:underline"
                        >
                            {tr('Увійдіть')}
                        </Link>{' '}
                        {tr('— і напишіть боту просто тут.')}
                    </p>
                )}
            </div>
        </div>
    );
}

/** Стартові проєкти: вибір мови, файли, головний файл і завантаження .zip. */
function Templates({ templates }: { templates: CodeTemplate[] }) {
    const [key, setKey] = useState(templates[0]?.key ?? '');
    const current = templates.find((t) => t.key === key) ?? templates[0];

    if (!current) {
        return null;
    }

    return (
        <div className="space-y-3">
            <div
                role="tablist"
                aria-label={tr('Мова')}
                className="gc-solid-2 inline-flex gap-1 rounded-xl p-1"
            >
                {templates.map((t) => (
                    <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={t.key === current.key}
                        onClick={() => setKey(t.key)}
                        className={
                            t.key === current.key
                                ? 'rounded-lg bg-primary px-3 py-1 text-sm font-medium text-white'
                                : 'rounded-lg px-3 py-1 text-sm text-white/65 hover:bg-white/10 hover:text-white'
                        }
                    >
                        {t.name}
                    </button>
                ))}
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <p className="max-w-xl">{tr(current.description)}</p>
                <a
                    href={`/developers/bots/templates/${current.key}.zip`}
                    download
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-semibold text-white hover:brightness-110"
                >
                    <Download className="size-4" />
                    {tr('Завантажити .zip')}
                </a>
            </div>
            <div className="grid gap-3 md:grid-cols-[200px_1fr]">
                <ul
                    aria-label={tr('Файли проєкту')}
                    className="space-y-0.5 font-mono text-[12px] text-white/60"
                >
                    {current.files.map((file) => (
                        <li
                            key={file}
                            className={
                                file === current.main
                                    ? 'flex items-center gap-1.5 text-sky-300'
                                    : 'flex items-center gap-1.5'
                            }
                        >
                            <FileCode2 className="size-3.5 shrink-0" />
                            {file}
                        </li>
                    ))}
                </ul>
                <div className="min-w-0 space-y-2">
                    <p className="text-xs text-white/50">
                        {current.main} — {tr('команди бота: додайте свою тут')}
                    </p>
                    <Code>{current.code}</Code>
                </div>
            </div>
            <p className="text-xs text-white/50">{tr('Запуск')}:</p>
            <Code>{`cp .env.example .env   # ${tr('ID застосунку, токен і публічний ключ з порталу')}
${current.run}`}</Code>
        </div>
    );
}

const mono = (text: string) => (
    <code className="font-mono text-sky-300">{text}</code>
);

/** Документація ботів для профі: власний код на своєму сервері чи VDS. */
export default function BotDocs({
    base,
    permissions,
    default_permissions,
    events,
    limits,
    templates,
    examples,
}: Props) {
    const api = `${base}/api/bot/v10`;

    return (
        <>
            <Head title={tr('Боти: документація')} />
            <div className="mx-auto max-w-4xl space-y-3.5">
                <header className="space-y-2">
                    <Link
                        href="/developers"
                        className="text-sm text-white/50 hover:text-white"
                    >
                        ← {tr('Розробникам')}
                    </Link>
                    <h1 className="font-display text-3xl font-bold text-white">
                        {tr('Боти GameCon')}
                    </h1>
                    <p className="text-white/60">
                        {tr(
                            'Боти працюють у сім’ях, кланах, гільдіях, спільнотах і в особистих повідомленнях: команди «/», картки, кнопки, модерація й події в реальному часі. Пишіть будь-якою мовою або беріть готову бібліотеку gamecon.js.',
                        )}
                    </p>
                </header>

                <div className="grid gap-2 sm:grid-cols-2">
                    <div className="gc-solid rounded-2xl p-4">
                        <p className="flex items-center gap-2 font-semibold text-white">
                            <Blocks className="size-4 text-primary" />
                            {tr('Початківцям — конструктор')}
                        </p>
                        <p className="mt-1 text-sm text-white/60">
                            {tr(
                                'Без коду й сервера: бот працює на GameCon. Команди, картки, кнопки, автовідповіді, привітання; з Dev Pro — розклад і ШІ.',
                            )}
                        </p>
                        <a
                            href="#examples"
                            className="mt-2 inline-block text-sm text-sky-400 hover:underline"
                        >
                            {tr('Спробувати готового бота')} →
                        </a>
                    </div>
                    <div className="gc-solid rounded-2xl p-4">
                        <p className="flex items-center gap-2 font-semibold text-white">
                            <Code2 className="size-4 text-primary" />
                            {tr('Профі — власний код')}
                        </p>
                        <p className="mt-1 text-sm text-white/60">
                            {tr(
                                'Будь-яка мова й логіка на вашому сервері чи VDS. Нижче — усе, що потрібно: API, підпис, приклади й розгортання.',
                            )}
                        </p>
                        <a
                            href="#templates"
                            className="mt-2 inline-block text-sm text-sky-400 hover:underline"
                        >
                            {tr('Шаблони коду: Node.js, Python, PHP')} →
                        </a>
                    </div>
                </div>

                <nav
                    aria-label={tr('Зміст')}
                    className="gc-solid-2 flex flex-wrap gap-1 rounded-xl p-1.5 text-xs"
                >
                    {SECTIONS.map(([id, label]) => (
                        <a
                            key={id}
                            href={`#${id}`}
                            className="rounded-lg px-2.5 py-1 text-white/65 hover:bg-white/10 hover:text-white"
                        >
                            {tr(label)}
                        </a>
                    ))}
                </nav>

                <Section id="examples" title={tr('Спробувати зараз')}>
                    <p>
                        {tr(
                            'Готові боти без коду. Напишіть боту в пробному чаті, подивіться, як його зібрано, і заберіть собі одним натисканням.',
                        )}
                    </p>
                    <Examples examples={examples} />
                </Section>

                <Section id="start" title={tr('Швидкий старт')}>
                    <ol className="list-decimal space-y-1.5 pl-5">
                        <li>
                            {tr(
                                'Розробникам → «Мої застосунки» → створіть застосунок (конфіденційний).',
                            )}
                        </li>
                        <li>
                            {tr(
                                'У картці застосунку: «Бот увімкнений», ім’я й аватар; «Токен бота» → «Створити» (gcb_…, показуємо один раз).',
                            )}
                        </li>
                        <li>
                            {tr(
                                'Вкладка «Власний код»: вкажіть Interactions Endpoint URL вашого сервера (або залиште порожнім і слухайте події на вебхуку).',
                            )}
                        </li>
                        <li>
                            {tr(
                                'Зареєструйте команди (PUT …/commands) і надішліть людям посилання-запрошення:',
                            )}
                        </li>
                    </ol>
                    <Code>{`${base}/bots/{client_id}/install?permissions=${default_permissions}`}</Code>
                    <p>
                        {tr(
                            'Керівник групи обирає, куди додати бота, і може зняти будь-яке право. Людина може додати бота й собі в особисті повідомлення.',
                        )}
                    </p>
                </Section>

                <Section id="templates" title={tr('Шаблони коду')}>
                    <p>
                        {tr(
                            'Готові стартові проєкти: перевірка підписів, команди з кнопками, модерація й події вже працюють. Завантажте, заповніть .env — і пишіть свою логіку.',
                        )}
                    </p>
                    <Templates templates={templates} />
                </Section>

                <Section id="auth" title={tr('Авторизація')}>
                    <p>
                        {tr('Базова адреса')}: {mono(api)}.{' '}
                        {tr('Усі запити бота — з заголовком')}{' '}
                        {mono('Authorization: Bot gcb_…')}.{' '}
                        {tr(
                            'Відповіді на взаємодії й followup — за токеном взаємодії в адресі, без токена бота.',
                        )}
                    </p>
                    <Code>{`curl ${api}/users/@me -H "Authorization: Bot $GAMECON_TOKEN"
curl ${api}/users/@me/guilds -H "Authorization: Bot $GAMECON_TOKEN"`}</Code>
                    <p>
                        {tr(
                            'Помилки — JSON з полем message і HTTP-кодом: 401 (токен), 403 (немає права), 404 (невідомий канал чи група), 422 (перевірка даних), 429 (ліміт, дивіться Retry-After).',
                        )}
                    </p>
                </Section>

                <Section id="objects" title={tr('Групи, канали, id')}>
                    <p>
                        {tr(
                            'Група (guild) — сім’я, клан, гільдія чи спільнота. Id — рядки-числа: тип × 10^15 + id групи.',
                        )}
                    </p>
                    <Table
                        head={[
                            tr('Вид (kind)'),
                            tr('Префікс id'),
                            tr('Канали'),
                        ]}
                        rows={[
                            [tr('Сім’я') + ' (family)', '1…', tr('чат сім’ї')],
                            [
                                tr('Клан / гільдія') + ' (clan / guild)',
                                '2…',
                                tr('чат клану'),
                            ],
                            [
                                tr('Спільнота') + ' (community)',
                                '3…',
                                tr('відкриті текстові канали й оголошення'),
                            ],
                            [
                                tr('Особисті повідомлення'),
                                '—',
                                tr('канал type 1, без guild_id'),
                            ],
                        ]}
                    />
                    <p>
                        {tr('Типи каналів')}: 0 — {tr('текстовий')}, 5 —{' '}
                        {tr('оголошення')}, 1 — {tr('ЛС')}.{' '}
                        {tr(
                            'Приватні канали спільнот бот не бачить. Id бота-користувача: 9 × 10^15 + id застосунку.',
                        )}
                    </p>
                    <Table
                        head={[tr('Метод'), tr('Шлях'), tr('Що робить')]}
                        rows={[
                            ['GET', mono('/users/@me'), tr('Сам бот')],
                            [
                                'GET',
                                mono('/applications/@me'),
                                tr('Застосунок, verify_key (публічний ключ)'),
                            ],
                            [
                                'GET',
                                mono('/users/@me/guilds'),
                                tr('Групи, де встановлено бота'),
                            ],
                            [
                                'GET',
                                mono('/guilds/{guild.id}'),
                                tr('Група з каналами'),
                            ],
                            [
                                'GET',
                                mono('/guilds/{guild.id}/channels'),
                                tr('Канали групи'),
                            ],
                            [
                                'POST',
                                mono('/users/@me/channels'),
                                tr(
                                    'ЛС з людиною, що додала бота собі ({recipient_id})',
                                ),
                            ],
                            [
                                'GET',
                                mono('/channels/{channel.id}'),
                                tr('Канал'),
                            ],
                            [
                                'GET',
                                mono('/channels/{id}/messages'),
                                tr('Історія (limit, before, after)'),
                            ],
                            [
                                'POST',
                                mono('/channels/{id}/messages'),
                                tr('Надіслати'),
                            ],
                            [
                                'PATCH',
                                mono('/channels/{id}/messages/{id}'),
                                tr('Змінити своє'),
                            ],
                            [
                                'DELETE',
                                mono('/channels/{id}/messages/{id}'),
                                tr('Видалити своє чи чуже (MANAGE_MESSAGES)'),
                            ],
                            [
                                'POST',
                                mono('/channels/{id}/messages/bulk-delete'),
                                tr(
                                    '2–100 повідомлень до 14 днів ({messages: [id…]}, MANAGE_MESSAGES)',
                                ),
                            ],
                            [
                                'GET',
                                mono('/guilds/{guild.id}/members/{user.id}'),
                                tr('Учасник групи'),
                            ],
                            [
                                'PATCH',
                                mono('/guilds/{guild.id}/members/{user.id}'),
                                tr(
                                    'Тайм-аут: communication_disabled_until (ISO 8601 до 28 днів або null), MODERATE_MEMBERS',
                                ),
                            ],
                        ]}
                    />
                    <p>
                        {tr(
                            'Модерація: власника, адміністраторів групи й команду GameCon бот не чіпає. Причину передавайте в заголовку X-Audit-Log-Reason (URL-кодовано) — вона з’явиться в чаті й у журналі групи.',
                        )}
                    </p>
                </Section>

                <Section id="permissions" title={tr('Права')}>
                    <p>
                        {tr(
                            'Права — бітова маска. Невідомі біти ігноруються. Сума за замовчуванням',
                        )}
                        : {mono(default_permissions)}.
                    </p>
                    <Table
                        head={[tr('Біт'), tr('Право')]}
                        rows={permissions.map((p) => [
                            mono(p.bit),
                            tr(p.label),
                        ])}
                    />
                </Section>

                <Section id="commands" title={tr('Команди «/»')}>
                    <p>
                        {tr(
                            'Глобальні — для всіх груп; команди групи — лише там. Назва: малі літери, цифри, - і _ (до 32). Типи параметрів: 3 текст, 4 ціле, 5 так/ні, 6 людина, 10 число; required, choices, min_value/max_value, min_length/max_length.',
                        )}
                    </p>
                    <Code>{`curl -X PUT ${api}/applications/$APP_ID/commands \\
  -H "Authorization: Bot $GAMECON_TOKEN" -H "Content-Type: application/json" \\
  -d '[{"name":"roll","description":"Кинути кубик",
        "options":[{"name":"sides","description":"Граней","type":4,"min_value":2,"max_value":100}]}]'

# лише для однієї групи:
PUT ${api}/applications/$APP_ID/guilds/$GUILD_ID/commands`}</Code>
                    <p>
                        {tr(
                            'Люди обирають команду з меню над полем введення або пишуть текстом: «/roll 20».',
                        )}
                    </p>
                </Section>

                <Section id="interactions" title={tr('Взаємодії')}>
                    <p>
                        {tr(
                            'Команда чи натиск кнопки — це Interaction. Якщо задано Interactions Endpoint URL, надсилаємо POST з підписом; ваш сервер має відповісти за 3 секунди. Без адреси — подія INTERACTION_CREATE у шлюз і на вебхук, а відповідь — через callback.',
                        )}
                    </p>
                    <p>
                        {tr('Підпис')}: {mono('X-Signature-Ed25519')} ={' '}
                        {tr('Ed25519 від')}{' '}
                        {mono('X-Signature-Timestamp + тіло')}.{' '}
                        {tr(
                            'Перевіряйте публічним ключем із порталу. На PING (type 1) відповідайте',
                        )}{' '}
                        {mono('{"type":1}')}.
                    </p>
                    <Table
                        head={['type', tr('Відповідь')]}
                        rows={[
                            ['1', 'PONG — ' + tr('лише на PING')],
                            [
                                '4',
                                tr(
                                    'Повідомлення в канал (data: content, embeds, components, flags)',
                                ),
                            ],
                            [
                                '5',
                                tr(
                                    '«Бот думає…», текст — пізніше через PATCH @original',
                                ),
                            ],
                            ['6', tr('Для кнопок: підтвердити без змін')],
                            [
                                '7',
                                tr(
                                    'Для кнопок: замінити повідомлення з кнопкою',
                                ),
                            ],
                        ]}
                    />
                    <p>
                        {mono('flags: 64')} —{' '}
                        {tr(
                            'приховане повідомлення: бачить лише той, хто викликав.',
                        )}{' '}
                        {tr('Токен взаємодії діє 15 хвилин.')}
                    </p>
                    <Code>{`POST   ${api}/interactions/{id}/{token}/callback        # якщо відповідаєте не в тілі
PATCH  ${api}/webhooks/{app_id}/{token}/messages/@original
DELETE ${api}/webhooks/{app_id}/{token}/messages/@original
POST   ${api}/webhooks/{app_id}/{token}                   # ще одне повідомлення`}</Code>
                    <p>
                        {tr('У тілі взаємодії')}:{' '}
                        {mono(
                            'id, application_id, type (2 команда, 3 кнопка), data, guild_id, channel_id, channel, member.user | user, token, message, app_permissions, locale',
                        )}
                        .
                    </p>
                </Section>

                <Section id="messages" title={tr('Повідомлення')}>
                    <p>
                        {tr(
                            'content до 2000 символів; embeds до 10 (title, description, url, color, author, fields до 25, image, thumbnail, footer, timestamp); components — до 5 рядків (type 1): до 5 кнопок (type 2, стилі 1–5; 5 — посилання з url) або один список (type 3, до 25 варіантів). Посилання — лише https. @all без права MENTION_EVERYONE не спрацює.',
                        )}
                    </p>
                    <Code>{`{
  "content": "Збір о 20:00!",
  "embeds": [{ "title": "Бізвар", "description": "Сервер Scaletta", "color": 5793266,
               "fields": [{ "name": "Учасників", "value": "12", "inline": true }] }],
  "components": [{ "type": 1, "components": [
    { "type": 2, "style": 3, "label": "Іду", "custom_id": "join" },
    { "type": 2, "style": 5, "label": "Правила", "url": "https://example.com/rules" }
  ]}],
  "message_reference": { "message_id": "123" }
}`}</Code>
                </Section>

                <Section
                    id="gateway"
                    title={tr('Шлюз реального часу і gamecon.js')}
                >
                    <p>
                        {tr(
                            'Бот сам підключається до GameCon по WebSocket і отримує події одразу — без домену, https і відкритих портів. Підійде домашній ПК чи VDS без сайту.',
                        )}
                    </p>
                    <Table
                        head={[tr('Запит'), tr('Що робить')]}
                        rows={[
                            [
                                mono('GET /gateway/bot'),
                                tr(
                                    'Адреса WebSocket (url), приватний канал бота (channel) і номер останньої події (seq).',
                                ),
                            ],
                            [
                                mono('POST /gateway/auth'),
                                tr(
                                    'Підпис підписки на канал: {socket_id, channel_name} → {auth}. Протокол Pusher 7.',
                                ),
                            ],
                            [
                                mono('GET /gateway/events?after=s'),
                                tr(
                                    'Події після номера s (до 100 за раз). Для дочитування після обриву; тримаємо 24 години.',
                                ),
                            ],
                        ]}
                    />
                    <p>
                        {tr(
                            'Кожна подія — кадр {op: 0, t, s, d}: t — назва (MESSAGE_CREATE, INTERACTION_CREATE…), s — наскрізний номер, d — дані. Завеликий кадр приходить із partial: true без d — дочитайте його через /gateway/events. Через шлюз бот отримує всі події без підписки у вебхуку; MESSAGE_CONTENT діє так само.',
                        )}
                    </p>
                    <p>
                        {tr(
                            'Найпростіше — бібліотека gamecon.js із шаблону Node.js (Node 22+, без залежностей): вона підключається, тримає серцебиття, перепідключається й дочитує пропущене.',
                        )}
                    </p>
                    <Code>{`import { Client } from './gamecon.js';

const client = new Client(); // токен gcb_… — з GAMECON_TOKEN

client.on('ready', (me) => console.log('Увійшов як', me.username));

client.on('messageCreate', async (message) => {
  if (message.content === '!ping') await client.reply(message, 'Понг! 🏓');
});

// Команди й кнопки приходять сюди, якщо не задано Interactions Endpoint URL і вимкнено конструктор.
client.on('interaction', async (interaction) => {
  if (interaction.data.name === 'roll') {
    const sides = interaction.option('sides') ?? 6;
    await interaction.reply(\`🎲 \${1 + Math.floor(Math.random() * sides)}\`);
  }
});

client.on('guildCreate', (guild) => console.log('Додали в', guild.name));
client.login();`}</Code>
                </Section>

                <Section id="events" title={tr('Події через вебхук')}>
                    <p>
                        {tr(
                            'Якщо у бота є власний сервер — події можна отримувати й вебхуком: POST із JSON {id, event, created_at, data} і підписом X-GameCon-Signature = sha256 HMAC від «X-GameCon-Timestamp.тіло» секретом вебхука. Повтори — до 3 спроб. Увімкніть потрібні події в картці застосунку.',
                        )}
                    </p>
                    <Table
                        head={[tr('Подія'), tr('Коли')]}
                        rows={Object.entries(events).map(([key, label]) => [
                            mono(key),
                            tr(label),
                        ])}
                    />
                    <p>
                        <b className="text-white">MESSAGE_CONTENT</b> —{' '}
                        {tr(
                            'привілейований намір: без нього в MESSAGE_CREATE з каналів груп content і embeds порожні (крім ЛС, згадок бота й його власних повідомлень).',
                        )}
                    </p>
                </Section>

                <Section id="node" title={tr('Приклад: Node.js')}>
                    <p>{tr('npm i express tweetnacl')}</p>
                    <Code>{`import express from 'express';
import nacl from 'tweetnacl';

const PUBLIC_KEY = process.env.GAMECON_PUBLIC_KEY;   // з порталу
const TOKEN = process.env.GAMECON_TOKEN;             // gcb_…
const API = '${api}';
const app = express();

app.post('/interactions', express.raw({ type: 'application/json' }), async (req, res) => {
  const signature = req.get('X-Signature-Ed25519');
  const timestamp = req.get('X-Signature-Timestamp');
  const ok = nacl.sign.detached.verify(
    Buffer.from(timestamp + req.body),
    Buffer.from(signature, 'hex'),
    Buffer.from(PUBLIC_KEY, 'hex'),
  );
  if (!ok) return res.status(401).end('bad signature');

  const interaction = JSON.parse(req.body);
  if (interaction.type === 1) return res.json({ type: 1 }); // PING

  if (interaction.type === 2 && interaction.data.name === 'roll') {
    const sides = interaction.data.options?.[0]?.value ?? 6;
    const roll = 1 + Math.floor(Math.random() * sides);
    return res.json({
      type: 4,
      data: {
        content: \`🎲 \${roll}\`,
        components: [{ type: 1, components: [
          { type: 2, style: 1, label: 'Ще раз', custom_id: 'roll:' + sides },
        ]}],
      },
    });
  }
  if (interaction.type === 3) {
    const sides = Number(interaction.data.custom_id.split(':')[1]);
    return res.json({ type: 7, data: { content: \`🎲 \${1 + Math.floor(Math.random() * sides)}\` } });
  }
  res.json({ type: 4, data: { content: 'Невідома команда', flags: 64 } });
});

// Повідомлення від імені бота в будь-який час:
async function say(channelId, content) {
  await fetch(\`\${API}/channels/\${channelId}/messages\`, {
    method: 'POST',
    headers: { Authorization: \`Bot \${TOKEN}\`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });
}

app.listen(3000);`}</Code>
                </Section>

                <Section id="python" title={tr('Приклад: Python')}>
                    <p>{tr('pip install flask pynacl requests')}</p>
                    <Code>{`import os, random, requests
from flask import Flask, request, jsonify, abort
from nacl.signing import VerifyKey

verify_key = VerifyKey(bytes.fromhex(os.environ["GAMECON_PUBLIC_KEY"]))
TOKEN = os.environ["GAMECON_TOKEN"]
API = "${api}"
app = Flask(__name__)

@app.post("/interactions")
def interactions():
    signature = request.headers["X-Signature-Ed25519"]
    timestamp = request.headers["X-Signature-Timestamp"]
    try:
        verify_key.verify(timestamp.encode() + request.data, bytes.fromhex(signature))
    except Exception:
        abort(401)
    body = request.json
    if body["type"] == 1:
        return jsonify(type=1)
    if body["type"] == 2 and body["data"]["name"] == "roll":
        return jsonify(type=4, data={"content": f"🎲 {random.randint(1, 6)}"})
    return jsonify(type=4, data={"content": "Невідома команда", "flags": 64})

def say(channel_id: str, content: str):
    requests.post(f"{API}/channels/{channel_id}/messages",
                  headers={"Authorization": f"Bot {TOKEN}"}, json={"content": content})`}</Code>
                </Section>

                <Section
                    id="vds"
                    title={tr('Розміщення на власному сервері (VDS)')}
                >
                    <p className="flex items-center gap-2 text-white">
                        <Server className="size-4 text-primary" />
                        {tr(
                            'Достатньо найменшого VDS (1 vCPU, 512 МБ–1 ГБ) з Ubuntu 22.04/24.04 і доменом, що вказує на сервер.',
                        )}
                    </p>
                    <Code>{`# 1. Node.js і код бота
sudo apt update && sudo apt install -y nodejs npm nginx certbot python3-certbot-nginx
git clone https://github.com/you/my-bot.git /opt/my-bot && cd /opt/my-bot && npm ci

# 2. Секрети — лише в змінних середовища, не в репозиторії
sudo tee /etc/my-bot.env > /dev/null <<'ENV'
GAMECON_TOKEN=gcb_...
GAMECON_PUBLIC_KEY=...
ENV
sudo chmod 600 /etc/my-bot.env

# 3. Служба systemd (перезапуск після збою й перезавантаження)
sudo tee /etc/systemd/system/my-bot.service > /dev/null <<'UNIT'
[Unit]
Description=GameCon bot
After=network.target
[Service]
WorkingDirectory=/opt/my-bot
EnvironmentFile=/etc/my-bot.env
ExecStart=/usr/bin/node index.js
Restart=always
User=www-data
[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl enable --now my-bot

# 4. HTTPS через nginx + Let's Encrypt (адреса бота має бути https)
sudo tee /etc/nginx/sites-available/my-bot > /dev/null <<'NGINX'
server {
  server_name bot.example.com;
  location / { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host; }
}
NGINX
sudo ln -s /etc/nginx/sites-available/my-bot /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d bot.example.com

# 5. Брандмауер
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable`}</Code>
                    <ul className="list-disc space-y-1 pl-5">
                        <li>
                            {tr(
                                'Потім у порталі: Interactions Endpoint URL = https://bot.example.com/interactions — збережеться після успішного PING.',
                            )}
                        </li>
                        <li>
                            {tr(
                                'Журнал: journalctl -u my-bot -f. Оновлення: git pull && npm ci && systemctl restart my-bot.',
                            )}
                        </li>
                        <li>
                            {tr(
                                'Токен потрапив у чужі руки — «Новий токен» у порталі, старий одразу перестає діяти.',
                            )}
                        </li>
                        <li>
                            {tr(
                                'Адреса має бути публічною (не localhost чи приватна мережа); переспрямування не виконуються.',
                            )}
                        </li>
                    </ul>
                </Section>

                <Section id="limits" title={tr('Ліміти')}>
                    <Table
                        head={['', tr('Без Dev Pro'), 'Dev Pro']}
                        rows={[
                            [
                                tr('Команд у конструкторі'),
                                limits.free.commands,
                                limits.pro.commands,
                            ],
                            [
                                tr('Автовідповідей у конструкторі'),
                                limits.free.keywords,
                                limits.pro.keywords,
                            ],
                            [
                                tr('Постів за розкладом'),
                                '—',
                                limits.pro.schedule,
                            ],
                            [tr('Випадкові варіанти й ШІ-відповіді'), '—', '✓'],
                            [tr('Команд через API'), 100, 100],
                        ]}
                    />
                    <p>
                        {tr('Запитів API на хвилину для застосунку')}:{' '}
                        {limits.app}.{' '}
                        {tr('Надсилання повідомлень — до 120 на хвилину.')}
                    </p>
                </Section>
            </div>
        </>
    );
}
