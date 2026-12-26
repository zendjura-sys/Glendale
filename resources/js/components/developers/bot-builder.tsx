import { router } from '@inertiajs/react';
import {
    CalendarClock,
    Check,
    ChevronDown,
    Crown,
    Hand,
    LayoutTemplate,
    MessageSquareReply,
    Plus,
    ShieldBan,
    Sparkles,
    SquareSlash,
    Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { BotSimulator, chipsFor } from '@/components/developers/bot-simulator';
import type {
    SimInput,
    SimResult,
} from '@/components/developers/bot-simulator';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type BuilderButton = {
    label: string;
    style?: number;
    url?: string;
    id?: string;
    update?: boolean;
    reply?: BuilderReply;
};

export type BuilderReply = {
    content: string;
    variants?: string[];
    ai?: boolean;
    ephemeral?: boolean;
    embed?: {
        title?: string;
        description?: string;
        color?: number | null;
        image?: string | { url: string };
        url?: string;
    } | null;
    buttons?: BuilderButton[];
};

type Option = {
    name: string;
    description: string;
    type: number;
    required: boolean;
};

export type BuilderConfig = {
    enabled: boolean;
    commands: {
        name: string;
        description: string;
        options: Option[];
        reply: BuilderReply;
    }[];
    keywords: { text: string; match: string; reply: BuilderReply }[];
    schedule: {
        every: string;
        weekday: number;
        time: string;
        reply: BuilderReply;
    }[];
    welcome: BuilderReply | null;
    filter?: BuilderFilter | null;
};

export type BuilderFilter = {
    words: string[];
    action: 'delete' | 'timeout';
    minutes: number;
    notice: boolean;
};

const emptyFilter = (): BuilderFilter => ({
    words: [],
    action: 'delete',
    minutes: 5,
    notice: true,
});

const emptyReply = (): BuilderReply => ({ content: '', buttons: [] });

const VARIABLES = [
    '{user}',
    '{user.name}',
    '{server}',
    '{channel}',
    '{date}',
    '{random:1-6}',
    '{pick:так|ні}',
];

type BuilderTemplate = {
    key: string;
    name: string;
    description: string;
    permissions: string[];
    config: Partial<BuilderConfig>;
};

const OPTION_TYPES: [number, string][] = [
    [3, 'Текст'],
    [4, tr('Ціле число')],
    [5, tr('Так / ні')],
    [6, tr('Людина')],
];

const STYLES: [number, string][] = [
    [1, tr('Основна')],
    [2, tr('Сіра')],
    [3, tr('Зелена')],
    [4, tr('Червона')],
];

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

const input =
    'input-glass min-h-9 rounded-lg border border-foreground/10 px-2.5 py-1.5 text-sm text-foreground';

/** Нормалізуємо збережене (картинка картки зберігається як {url}). */
function normalize(config: BuilderConfig): BuilderConfig {
    const fix = (reply: BuilderReply): BuilderReply => ({
        ...reply,
        embed: reply.embed
            ? {
                  ...reply.embed,
                  image:
                      typeof reply.embed.image === 'object'
                          ? reply.embed.image.url
                          : reply.embed.image,
              }
            : null,
        buttons: (reply.buttons ?? []).map((b) => ({
            ...b,
            reply: b.reply ? fix(b.reply) : undefined,
        })),
    });

    return {
        enabled: config.enabled,
        commands: config.commands.map((c) => ({ ...c, reply: fix(c.reply) })),
        keywords: config.keywords.map((k) => ({ ...k, reply: fix(k.reply) })),
        schedule: config.schedule.map((s) => ({ ...s, reply: fix(s.reply) })),
        welcome: config.welcome ? fix(config.welcome) : null,
        filter: config.filter ?? emptyFilter(),
    };
}

/**
 * Конструктор бота без коду: команди «/», кнопки з відповідями, автовідповіді на слова, привітання,
 * розклад постів. Без Dev Pro — 10 команд і 10 автовідповідей; з Dev Pro — до 50, розклад, випадкові й ШІ-відповіді.
 */
export function BotBuilderEditor({
    appId,
    config,
    limits,
    pro,
    hasEndpoint,
    name,
    installs,
}: {
    appId: number;
    name: string;
    installs: number;
    config: BuilderConfig;
    limits: {
        commands: number;
        keywords: number;
        schedule: number;
        filter?: number;
    };
    pro: boolean;
    hasEndpoint: boolean;
}) {
    const [state, setState] = useState<BuilderConfig>(() => normalize(config));
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState(() => JSON.stringify(normalize(config)));
    const [issues, setIssues] = useState<Record<string, string>>({});
    const draft = JSON.stringify(state);
    const empty =
        state.commands.length === 0 &&
        state.keywords.length === 0 &&
        state.schedule.length === 0 &&
        state.welcome === null;
    const problem = (path: string) =>
        Object.entries(issues).find(
            ([key]) => key === path || key.startsWith(`${path}.`),
        )?.[1];
    const ask = (input: SimInput) =>
        api<SimResult>('POST', `/developers/apps/${appId}/bot/preview`, {
            config: state,
            ...input,
        });
    const patch = (next: Partial<BuilderConfig>) =>
        setState((s) => ({ ...s, ...next }));

    const [templates, setTemplates] = useState<BuilderTemplate[] | null>(null);
    const loadTemplates = () =>
        fetch('/developers/bots/templates', {
            headers: { Accept: 'application/json' },
        })
            .then((r) => r.json())
            .then((d: { templates: BuilderTemplate[] }) =>
                setTemplates(d.templates),
            )
            .catch(() => toast.error(tr('Не вдалося завантажити шаблони.')));
    const openTemplates = () => {
        if (templates !== null) setTemplates(null);
        else void loadTemplates();
    };
    // Порожній бот: готові варіанти видно одразу, без пошуку кнопки.
    useEffect(() => {
        if (empty) void loadTemplates();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const applyTemplate = (template: BuilderTemplate) => {
        const filled =
            state.commands.length > 0 ||
            state.keywords.length > 0 ||
            state.welcome !== null;
        if (
            filled &&
            !window.confirm(
                tr(
                    'Шаблон замінить команди, автовідповіді, привітання й фільтр. Продовжити?',
                ),
            )
        ) {
            return;
        }
        setState(
            normalize({
                enabled: true,
                commands: template.config.commands ?? [],
                keywords: template.config.keywords ?? [],
                schedule: state.schedule,
                welcome: template.config.welcome ?? null,
                filter: template.config.filter ?? emptyFilter(),
            }),
        );
        setTemplates(null);
        toast.success(
            tr('Шаблон застосовано. Перевірте тексти й натисніть «Зберегти».'),
        );
    };

    const save = () =>
        router.put(`/developers/apps/${appId}/bot/builder`, state, {
            preserveScroll: true,
            onStart: () => setBusy(true),
            onFinish: () => setBusy(false),
            onSuccess: () => {
                setSaved(draft);
                setIssues({});
            },
            onError: (errors) => {
                setIssues(errors);
                toast.error(Object.values(errors)[0] ?? tr('Перевірте поля.'));
            },
        });

    return (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0 space-y-3">
                {hasEndpoint && (
                    <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                        {tr(
                            'Задано Interactions Endpoint URL — команди й кнопки обробляє ваш код. Щоб працював конструктор, очистіть адресу у «Власний код».',
                        )}
                    </p>
                )}
                <label className="flex items-center gap-2 text-sm text-white/85">
                    <input
                        type="checkbox"
                        className="size-4 accent-(--primary)"
                        checked={state.enabled}
                        onChange={(e) => patch({ enabled: e.target.checked })}
                    />
                    {tr('Бот працює з конструктора')}
                </label>
                <Steps
                    steps={[
                        [tr('Додайте, що бот уміє'), !empty],
                        [
                            tr('Перевірте в пробному чаті'),
                            !empty && Object.keys(issues).length === 0,
                        ],
                        [
                            tr('Збережіть'),
                            !empty && state.enabled && saved === draft,
                        ],
                        [tr('Додайте бота в групу'), installs > 0],
                    ]}
                />

                <div className="space-y-2">
                    <button
                        type="button"
                        onClick={openTemplates}
                        aria-expanded={templates !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-sm font-medium text-white hover:bg-white/[0.12]"
                    >
                        <LayoutTemplate className="size-4 text-primary" />
                        {empty
                            ? tr('Що має робити бот?')
                            : tr('Почати з шаблону')}
                    </button>
                    {templates !== null && (
                        <div className="grid gap-2 sm:grid-cols-2">
                            {templates.map((t) => (
                                <button
                                    key={t.key}
                                    type="button"
                                    onClick={() => applyTemplate(t)}
                                    className="rounded-xl border border-white/[0.07] p-3 text-left transition hover:border-primary/50 hover:bg-white/[0.03]"
                                >
                                    <span className="block text-sm font-semibold text-white">
                                        {tr(t.name)}
                                    </span>
                                    <span className="mt-0.5 block text-xs text-white/55">
                                        {tr(t.description)}
                                    </span>
                                    {t.permissions.length > 0 && (
                                        <span className="mt-1.5 block text-[11px] text-amber-200/80">
                                            {tr('Потрібне право')}:{' '}
                                            {t.permissions
                                                .map((p) => tr(p))
                                                .join(', ')}
                                        </span>
                                    )}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <Block
                    icon={<SquareSlash className="size-4" />}
                    title={tr('Команди через «/»')}
                    count={`${state.commands.length}/${limits.commands}`}
                    onAdd={
                        state.commands.length < limits.commands
                            ? () =>
                                  patch({
                                      commands: [
                                          ...state.commands,
                                          {
                                              name: '',
                                              description: '',
                                              options: [],
                                              reply: emptyReply(),
                                          },
                                      ],
                                  })
                            : undefined
                    }
                    hint={tr(
                        'Назва — малими літерами без пробілів (до 32). Відповідь бачать усі або лише той, хто викликав.',
                    )}
                >
                    {state.commands.map((command, i) => (
                        <Item
                            key={i}
                            title={
                                command.name
                                    ? `/${command.name}`
                                    : tr('Нова команда')
                            }
                            subtitle={command.description}
                            problem={problem(`commands.${i}`)}
                            fresh={!command.name}
                            onRemove={() =>
                                patch({
                                    commands: state.commands.filter(
                                        (_, j) => j !== i,
                                    ),
                                })
                            }
                        >
                            <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
                                <input
                                    value={command.name}
                                    placeholder="roll"
                                    maxLength={32}
                                    aria-label={tr('Назва команди')}
                                    onChange={(e) =>
                                        patch({
                                            commands: state.commands.map(
                                                (c, j) =>
                                                    j === i
                                                        ? {
                                                              ...c,
                                                              name: e.target.value
                                                                  .toLowerCase()
                                                                  .replace(
                                                                      /\s+/g,
                                                                      '-',
                                                                  ),
                                                          }
                                                        : c,
                                            ),
                                        })
                                    }
                                    className={cn(input, 'font-mono')}
                                />
                                <input
                                    value={command.description}
                                    placeholder={tr('Що робить команда')}
                                    maxLength={100}
                                    aria-label={tr('Опис команди')}
                                    onChange={(e) =>
                                        patch({
                                            commands: state.commands.map(
                                                (c, j) =>
                                                    j === i
                                                        ? {
                                                              ...c,
                                                              description:
                                                                  e.target
                                                                      .value,
                                                          }
                                                        : c,
                                            ),
                                        })
                                    }
                                    className={input}
                                />
                            </div>
                            <Options
                                options={command.options}
                                onChange={(options) =>
                                    patch({
                                        commands: state.commands.map((c, j) =>
                                            j === i ? { ...c, options } : c,
                                        ),
                                    })
                                }
                            />
                            <ReplyEditor
                                reply={command.reply}
                                pro={pro}
                                extraVars={command.options.map(
                                    (o) => `{option:${o.name}}`,
                                )}
                                onChange={(reply) =>
                                    patch({
                                        commands: state.commands.map((c, j) =>
                                            j === i ? { ...c, reply } : c,
                                        ),
                                    })
                                }
                            />
                        </Item>
                    ))}
                </Block>

                <Block
                    icon={<MessageSquareReply className="size-4" />}
                    title={tr('Автовідповіді')}
                    count={`${state.keywords.length}/${limits.keywords}`}
                    hint={tr(
                        'Бот відповідає, коли в чаті пишуть слово чи фразу (не частіше разу на 3 секунди).',
                    )}
                    onAdd={
                        state.keywords.length < limits.keywords
                            ? () =>
                                  patch({
                                      keywords: [
                                          ...state.keywords,
                                          {
                                              text: '',
                                              match: 'contains',
                                              reply: emptyReply(),
                                          },
                                      ],
                                  })
                            : undefined
                    }
                >
                    {state.keywords.map((keyword, i) => (
                        <Item
                            key={i}
                            title={
                                keyword.text
                                    ? `«${keyword.text}»`
                                    : tr('Нова автовідповідь')
                            }
                            problem={problem(`keywords.${i}`)}
                            subtitle={keyword.reply.content}
                            fresh={!keyword.text}
                            onRemove={() =>
                                patch({
                                    keywords: state.keywords.filter(
                                        (_, j) => j !== i,
                                    ),
                                })
                            }
                        >
                            <div className="grid gap-2 sm:grid-cols-[1fr_200px]">
                                <input
                                    value={keyword.text}
                                    placeholder={tr('збір')}
                                    maxLength={100}
                                    aria-label={tr('Слово чи фраза')}
                                    onChange={(e) =>
                                        patch({
                                            keywords: state.keywords.map(
                                                (k, j) =>
                                                    j === i
                                                        ? {
                                                              ...k,
                                                              text: e.target
                                                                  .value,
                                                          }
                                                        : k,
                                            ),
                                        })
                                    }
                                    className={input}
                                />
                                <select
                                    value={keyword.match}
                                    aria-label={tr('Як шукати')}
                                    onChange={(e) =>
                                        patch({
                                            keywords: state.keywords.map(
                                                (k, j) =>
                                                    j === i
                                                        ? {
                                                              ...k,
                                                              match: e.target
                                                                  .value,
                                                          }
                                                        : k,
                                            ),
                                        })
                                    }
                                    className={input}
                                >
                                    <option value="contains">
                                        {tr('Містить')}
                                    </option>
                                    <option value="starts">
                                        {tr('Починається з')}
                                    </option>
                                    <option value="exact">
                                        {tr('Точно збігається')}
                                    </option>
                                </select>
                            </div>
                            <ReplyEditor
                                reply={keyword.reply}
                                pro={pro}
                                noEphemeral
                                onChange={(reply) =>
                                    patch({
                                        keywords: state.keywords.map((k, j) =>
                                            j === i ? { ...k, reply } : k,
                                        ),
                                    })
                                }
                            />
                        </Item>
                    ))}
                </Block>

                <Block
                    icon={<Hand className="size-4" />}
                    title={tr('Привітання')}
                    hint={tr(
                        'Одне повідомлення в чат групи чи ЛС одразу після встановлення.',
                    )}
                    onAdd={
                        state.welcome
                            ? undefined
                            : () => patch({ welcome: emptyReply() })
                    }
                >
                    {state.welcome && (
                        <Item
                            title={tr('Привітання')}
                            problem={problem('welcome')}
                            subtitle={state.welcome.content}
                            fresh={!state.welcome.content}
                            onRemove={() => patch({ welcome: null })}
                        >
                            <ReplyEditor
                                reply={state.welcome}
                                pro={pro}
                                noEphemeral
                                onChange={(welcome) => patch({ welcome })}
                            />
                        </Item>
                    )}
                </Block>

                <FilterBlock
                    filter={state.filter ?? emptyFilter()}
                    limit={limits.filter ?? 20}
                    pro={pro}
                    onChange={(filter) => patch({ filter })}
                />

                <Block
                    icon={<CalendarClock className="size-4" />}
                    title={tr('Розклад постів')}
                    pro={!pro}
                    count={
                        pro
                            ? `${state.schedule.length}/${limits.schedule}`
                            : undefined
                    }
                    hint={tr(
                        'Щодня чи щотижня в заданий час (за Києвом) — у перший канал кожної групи.',
                    )}
                    onAdd={
                        pro && state.schedule.length < limits.schedule
                            ? () =>
                                  patch({
                                      schedule: [
                                          ...state.schedule,
                                          {
                                              every: 'daily',
                                              weekday: 1,
                                              time: '20:00',
                                              reply: emptyReply(),
                                          },
                                      ],
                                  })
                            : undefined
                    }
                >
                    {state.schedule.map((post, i) => (
                        <Item
                            key={i}
                            title={`${post.every === 'daily' ? tr('Щодня') : WEEKDAYS[post.weekday - 1]} ${post.time}`}
                            problem={problem(`schedule.${i}`)}
                            subtitle={post.reply.content}
                            fresh={!post.reply.content}
                            onRemove={() =>
                                patch({
                                    schedule: state.schedule.filter(
                                        (_, j) => j !== i,
                                    ),
                                })
                            }
                        >
                            <div className="flex flex-wrap gap-2">
                                <select
                                    value={
                                        post.every === 'daily'
                                            ? 0
                                            : post.weekday
                                    }
                                    aria-label={tr('Коли')}
                                    onChange={(e) => {
                                        const day = Number(e.target.value);
                                        patch({
                                            schedule: state.schedule.map(
                                                (p, j) =>
                                                    j === i
                                                        ? {
                                                              ...p,
                                                              every:
                                                                  day === 0
                                                                      ? 'daily'
                                                                      : 'weekly',
                                                              weekday: day || 1,
                                                          }
                                                        : p,
                                            ),
                                        });
                                    }}
                                    className={input}
                                >
                                    <option value={0}>{tr('Щодня')}</option>
                                    {WEEKDAYS.map((d, k) => (
                                        <option key={d} value={k + 1}>
                                            {tr(d)}
                                        </option>
                                    ))}
                                </select>
                                <input
                                    type="time"
                                    value={post.time}
                                    aria-label={tr('Час')}
                                    onChange={(e) =>
                                        patch({
                                            schedule: state.schedule.map(
                                                (p, j) =>
                                                    j === i
                                                        ? {
                                                              ...p,
                                                              time: e.target
                                                                  .value,
                                                          }
                                                        : p,
                                            ),
                                        })
                                    }
                                    className={input}
                                />
                            </div>
                            <ReplyEditor
                                reply={post.reply}
                                pro={pro}
                                noEphemeral
                                onChange={(reply) =>
                                    patch({
                                        schedule: state.schedule.map((p, j) =>
                                            j === i ? { ...p, reply } : p,
                                        ),
                                    })
                                }
                            />
                        </Item>
                    ))}
                </Block>

                {!pro && (
                    <p className="flex items-start gap-2 rounded-xl bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
                        <Crown className="mt-0.5 size-3.5 shrink-0" />
                        {tr(
                            'GameCon Dev Pro: до 50 команд і 50 автовідповідей, розклад постів, випадкові варіанти відповіді й ШІ-відповіді.',
                        )}
                    </p>
                )}

                <button
                    type="button"
                    disabled={busy}
                    onClick={save}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                    {tr('Зберегти бота')}
                </button>
            </div>
            <BotSimulator
                name={name}
                chips={chipsFor(state)}
                ask={ask}
                version={draft}
                onIssues={setIssues}
                className="lg:sticky lg:top-20"
            />
        </div>
    );
}

/** Шлях від порожнього бота до робочого: що зроблено й що далі. */
function Steps({ steps }: { steps: [string, boolean][] }) {
    const next = steps.findIndex(([, done]) => !done);
    if (next === -1) return null;

    return (
        <ol className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
            {steps.map(([label, done], i) => (
                <li
                    key={label}
                    aria-current={i === next ? 'step' : undefined}
                    className={cn(
                        'flex items-center gap-1.5',
                        i === next
                            ? 'font-semibold text-foreground'
                            : 'text-muted-foreground',
                    )}
                >
                    <span
                        className={cn(
                            'grid size-5 place-items-center rounded-full text-[11px] font-semibold',
                            done || i === next
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-foreground/10',
                        )}
                    >
                        {done ? <Check className="size-3" /> : i + 1}
                    </span>
                    {label}
                    {done && <span className="sr-only">{tr('Готово')}</span>}
                </li>
            ))}
        </ol>
    );
}

/** Фільтр слів: бот прибирає повідомлення із забороненими словами; Dev Pro — ще й тайм-аут. */
function FilterBlock({
    filter,
    limit,
    pro,
    onChange,
}: {
    filter: BuilderFilter;
    limit: number;
    pro: boolean;
    onChange: (filter: BuilderFilter) => void;
}) {
    const count = filter.words.filter((w) => w.trim() !== '').length;

    return (
        <Block
            icon={<ShieldBan className="size-4" />}
            title={tr('Фільтр слів')}
            count={`${count}/${limit}`}
            hint={tr(
                'Бот видаляє повідомлення із забороненими словами. Потрібне право «Видаляти чужі повідомлення»; адміністраторів групи фільтр не чіпає.',
            )}
        >
            <textarea
                value={filter.words.join('\n')}
                rows={4}
                aria-label={tr('Заборонені слова, кожне з нового рядка')}
                placeholder={tr('Кожне слово чи фраза — з нового рядка')}
                onChange={(e) =>
                    onChange({ ...filter, words: e.target.value.split('\n') })
                }
                className={cn(input, 'w-full resize-y')}
            />
            <div className="flex flex-wrap items-center gap-2">
                <select
                    value={filter.action}
                    aria-label={tr('Що робити')}
                    onChange={(e) =>
                        onChange({
                            ...filter,
                            action: e.target.value as BuilderFilter['action'],
                        })
                    }
                    className={input}
                >
                    <option value="delete">{tr('Лише видалити')}</option>
                    <option value="timeout" disabled={!pro}>
                        {pro
                            ? tr('Видалити й дати тайм-аут')
                            : tr('Видалити й дати тайм-аут — Dev Pro')}
                    </option>
                </select>
                {filter.action === 'timeout' && (
                    <select
                        value={filter.minutes}
                        aria-label={tr('Тайм-аут на')}
                        onChange={(e) =>
                            onChange({
                                ...filter,
                                minutes: Number(e.target.value),
                            })
                        }
                        className={input}
                    >
                        <option value={5}>{tr('5 хвилин')}</option>
                        <option value={60}>{tr('Година')}</option>
                        <option value={1440}>{tr('Доба')}</option>
                    </select>
                )}
                {filter.action === 'delete' && (
                    <label className="flex items-center gap-2 text-xs text-white/70">
                        <input
                            type="checkbox"
                            className="size-4 accent-(--primary)"
                            checked={filter.notice}
                            onChange={(e) =>
                                onChange({
                                    ...filter,
                                    notice: e.target.checked,
                                })
                            }
                        />
                        {tr('Писати в чат, що повідомлення прибрано')}
                    </label>
                )}
            </div>
            {filter.action === 'timeout' && (
                <p className="text-xs text-white/45">
                    {tr(
                        'Для тайм-ауту дайте боту право «Тимчасово забороняти писати (тайм-аут)» під час встановлення.',
                    )}
                </p>
            )}
        </Block>
    );
}

function Block({
    icon,
    title,
    hint,
    count,
    pro,
    onAdd,
    children,
}: {
    icon: ReactNode;
    title: string;
    hint?: string;
    count?: string;
    pro?: boolean;
    onAdd?: () => void;
    children: ReactNode;
}) {
    return (
        <section className="space-y-2 rounded-xl border border-white/[0.07] p-3">
            <header className="flex items-start gap-2">
                <span className="mt-0.5 text-primary">{icon}</span>
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-semibold text-white">
                        {title}
                        {count && (
                            <span className="rounded-full bg-white/[0.07] px-2 text-[11px] font-normal text-white/55">
                                {count}
                            </span>
                        )}
                        {pro && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 text-[11px] font-medium text-amber-200">
                                <Crown className="size-3" />
                                Dev Pro
                            </span>
                        )}
                    </p>
                    {hint && <p className="text-xs text-white/45">{hint}</p>}
                </div>
                {onAdd && (
                    <button
                        type="button"
                        onClick={onAdd}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/[0.07] px-2.5 py-1 text-xs font-medium text-white hover:bg-white/[0.12]"
                    >
                        <Plus className="size-3.5" />
                        {tr('Додати')}
                    </button>
                )}
            </header>
            {children}
        </section>
    );
}

function Item({
    title,
    subtitle,
    problem,
    fresh,
    onRemove,
    children,
}: {
    title: string;
    subtitle?: string;
    /** Чого бракує, щоб це запрацювало. */
    problem?: string;
    /** Щойно додане — розкрите; готове показуємо одним рядком. */
    fresh: boolean;
    onRemove: () => void;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(fresh);

    return (
        <div className="rounded-xl bg-foreground/[0.04]">
            <div className="flex items-center gap-2 px-2.5 py-2">
                <button
                    type="button"
                    onClick={() => setOpen(!open)}
                    aria-expanded={open}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                    <ChevronDown
                        className={cn(
                            'size-4 text-white/50 transition',
                            !open && '-rotate-90',
                        )}
                    />
                    <span className="shrink-0 text-sm font-semibold text-foreground">
                        {title}
                    </span>
                    {subtitle && (
                        <span className="truncate text-xs text-white/45">
                            {subtitle}
                        </span>
                    )}
                </button>
                <button
                    type="button"
                    onClick={onRemove}
                    aria-label={tr('Видалити')}
                    className="rounded-md p-1 text-white/45 hover:bg-red-500/10 hover:text-red-300"
                >
                    <Trash2 className="size-4" />
                </button>
            </div>
            {problem && (
                <p className="px-2.5 pb-2 text-xs text-amber-200">
                    {tr('Ще не готово')}: {tr(problem)}
                </p>
            )}
            {open && <div className="space-y-2 px-2.5 pb-2.5">{children}</div>}
        </div>
    );
}

function Options({
    options,
    onChange,
}: {
    options: Option[];
    onChange: (o: Option[]) => void;
}) {
    return (
        <div className="space-y-1.5">
            {options.map((option, i) => (
                <div key={i} className="flex flex-wrap items-center gap-1.5">
                    <input
                        value={option.name}
                        placeholder={tr('параметр')}
                        maxLength={32}
                        aria-label={tr('Назва параметра')}
                        onChange={(e) =>
                            onChange(
                                options.map((o, j) =>
                                    j === i
                                        ? {
                                              ...o,
                                              name: e.target.value
                                                  .toLowerCase()
                                                  .replace(/\s+/g, '-'),
                                          }
                                        : o,
                                ),
                            )
                        }
                        className={cn(input, 'w-32 font-mono')}
                    />
                    <input
                        value={option.description}
                        placeholder={tr('Підказка')}
                        maxLength={100}
                        aria-label={tr('Підказка параметра')}
                        onChange={(e) =>
                            onChange(
                                options.map((o, j) =>
                                    j === i
                                        ? { ...o, description: e.target.value }
                                        : o,
                                ),
                            )
                        }
                        className={cn(input, 'min-w-0 flex-1')}
                    />
                    <select
                        value={option.type}
                        aria-label={tr('Тип')}
                        onChange={(e) =>
                            onChange(
                                options.map((o, j) =>
                                    j === i
                                        ? { ...o, type: Number(e.target.value) }
                                        : o,
                                ),
                            )
                        }
                        className={input}
                    >
                        {OPTION_TYPES.map(([v, l]) => (
                            <option key={v} value={v}>
                                {tr(l)}
                            </option>
                        ))}
                    </select>
                    <label className="flex items-center gap-1 text-xs text-white/60">
                        <input
                            type="checkbox"
                            checked={option.required}
                            onChange={(e) =>
                                onChange(
                                    options.map((o, j) =>
                                        j === i
                                            ? {
                                                  ...o,
                                                  required: e.target.checked,
                                              }
                                            : o,
                                    ),
                                )
                            }
                        />
                        {tr('обов’язковий')}
                    </label>
                    <button
                        type="button"
                        aria-label={tr('Видалити')}
                        onClick={() =>
                            onChange(options.filter((_, j) => j !== i))
                        }
                        className="rounded-md p-1 text-white/45 hover:text-red-300"
                    >
                        <Trash2 className="size-3.5" />
                    </button>
                </div>
            ))}
            {options.length < 5 && (
                <button
                    type="button"
                    onClick={() =>
                        onChange([
                            ...options,
                            {
                                name: '',
                                description: '',
                                type: 3,
                                required: false,
                            },
                        ])
                    }
                    className="text-xs text-sky-400 hover:underline"
                >
                    + {tr('Параметр команди')}
                </button>
            )}
        </div>
    );
}

/** Відповідь: текст зі змінними, картка, кнопки; Dev Pro — варіанти й ШІ. Праворуч — як це виглядатиме. */
function ReplyEditor({
    reply,
    pro,
    onChange,
    noEphemeral,
    extraVars = [],
    nested = false,
}: {
    reply: BuilderReply;
    pro: boolean;
    onChange: (reply: BuilderReply) => void;
    noEphemeral?: boolean;
    extraVars?: string[];
    nested?: boolean;
}) {
    const [embedOpen, setEmbedOpen] = useState(Boolean(reply.embed));
    const set = (next: Partial<BuilderReply>) =>
        onChange({ ...reply, ...next });
    const buttons = reply.buttons ?? [];

    return (
        <div className={cn(nested && 'border-l-2 border-primary/30 pl-3')}>
            <div className="space-y-2">
                <textarea
                    value={reply.content}
                    rows={3}
                    maxLength={2000}
                    placeholder={
                        reply.ai
                            ? tr('Інструкція для ШІ: як відповідати')
                            : tr('Текст відповіді')
                    }
                    aria-label={tr('Текст відповіді')}
                    onChange={(e) => set({ content: e.target.value })}
                    className={cn(input, 'w-full resize-y')}
                />
                <div className="flex flex-wrap gap-1">
                    {[...VARIABLES, ...extraVars].map((v) => (
                        <button
                            key={v}
                            type="button"
                            onClick={() =>
                                set({ content: `${reply.content}${v}` })
                            }
                            className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-white/65 hover:bg-white/[0.12]"
                        >
                            {v}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/70">
                    {!noEphemeral && (
                        <label className="flex items-center gap-1.5">
                            <input
                                type="checkbox"
                                checked={Boolean(reply.ephemeral)}
                                onChange={(e) =>
                                    set({ ephemeral: e.target.checked })
                                }
                            />
                            {tr('Бачить лише той, хто викликав')}
                        </label>
                    )}
                    <label
                        className={cn(
                            'flex items-center gap-1.5',
                            !pro && 'opacity-50',
                        )}
                    >
                        <input
                            type="checkbox"
                            disabled={!pro}
                            checked={Boolean(reply.ai)}
                            onChange={(e) => set({ ai: e.target.checked })}
                        />
                        <Sparkles className="size-3.5 text-amber-300" />
                        {tr('ШІ-відповідь')}
                        {!pro && <Crown className="size-3 text-amber-300" />}
                    </label>
                    <button
                        type="button"
                        onClick={() => {
                            setEmbedOpen(!embedOpen);
                            if (embedOpen) set({ embed: null });
                        }}
                        className="text-sky-400 hover:underline"
                    >
                        {embedOpen
                            ? tr('Прибрати картку')
                            : `+ ${tr('Картка')}`}
                    </button>
                </div>
                {pro && (
                    <div className="space-y-1">
                        {(reply.variants ?? []).map((v, i) => (
                            <div key={i} className="flex gap-1.5">
                                <input
                                    value={v}
                                    aria-label={tr('Варіант відповіді')}
                                    onChange={(e) =>
                                        set({
                                            variants: (
                                                reply.variants ?? []
                                            ).map((x, j) =>
                                                j === i ? e.target.value : x,
                                            ),
                                        })
                                    }
                                    className={cn(input, 'min-w-0 flex-1')}
                                />
                                <button
                                    type="button"
                                    aria-label={tr('Видалити')}
                                    onClick={() =>
                                        set({
                                            variants: (
                                                reply.variants ?? []
                                            ).filter((_, j) => j !== i),
                                        })
                                    }
                                    className="text-white/45 hover:text-red-300"
                                >
                                    <Trash2 className="size-3.5" />
                                </button>
                            </div>
                        ))}
                        {(reply.variants ?? []).length < 10 && (
                            <button
                                type="button"
                                onClick={() =>
                                    set({
                                        variants: [
                                            ...(reply.variants ?? []),
                                            '',
                                        ],
                                    })
                                }
                                className="text-xs text-sky-400 hover:underline"
                            >
                                + {tr('Випадковий варіант')}
                            </button>
                        )}
                    </div>
                )}
                {embedOpen && (
                    <div className="grid gap-1.5 rounded-lg border-l-4 border-primary bg-black/20 p-2">
                        <input
                            value={reply.embed?.title ?? ''}
                            placeholder={tr('Заголовок картки')}
                            maxLength={256}
                            aria-label={tr('Заголовок картки')}
                            onChange={(e) =>
                                set({
                                    embed: {
                                        ...reply.embed,
                                        title: e.target.value,
                                    },
                                })
                            }
                            className={input}
                        />
                        <textarea
                            value={reply.embed?.description ?? ''}
                            rows={2}
                            placeholder={tr('Опис')}
                            aria-label={tr('Опис картки')}
                            onChange={(e) =>
                                set({
                                    embed: {
                                        ...reply.embed,
                                        description: e.target.value,
                                    },
                                })
                            }
                            className={input}
                        />
                        <div className="flex gap-1.5">
                            <input
                                type="color"
                                aria-label={tr('Колір')}
                                value={`#${(reply.embed?.color ?? 0x5b6cff).toString(16).padStart(6, '0')}`}
                                onChange={(e) =>
                                    set({
                                        embed: {
                                            ...reply.embed,
                                            color: parseInt(
                                                e.target.value.slice(1),
                                                16,
                                            ),
                                        },
                                    })
                                }
                                className="h-8 w-10 rounded bg-transparent"
                            />
                            <input
                                value={
                                    typeof reply.embed?.image === 'string'
                                        ? reply.embed.image
                                        : ''
                                }
                                placeholder={tr('Картинка: https://…')}
                                aria-label={tr('Картинка картки')}
                                onChange={(e) =>
                                    set({
                                        embed: {
                                            ...reply.embed,
                                            image: e.target.value,
                                        },
                                    })
                                }
                                className={cn(input, 'min-w-0 flex-1')}
                            />
                        </div>
                    </div>
                )}
                <div className="space-y-1.5">
                    {buttons.map((button, i) => {
                        const isLink = button.url !== undefined;
                        const update = (next: Partial<BuilderButton>) =>
                            set({
                                buttons: buttons.map((b, j) =>
                                    j === i ? { ...b, ...next } : b,
                                ),
                            });

                        return (
                            <div
                                key={i}
                                className="space-y-1.5 rounded-lg bg-white/[0.03] p-2"
                            >
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                        value={button.label}
                                        placeholder={tr('Напис кнопки')}
                                        maxLength={80}
                                        aria-label={tr('Напис кнопки')}
                                        onChange={(e) =>
                                            update({ label: e.target.value })
                                        }
                                        className={cn(input, 'w-40')}
                                    />
                                    {isLink ? (
                                        <input
                                            value={button.url}
                                            placeholder="https://"
                                            aria-label={tr('Посилання кнопки')}
                                            onChange={(e) =>
                                                update({ url: e.target.value })
                                            }
                                            className={cn(
                                                input,
                                                'min-w-0 flex-1 font-mono',
                                            )}
                                        />
                                    ) : (
                                        <>
                                            <select
                                                value={button.style ?? 1}
                                                aria-label={tr('Колір кнопки')}
                                                onChange={(e) =>
                                                    update({
                                                        style: Number(
                                                            e.target.value,
                                                        ),
                                                    })
                                                }
                                                className={input}
                                            >
                                                {STYLES.map(([v, l]) => (
                                                    <option key={v} value={v}>
                                                        {tr(l)}
                                                    </option>
                                                ))}
                                            </select>
                                            <label className="flex items-center gap-1 text-xs text-white/60">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(
                                                        button.update,
                                                    )}
                                                    onChange={(e) =>
                                                        update({
                                                            update: e.target
                                                                .checked,
                                                        })
                                                    }
                                                />
                                                {tr('замінити повідомлення')}
                                            </label>
                                        </>
                                    )}
                                    <button
                                        type="button"
                                        aria-label={tr('Видалити')}
                                        onClick={() =>
                                            set({
                                                buttons: buttons.filter(
                                                    (_, j) => j !== i,
                                                ),
                                            })
                                        }
                                        className="ml-auto text-white/45 hover:text-red-300"
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                </div>
                                {!isLink && button.reply && (
                                    <ReplyEditor
                                        nested
                                        reply={button.reply}
                                        pro={pro}
                                        noEphemeral={noEphemeral}
                                        onChange={(r) => update({ reply: r })}
                                    />
                                )}
                            </div>
                        );
                    })}
                    {buttons.length < 5 && (
                        <div className="flex gap-3 text-xs">
                            {!nested && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        set({
                                            buttons: [
                                                ...buttons,
                                                {
                                                    label: '',
                                                    style: 1,
                                                    reply: emptyReply(),
                                                },
                                            ],
                                        })
                                    }
                                    className="text-sky-400 hover:underline"
                                >
                                    + {tr('Кнопка з відповіддю')}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() =>
                                    set({
                                        buttons: [
                                            ...buttons,
                                            { label: '', url: '' },
                                        ],
                                    })
                                }
                                className="text-sky-400 hover:underline"
                            >
                                + {tr('Кнопка-посилання')}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
