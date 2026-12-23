import { thumb } from '@/lib/thumb';
import { Link, router } from '@inertiajs/react';
import {
    Blocks,
    Bot,
    Code2,
    Copy,
    FlaskConical,
    Flag,
    ImagePlus,
    Link2,
    Radio,
    TriangleAlert,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BotBuilderEditor } from '@/components/developers/bot-builder';
import type { BuilderConfig } from '@/components/developers/bot-builder';
import { BotStats } from '@/components/developers/bot-stats';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type BotInfo = {
    enabled: boolean;
    name: string | null;
    avatar: string | null;
    public: boolean;
    interactions_url: string | null;
    public_key: string | null;
    message_content: boolean;
    gateway_at: string | null;
    problems: { source: string; since: string | null; reason: string | null }[];
    installs: number;
    sandbox: { name: string; url: string } | null;
    reports: Record<string, number>;
    install_url: string;
    builder: BuilderConfig;
    limits: {
        commands: number;
        keywords: number;
        schedule: number;
        filter: number;
    };
    pro: boolean;
    catalog: {
        listed: boolean;
        description: string | null;
        category: string | null;
        status: 'off' | 'removed' | 'listed' | 'not_ready';
        removed_reason: string | null;
        categories: Record<string, string>;
    };
};

const PROBLEMS: Record<string, string> = {
    endpoint: tr('Бот не відповідає на команди'),
    webhook: tr('Вебхук не приймає події'),
    gateway: tr('Бот від’єднався від шлюзу'),
};

const copy = (value: string) => {
    void navigator.clipboard?.writeText(value);
    toast.success(tr('Скопійовано.'));
};

/**
 * Бот застосунку — два шляхи: «Конструктор» без коду (бот працює на GameCon) і «Власний код»
 * на вашому сервері чи VDS (Interactions Endpoint URL, REST API, вебхук подій).
 */
export function BotPanel({
    appId,
    appName,
    hasToken,
    bot,
}: {
    appId: number;
    appName: string;
    hasToken: boolean;
    bot: BotInfo;
}) {
    const [mode, setMode] = useState<'builder' | 'code'>(
        bot.interactions_url || (hasToken && !bot.builder.enabled)
            ? 'code'
            : 'builder',
    );
    const [form, setForm] = useState<BotForm>({
        enabled: bot.enabled,
        name: bot.name ?? '',
        public: bot.public,
        interactions_url: bot.interactions_url ?? '',
        message_content: bot.message_content,
        listed: bot.catalog.listed,
        description: bot.catalog.description ?? '',
        category: bot.catalog.category ?? '',
    });
    const [busy, setBusy] = useState(false);
    const save = (next = form) =>
        router.put(`/developers/apps/${appId}/bot`, next, {
            preserveScroll: true,
            onError: (errors) => {
                if (errors.listed) {
                    setForm((f) => ({ ...f, listed: false }));
                    toast.error(errors.listed);
                }
            },
            onStart: () => setBusy(true),
            onFinish: () => setBusy(false),
        });
    const avatar = (file: File) => {
        const data = new FormData();
        data.append('avatar', file);
        router.post(`/developers/apps/${appId}/bot/avatar`, data, {
            preserveScroll: true,
            forceFormData: true,
        });
    };

    return (
        <div
            id={`bot-${appId}`}
            className="space-y-3 rounded-2xl bg-white/[0.03] p-3"
        >
            <div className="flex flex-wrap items-center gap-3">
                <label className="group relative cursor-pointer">
                    {bot.avatar ? (
                        <img
                            src={thumb(bot.avatar, 160)}
                            alt=""
                            className="size-12 rounded-xl object-cover"
                        />
                    ) : (
                        <span className="grid size-12 place-items-center rounded-xl bg-primary/15 text-primary">
                            <Bot className="size-6" />
                        </span>
                    )}
                    <span className="absolute inset-0 grid place-items-center rounded-xl bg-black/60 opacity-0 transition group-hover:opacity-100">
                        <ImagePlus className="size-4 text-white" />
                    </span>
                    <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        aria-label={tr('Аватар бота')}
                        onChange={(e) =>
                            e.target.files?.[0] && avatar(e.target.files[0])
                        }
                    />
                </label>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">
                        {tr('Бот')} · {form.name || appName}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-white/50">
                        <Users className="size-3.5" />
                        {tr('Встановлено: {n}', { n: bot.installs })}
                    </p>
                    {Object.keys(bot.reports).length > 0 && (
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-red-300">
                            <Flag className="size-3.5" />
                            {tr('Скарги людей:')}{' '}
                            {Object.entries(bot.reports)
                                .map(([label, n]) => `${tr(label)} — ${n}`)
                                .join(', ')}
                        </p>
                    )}
                </div>
                <label className="flex items-center gap-2 text-sm text-white/80">
                    <input
                        type="checkbox"
                        className="size-4 accent-(--primary)"
                        checked={form.enabled}
                        onChange={(e) => {
                            const next = { ...form, enabled: e.target.checked };
                            setForm(next);
                            save(next);
                        }}
                    />
                    {tr('Бот увімкнений')}
                </label>
            </div>

            {bot.problems.map((problem) => (
                <div
                    key={problem.source}
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl bg-red-500/10 px-3 py-2.5 text-sm text-red-200"
                >
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                    <div className="min-w-0">
                        <p className="font-semibold">
                            {tr(PROBLEMS[problem.source] ?? 'Бот не працює')}
                            {problem.since && ` · ${timeAgo(problem.since)}`}
                        </p>
                        <p className="text-xs opacity-85">
                            {problem.reason && `${tr(problem.reason)} `}
                            {tr(
                                'Щойно бот відповість, ця позначка зникне, а вам прийде сповіщення.',
                            )}
                        </p>
                    </div>
                </div>
            ))}

            {form.enabled && (
                <>
                    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
                        <FlaskConical className="size-5 shrink-0 text-primary" />
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white">
                                {tr('Тестова група')}
                            </p>
                            <p className="text-xs text-white/50">
                                {bot.sandbox
                                    ? bot.sandbox.name
                                    : tr(
                                          'Закрита спільнота, де бот уже стоїть з усіма правами. Пробуйте команди без справжніх людей.',
                                      )}
                            </p>
                        </div>
                        {bot.sandbox ? (
                            <Link
                                href={bot.sandbox.url}
                                className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-white"
                            >
                                {tr('Відкрити')}
                            </Link>
                        ) : (
                            <button
                                type="button"
                                onClick={() =>
                                    router.post(
                                        `/developers/apps/${appId}/bot/sandbox`,
                                    )
                                }
                                className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-white"
                            >
                                {tr('Створити')}
                            </button>
                        )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                        <label className="grid gap-1 text-xs text-white/60">
                            {tr('Ім’я в чатах')}
                            <input
                                value={form.name}
                                maxLength={40}
                                placeholder={appName}
                                onChange={(e) =>
                                    setForm({ ...form, name: e.target.value })
                                }
                                onBlur={() => save()}
                                className="rounded-xl bg-black/30 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                            />
                        </label>
                        <div className="grid gap-1 text-xs text-white/60">
                            {tr('Посилання-запрошення')}
                            <div className="flex gap-1.5">
                                <input
                                    aria-label={tr('Посилання-запрошення')}
                                    readOnly
                                    value={bot.install_url}
                                    className="min-w-0 flex-1 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs text-white/80 ring-1 ring-white/10"
                                />
                                <button
                                    type="button"
                                    onClick={() => copy(bot.install_url)}
                                    aria-label={tr('Копіювати')}
                                    className="rounded-xl bg-white/[0.07] px-2.5 text-white/80 hover:bg-white/[0.12]"
                                >
                                    <Copy className="size-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-white/70">
                        <input
                            type="checkbox"
                            className="size-4 accent-(--primary)"
                            checked={form.public}
                            onChange={(e) => {
                                const next = {
                                    ...form,
                                    public: e.target.checked,
                                };
                                setForm(next);
                                save(next);
                            }}
                        />
                        {tr(
                            'Публічний бот — додати може будь-хто (інакше лише ви)',
                        )}
                    </label>
                    {form.public && (
                        <CatalogSettings
                            form={form}
                            setForm={setForm}
                            save={save}
                            catalog={bot.catalog}
                        />
                    )}
                    {bot.installs > 0 && <BotStats appId={appId} />}

                    <div
                        role="tablist"
                        className="grid grid-cols-2 gap-1 rounded-xl bg-black/30 p-1 text-sm"
                    >
                        {(
                            [
                                [
                                    'builder',
                                    Blocks,
                                    'Конструктор',
                                    tr('без коду'),
                                ],
                                [
                                    'code',
                                    Code2,
                                    tr('Власний код'),
                                    tr('свій сервер, VDS'),
                                ],
                            ] as const
                        ).map(([key, Icon, label, hint]) => (
                            <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={mode === key}
                                onClick={() => setMode(key)}
                                className={cn(
                                    'flex items-center justify-center gap-2 rounded-lg px-3 py-2 transition',
                                    mode === key
                                        ? 'bg-primary text-white'
                                        : 'text-white/60 hover:text-white',
                                )}
                            >
                                <Icon className="size-4" />
                                <span className="font-medium">{tr(label)}</span>
                                <span className="hidden text-xs opacity-70 sm:inline">
                                    · {tr(hint)}
                                </span>
                            </button>
                        ))}
                    </div>

                    {mode === 'builder' ? (
                        <BotBuilderEditor
                            appId={appId}
                            config={bot.builder}
                            limits={bot.limits}
                            pro={bot.pro}
                            hasEndpoint={Boolean(bot.interactions_url)}
                            name={form.name || appName}
                            installs={bot.installs}
                        />
                    ) : (
                        <div className="space-y-3">
                            <p className="text-xs text-white/55">
                                {tr(
                                    'Ваш код на своєму сервері чи VDS: REST API (/api/bot/v10), взаємодії з підписом Ed25519, шлюз реального часу і події на вебхук. Для Node.js — бібліотека gamecon.js.',
                                )}{' '}
                                <Link
                                    href="/developers/bots"
                                    className="text-sky-400 hover:underline"
                                >
                                    {tr('Документація')}
                                </Link>
                            </p>
                            <label className="grid gap-1 text-xs text-white/60">
                                {tr('Interactions Endpoint URL')}
                                <input
                                    value={form.interactions_url}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            interactions_url: e.target.value,
                                        })
                                    }
                                    placeholder="https://bot.example.com/interactions"
                                    className="rounded-xl bg-black/30 px-3 py-2 font-mono text-sm text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                                />
                                <span className="text-white/40">
                                    {tr(
                                        'Під час збереження надішлемо PING — адреса має відповісти {"type":1}. Порожньо — взаємодії йдуть подією INTERACTION_CREATE у шлюз реального часу і на вебхук.',
                                    )}
                                </span>
                            </label>
                            {bot.public_key && (
                                <div className="grid gap-1 text-xs text-white/60">
                                    {tr('Публічний ключ (перевірка підпису)')}
                                    <button
                                        type="button"
                                        onClick={() =>
                                            copy(bot.public_key ?? '')
                                        }
                                        className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 text-left font-mono text-xs break-all text-white/80 ring-1 ring-white/10 hover:ring-white/20"
                                    >
                                        <span className="min-w-0 flex-1">
                                            {bot.public_key}
                                        </span>
                                        <Copy className="size-3.5 shrink-0" />
                                    </button>
                                </div>
                            )}
                            <p className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-white/65">
                                <Radio className="size-3.5" />
                                <b className="text-white/85">
                                    {tr('Шлюз реального часу')}
                                </b>
                                {bot.gateway_at
                                    ? tr('бот підключався {when}', {
                                          when: timeAgo(bot.gateway_at),
                                      })
                                    : tr(
                                          'ще не підключався — запустіть npm run gateway із шаблону Node.js (gamecon.js).',
                                      )}
                                <a
                                    href="/developers/bots#gateway"
                                    className="text-sky-400 hover:underline"
                                >
                                    {tr('Як це працює')}
                                </a>
                            </p>
                            <label className="flex items-start gap-2 text-xs text-white/70">
                                <input
                                    type="checkbox"
                                    className="mt-0.5 size-4 accent-(--primary)"
                                    checked={form.message_content}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            message_content: e.target.checked,
                                        })
                                    }
                                />
                                <span>
                                    <b className="text-white/85">
                                        MESSAGE_CONTENT
                                    </b>{' '}
                                    —{' '}
                                    {tr(
                                        'бачити текст усіх повідомлень у каналах (без цього — лише ЛС, згадки бота й власні повідомлення).',
                                    )}
                                </span>
                            </label>
                            {!hasToken && (
                                <p className="flex items-center gap-1.5 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                                    <Link2 className="size-3.5" />
                                    {tr(
                                        'Створіть токен бота вище — ним ваш код входить у REST API.',
                                    )}
                                </p>
                            )}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => save()}
                                className="rounded-xl bg-primary px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                {tr('Зберегти')}
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

type BotForm = {
    enabled: boolean;
    name: string;
    public: boolean;
    interactions_url: string;
    message_content: boolean;
    listed: boolean;
    description: string;
    category: string;
};

/** Показ у каталозі ботів (/bots): опис, категорія й поточний стан. */
function CatalogSettings({
    form,
    setForm,
    save,
    catalog,
}: {
    form: BotForm;
    setForm: (form: BotForm) => void;
    save: (next?: BotForm) => void;
    catalog: BotInfo['catalog'];
}) {
    const status =
        catalog.status === 'listed'
            ? { text: tr('У каталозі'), tone: 'text-emerald-300' }
            : catalog.status === 'removed'
              ? {
                    text: tr('Адміністрація прибрала з каталогу: {reason}', {
                        reason: catalog.removed_reason ?? '—',
                    }),
                    tone: 'text-red-300',
                }
              : catalog.status === 'not_ready'
                ? {
                      text: tr(
                          'Ще не видно: потрібен токен бота або увімкнений конструктор.',
                      ),
                      tone: 'text-amber-300',
                  }
                : null;

    return (
        <div className="space-y-2 rounded-xl bg-black/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm text-white/80">
                    <input
                        type="checkbox"
                        className="size-4 accent-(--primary)"
                        checked={form.listed}
                        onChange={(e) => {
                            const next = { ...form, listed: e.target.checked };
                            setForm(next);
                            save(next);
                        }}
                    />
                    {tr('Показувати в каталозі ботів')}
                </label>
                <Link
                    href="/bots"
                    className="text-xs text-sky-400 hover:underline"
                >
                    {tr('Відкрити каталог')}
                </Link>
            </div>
            {form.listed && status && (
                <p className={cn('text-xs', status.tone)}>{status.text}</p>
            )}
            <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
                <label className="grid gap-1 text-xs text-white/60">
                    {tr('Опис для каталогу (від 20 символів)')}
                    <textarea
                        value={form.description}
                        maxLength={300}
                        rows={2}
                        placeholder={tr(
                            'Що вміє бот і кому він стане в пригоді',
                        )}
                        onChange={(e) =>
                            setForm({ ...form, description: e.target.value })
                        }
                        onBlur={() => save()}
                        className="resize-none rounded-xl bg-black/30 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                    />
                </label>
                <label className="grid content-start gap-1 text-xs text-white/60">
                    {tr('Категорія')}
                    <select
                        value={form.category}
                        onChange={(e) => {
                            const next = { ...form, category: e.target.value };
                            setForm(next);
                            save(next);
                        }}
                        className="rounded-xl bg-black/30 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                    >
                        <option value="">{tr('Оберіть…')}</option>
                        {Object.entries(catalog.categories).map(
                            ([key, label]) => (
                                <option key={key} value={key}>
                                    {tr(label)}
                                </option>
                            ),
                        )}
                    </select>
                </label>
            </div>
        </div>
    );
}
