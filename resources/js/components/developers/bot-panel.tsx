import { Link, router } from '@inertiajs/react';
import {
    Blocks,
    Bot,
    Code2,
    Copy,
    ImagePlus,
    Link2,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BotBuilderEditor } from '@/components/developers/bot-builder';
import type { BuilderConfig } from '@/components/developers/bot-builder';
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
    installs: number;
    install_url: string;
    builder: BuilderConfig;
    limits: {
        commands: number;
        keywords: number;
        schedule: number;
        filter: number;
    };
    pro: boolean;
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
    const [form, setForm] = useState({
        enabled: bot.enabled,
        name: bot.name ?? '',
        public: bot.public,
        interactions_url: bot.interactions_url ?? '',
        message_content: bot.message_content,
    });
    const [busy, setBusy] = useState(false);
    const save = (next = form) =>
        router.put(`/developers/apps/${appId}/bot`, next, {
            preserveScroll: true,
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
                            src={bot.avatar}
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

            {form.enabled && (
                <>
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

                    <div
                        role="tablist"
                        className="grid grid-cols-2 gap-1 rounded-xl bg-black/30 p-1 text-sm"
                    >
                        {(
                            [
                                ['builder', Blocks, 'Конструктор', 'без коду'],
                                [
                                    'code',
                                    Code2,
                                    'Власний код',
                                    'свій сервер, VDS',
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
                        />
                    ) : (
                        <div className="space-y-3">
                            <p className="text-xs text-white/55">
                                {tr(
                                    'Ваш код на своєму сервері чи VDS: REST API як у Discord (/api/bot/v10), взаємодії з підписом Ed25519 і події на вебхук. Бібліотеки для Discord переносяться із заміною базової адреси.',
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
                                        'Під час збереження надішлемо PING — адреса має відповісти {"type":1}. Порожньо — взаємодії йдуть подією INTERACTION_CREATE на вебхук.',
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
