import { router } from '@inertiajs/react';
import { Check, Send, Webhook } from 'lucide-react';
import { useState } from 'react';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type WebhookInfo = {
    url: string | null;
    events: string[];
    has_secret: boolean;
    deliveries: {
        id: number;
        event: string;
        status: 'pending' | 'ok' | 'failed';
        code: number | null;
        attempts: number;
        error: string | null;
        at: string | null;
    }[];
};

const EVENTS: [string, string][] = [
    ['app.authorized', 'Людина підключила застосунок'],
    ['app.revoked', 'Людина відключила застосунок'],
    ['post.created', 'Новий публічний пост людини (потрібен posts:read)'],
    ['GUILD_CREATE', 'Бота встановили в групу чи ЛС'],
    ['GUILD_DELETE', 'Бота прибрали'],
    ['MESSAGE_CREATE', 'Нове повідомлення в каналі бота'],
    ['MESSAGE_UPDATE', 'Повідомлення змінено'],
    ['MESSAGE_DELETE', 'Повідомлення видалено'],
    ['INTERACTION_CREATE', 'Команда чи кнопка (без Interactions Endpoint URL)'],
];

/** Вебхук застосунку: адреса, події, секрет підпису, тестовий виклик і журнал доставок. */
export function WebhookPanel({
    appId,
    webhook,
}: {
    appId: number;
    webhook: WebhookInfo;
}) {
    const [url, setUrl] = useState(webhook.url ?? '');
    const [events, setEvents] = useState<string[]>(webhook.events);
    const base = `/developers/apps/${appId}/webhook`;
    const opts = { preserveScroll: true };

    return (
        <div className="space-y-3 rounded-2xl bg-white/[0.03] p-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-white">
                <Webhook className="size-4 text-primary" />
                {tr('Вебхук')}
            </p>
            <p className="text-xs text-white/50">
                {tr(
                    'Надсилаємо POST із JSON на вашу https-адресу. Підпис: X-GameCon-Signature = sha256 HMAC від «timestamp.тіло» секретом вебхука.',
                )}
            </p>
            <label className="grid gap-1 text-xs text-white/60">
                {tr('Адреса (https)')}
                <input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com/gamecon/webhook"
                    className="rounded-xl bg-black/30 px-3 py-2 font-mono text-sm text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                />
            </label>
            <div className="flex flex-wrap gap-1.5">
                {EVENTS.map(([key, label]) => {
                    const on = events.includes(key);
                    return (
                        <button
                            key={key}
                            type="button"
                            title={tr(label)}
                            aria-pressed={on}
                            onClick={() =>
                                setEvents((list) =>
                                    on
                                        ? list.filter((x) => x !== key)
                                        : [...list, key],
                                )
                            }
                            className={cn(
                                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs',
                                on
                                    ? 'bg-primary/20 text-white'
                                    : 'bg-white/[0.05] text-white/55',
                            )}
                        >
                            {on && <Check className="size-3" />}
                            {key}
                        </button>
                    );
                })}
            </div>
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={() => router.put(base, { url, events }, opts)}
                    className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-white"
                >
                    {tr('Зберегти')}
                </button>
                {webhook.url && (
                    <button
                        type="button"
                        onClick={() => router.post(`${base}/test`, {}, opts)}
                        className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm text-white/75 hover:bg-white/[0.06]"
                    >
                        <Send className="size-4" />
                        {tr('Тестовий виклик')}
                    </button>
                )}
                {webhook.has_secret && (
                    <button
                        type="button"
                        onClick={() => {
                            if (
                                confirm(
                                    tr(
                                        'Новий секрет вебхука? Старий підпис перестане збігатися.',
                                    ),
                                )
                            )
                                router.post(`${base}/secret`, {}, opts);
                        }}
                        className="rounded-xl px-3 py-1.5 text-sm text-white/75 hover:bg-white/[0.06]"
                    >
                        {tr('Новий секрет')}
                    </button>
                )}
            </div>
            {webhook.deliveries.length > 0 && (
                <ul className="divide-y divide-white/[0.05] text-xs">
                    {webhook.deliveries.map((d) => (
                        <li
                            key={d.id}
                            className="flex items-center gap-2 py-1.5"
                        >
                            <span
                                className={cn(
                                    'size-2 shrink-0 rounded-full',
                                    d.status === 'ok'
                                        ? 'bg-emerald-400'
                                        : d.status === 'failed'
                                          ? 'bg-rose-400'
                                          : 'bg-white/30',
                                )}
                            />
                            <span className="font-mono text-white/80">
                                {d.event}
                            </span>
                            <span className="text-white/45">
                                {d.code ?? '—'}
                                {d.attempts > 1 &&
                                    ` · ${tr('спроб: {n}', { n: d.attempts })}`}
                            </span>
                            {d.error && (
                                <span className="min-w-0 flex-1 truncate text-rose-300/80">
                                    {d.error}
                                </span>
                            )}
                            <span className="ml-auto shrink-0 text-white/35">
                                {d.at ? timeAgo(d.at) : ''}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
