import { SubscriptionMark } from '@/components/gc/subscription-mark';
import { TermsConsent } from '@/components/billing/terms-consent';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    AppWindow,
    Bot,
    Check,
    Clock,
    Copy,
    KeyRound,
    Layers,
    Plus,
    RotateCw,
    ShieldCheck,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ApiSandbox } from '@/components/developers/api-sandbox';
import {
    OverlayEditor,
    type OverlayConfig,
} from '@/components/developers/overlay-editor';
import {
    WebhookPanel,
    type WebhookInfo,
} from '@/components/developers/webhook-panel';
import { BotPanel } from '@/components/developers/bot-panel';
import { ProtectPanel } from '@/components/developers/protect-panel';
import type { ProtectInfo } from '@/components/developers/protect-panel';
import type { BotInfo } from '@/components/developers/bot-panel';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type DevApp = {
    id: number;
    name: string;
    description: string | null;
    website: string | null;
    client_id: string;
    public_key: string;
    has_secret: boolean;
    has_bot: boolean;
    bot_token_at: string | null;
    confidential: boolean;
    redirect_uris: string[];
    scopes: string[];
    blocked: boolean;
    blocked_reason: string | null;
    needs_2fa: boolean;
    previous_secret_until: string | null;
    previous_bot_until: string | null;
    secret_at: string | null;
    users: number;
    overlay: OverlayConfig;
    overlay_dirty: boolean;
    overlay_published_at: string | null;
    overlay_versions: { published_at: string | null }[];
    rate_limit: number | null;
    webhook: WebhookInfo;
    bot: BotInfo;
    protect: ProtectInfo;
};

type Props = {
    apps: DevApp[];
    scopes: { key: string; label: string }[];
    base: string;
    reference: {
        version: string;
        operations: {
            method: string;
            path: string;
            access: string;
            description: string;
            throttles: string[];
            sdk_method: string | null;
        }[];
        webhooks: Record<string, string>;
    };
    features: { modules: Feature[]; plugins: Feature[]; family_forum: boolean };
    limits: { user: number; app: number; apps: number };
    pro?: Pro;
    reveal: {
        app: number;
        client_secret?: string;
        bot_token?: string;
        access_token?: string;
        refresh_token?: string;
        webhook_secret?: string;
    } | null;
};

const TABS = [
    ['apps', 'Мої застосунки'],
    ['oauth', 'OAuth 2.1'],
    ['api', 'API'],
    ['bots', 'Боти'],
] as const;

function copy(value: string) {
    void navigator.clipboard?.writeText(value);
    toast.success(tr('Скопійовано.'));
}

function KeyLine({
    label,
    value,
    secret = false,
}: {
    label: string;
    value: string;
    secret?: boolean;
}) {
    return (
        <div className="grid gap-1">
            <span className="text-xs text-white/50">{label}</span>
            <div
                className={cn(
                    'flex items-center gap-2 rounded-xl px-3 py-2',
                    secret
                        ? 'bg-amber-500/10 ring-1 ring-amber-400/30'
                        : 'bg-white/[0.04]',
                )}
            >
                <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-white">
                    {value}
                </code>
                <button
                    type="button"
                    onClick={() => copy(value)}
                    aria-label={tr('Копіювати')}
                    className="rounded-lg p-1 text-white/50 hover:text-white"
                >
                    <Copy className="size-4" />
                </button>
            </div>
        </div>
    );
}

function Code({ children }: { children: string }) {
    return (
        <pre className="overflow-x-auto rounded-xl bg-black/40 p-3 font-mono text-[12.5px] leading-relaxed text-white/85">
            {children}
        </pre>
    );
}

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
};

/** GameCon Dev Pro (№305): що входить (обирає адміністрація), ціна й стан пакета. */
function ProCard({ pro, signedIn }: { pro: Pro; signedIn: boolean }) {
    const [busy, setBusy] = useState(false);
    const [agree, setAgree] = useState(false);
    const detail: Record<string, string | null> = {
        apps:
            pro.apps !== null
                ? tr('до {n} застосунків', { n: pro.apps })
                : null,
        rate:
            pro.rate !== null
                ? tr('{n} запитів за хвилину', { n: pro.rate })
                : null,
        ai:
            pro.ai_quota !== null
                ? tr(
                      '{n} відповідей на місяць · POST /api/developer/v1/server/ai/reply',
                      {
                          n: pro.ai_quota,
                      },
                  )
                : null,
        support: tr('звернення — першими в черзі'),
    };

    return (
        <section className="gc-solid space-y-3 rounded-2xl p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                        <SubscriptionMark kind="dev" className="size-6" />
                        GameCon Dev Pro
                    </h2>
                    <p className="mt-1 text-sm text-white/60">
                        {pro.active && pro.until
                            ? tr('Діє до {date}', {
                                  date: new Date(pro.until).toLocaleDateString(
                                      LOCALE,
                                  ),
                              })
                            : tr(
                                  '{price} ₴ за {days} днів, оплата карткою через plata by mono',
                                  {
                                      price: pro.price,
                                      days: pro.days,
                                  },
                              )}
                    </p>
                    <Link
                        href="/developers/pro"
                        className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
                    >
                        {tr('Усе, що дає Dev Pro →')}
                    </Link>
                </div>
                {signedIn && pro.offered && (
                    <div className="flex flex-col items-end gap-2">
                        {pro.active && (
                            <span className="text-sm tabular-nums">
                                {tr('{price} ₴ за {days} днів', {
                                    price: pro.price,
                                    days: pro.days,
                                })}
                            </span>
                        )}
                        <label className="flex max-w-xs items-start gap-2 text-xs text-muted-foreground">
                            <input
                                type="checkbox"
                                checked={agree}
                                onChange={(e) => setAgree(e.target.checked)}
                                className="mt-0.5"
                            />
                            <TermsConsent />
                        </label>
                        <button
                            type="button"
                            disabled={busy || !agree}
                            onClick={() =>
                                router.post(
                                    '/developers/pro',
                                    { consent: true },
                                    {
                                        preserveScroll: true,
                                        onStart: () => setBusy(true),
                                        onFinish: () => setBusy(false),
                                    },
                                )
                            }
                            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                            {pro.active ? tr('Продовжити') : tr('Купити')}
                        </button>
                    </div>
                )}
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
                {pro.features.map((feature) => (
                    <li
                        key={feature.key}
                        className="flex items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-2"
                    >
                        <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                        <span className="min-w-0 text-sm text-white/85">
                            {tr(feature.label)}
                            {detail[feature.key] && (
                                <span className="block text-xs text-white/50">
                                    {detail[feature.key]}
                                </span>
                            )}
                        </span>
                    </li>
                ))}
            </ul>
            {pro.active && pro.ai_quota !== null && (
                <p className="text-xs text-white/50">
                    {tr('ШІ-відповідей цього місяця: {used} з {quota}', {
                        used: pro.ai_used,
                        quota: pro.ai_quota,
                    })}
                </p>
            )}
        </section>
    );
}

/** /developers: свої застосунки й ключі, документація OAuth 2.1, API й ботів. */
export default function Developers({
    apps,
    scopes,
    base,
    limits,
    reference,
    features,
    reveal,
    pro,
}: Props) {
    const { auth } = usePage().props;
    const [tab, setTab] = useState<(typeof TABS)[number][0]>(
        auth.user ? 'apps' : 'oauth',
    );

    return (
        <>
            <Head title={tr('Розробникам')} />
            <div className="mx-auto max-w-4xl space-y-3.5">
                <header className="space-y-2">
                    <h1 className="gc-page-title">{tr('Розробникам')}</h1>
                    <p className="text-white/60">
                        {tr(
                            '«Увійти через GameCon» на вашому сайті, боти й інтеграції: застосунки з власними ключами, OAuth 2.1 з PKCE і публічний API.',
                        )}
                    </p>
                </header>

                <nav className="gc-solid-2 flex flex-wrap gap-1 rounded-xl p-1 text-sm">
                    {TABS.map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setTab(key)}
                            className={cn(
                                'rounded-lg px-3 py-1.5 font-medium transition',
                                tab === key
                                    ? 'gc-on'
                                    : 'text-white/60 hover:text-white',
                            )}
                        >
                            {tr(label)}
                        </button>
                    ))}
                    <Link
                        href="/developers/plugins"
                        className="rounded-lg px-3 py-1.5 font-medium text-white/60 hover:text-white"
                    >
                        {tr('Плагіни й SDK')}
                    </Link>
                    <Link
                        href="/developers/mods"
                        className="rounded-lg px-3 py-1.5 font-medium text-white/60 hover:text-white"
                    >
                        {tr('Моди')}
                    </Link>
                    <Link
                        href="/developers/ideas"
                        className="rounded-lg px-3 py-1.5 font-medium text-white/60 hover:text-white"
                    >
                        {tr('Ідеї інтеграцій')}
                    </Link>
                    <Link
                        href="/developers/servers"
                        className="rounded-lg px-3 py-1.5 font-medium text-white/60 hover:text-white"
                    >
                        {tr('Для серверів GTA')}
                    </Link>
                </nav>

                {pro && (pro.offered || pro.active) && (
                    <ProCard pro={pro} signedIn={Boolean(auth.user)} />
                )}

                {tab === 'apps' &&
                    (auth.user ? (
                        <AppsTab
                            apps={apps}
                            scopes={scopes}
                            limit={limits.apps}
                            reveal={reveal}
                        />
                    ) : (
                        <section className="gc-solid rounded-2xl p-3.5 text-sm text-white/70">
                            {tr('Увійдіть, щоб створити застосунок.')}
                        </section>
                    ))}
                {tab === 'oauth' && <OAuthDocs base={base} scopes={scopes} />}
                {tab === 'api' && (
                    <>
                        <ApiDocs
                            base={base}
                            limits={limits}
                            reference={reference}
                            features={features}
                        />
                        <ApiSandbox base={base} />
                    </>
                )}
                {tab === 'bots' && <BotDocs base={base} limits={limits} />}
            </div>
        </>
    );
}

function AppsTab({
    apps,
    scopes,
    limit,
    reveal,
}: {
    apps: DevApp[];
    scopes: Props['scopes'];
    limit: number;
    reveal: Props['reveal'];
}) {
    const [creating, setCreating] = useState(apps.length === 0);

    return (
        <div className="space-y-4">
            {apps.map((app) => (
                <AppCard
                    key={app.id}
                    app={app}
                    scopes={scopes}
                    reveal={reveal?.app === app.id ? reveal : null}
                />
            ))}
            {creating ? (
                <AppForm scopes={scopes} onCancel={() => setCreating(false)} />
            ) : (
                apps.length < limit && (
                    <button
                        type="button"
                        onClick={() => setCreating(true)}
                        className="gc-solid-2 flex w-full items-center justify-center gap-2 rounded-2xl p-4 text-sm font-semibold text-white/80 hover:text-white"
                    >
                        <Plus className="size-4" />
                        {tr('Новий застосунок')}
                    </button>
                )
            )}
        </div>
    );
}

function AppForm({
    app,
    scopes,
    onCancel,
}: {
    app?: DevApp;
    scopes: Props['scopes'];
    onCancel: () => void;
}) {
    const form = useForm({
        name: app?.name ?? '',
        description: app?.description ?? '',
        website: app?.website ?? '',
        confidential: app?.confidential ?? true,
        redirect_uris: (app?.redirect_uris ?? ['']).join('\n'),
        scopes: app?.scopes ?? ['profile'],
    });
    const submit = () => {
        form.transform((d) => ({
            ...d,
            redirect_uris: d.redirect_uris
                .split(/\s+/)
                .map((s) => s.trim())
                .filter(Boolean),
        }));
        const opts = { preserveScroll: true, onSuccess: () => onCancel() };
        if (app) form.put(`/developers/apps/${app.id}`, opts);
        else form.post('/developers/apps', opts);
    };
    const input =
        'input-glass w-full rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/35';
    const errors = form.errors as Record<string, string>;
    const uriError = Object.entries(errors).find(([k]) =>
        k.startsWith('redirect_uris'),
    )?.[1];

    return (
        <section data-app-form className="gc-solid space-y-3 rounded-2xl p-3.5">
            <h2 className="font-display text-lg font-bold text-white">
                {app ? tr('Налаштування застосунку') : tr('Новий застосунок')}
            </h2>
            <label className="grid gap-1 text-sm text-white/70">
                {tr('Назва')}
                <input
                    className={input}
                    value={form.data.name}
                    onChange={(e) => form.setData('name', e.target.value)}
                    maxLength={60}
                />
                {errors.name && (
                    <span className="text-xs text-rose-300">{errors.name}</span>
                )}
            </label>
            <label className="grid gap-1 text-sm text-white/70">
                {tr('Опис (бачать люди на екрані згоди)')}
                <input
                    className={input}
                    value={form.data.description}
                    onChange={(e) =>
                        form.setData('description', e.target.value)
                    }
                    maxLength={300}
                />
            </label>
            <label className="grid gap-1 text-sm text-white/70">
                {tr('Сайт')}
                <input
                    className={input}
                    value={form.data.website}
                    onChange={(e) => form.setData('website', e.target.value)}
                    placeholder="https://"
                />
                {errors.website && (
                    <span className="text-xs text-rose-300">
                        {errors.website}
                    </span>
                )}
            </label>
            <label className="grid gap-1 text-sm text-white/70">
                {tr('Адреси повернення (redirect URI), по одній у рядку')}
                <textarea
                    data-plain
                    className={cn(input, 'min-h-20 font-mono text-[13px]')}
                    value={form.data.redirect_uris}
                    onChange={(e) =>
                        form.setData('redirect_uris', e.target.value)
                    }
                    placeholder="https://example.com/auth/gamecon/callback"
                />
                {uriError && (
                    <span className="text-xs text-rose-300">{uriError}</span>
                )}
            </label>
            <label className="flex items-start gap-2 text-sm text-white/75">
                <input
                    type="checkbox"
                    className="mt-1"
                    checked={!form.data.confidential}
                    onChange={(e) =>
                        form.setData('confidential', !e.target.checked)
                    }
                />
                <span>
                    {tr('Публічний клієнт (SPA чи мобільний застосунок)')}
                    <span className="block text-xs text-white/45">
                        {tr(
                            'Без секретного ключа: захист лише через PKCE. Для сайту з сервером лишайте вимкненим.',
                        )}
                    </span>
                </span>
            </label>
            <fieldset className="grid gap-1.5">
                <legend className="mb-1 text-sm text-white/70">
                    {tr('Права, які застосунок може просити')}
                </legend>
                {scopes.map((s) => (
                    <label
                        key={s.key}
                        className="flex items-center gap-2 text-sm text-white/80"
                    >
                        <input
                            type="checkbox"
                            disabled={s.key === 'profile'}
                            checked={form.data.scopes.includes(s.key)}
                            onChange={(e) =>
                                form.setData(
                                    'scopes',
                                    e.target.checked
                                        ? [...form.data.scopes, s.key]
                                        : form.data.scopes.filter(
                                              (x) => x !== s.key,
                                          ),
                                )
                            }
                        />
                        <code className="font-mono text-xs text-primary">
                            {s.key}
                        </code>
                        <span className="text-white/60">{tr(s.label)}</span>
                    </label>
                ))}
            </fieldset>
            <div className="flex justify-end gap-2">
                <button
                    type="button"
                    onClick={onCancel}
                    className="rounded-xl px-4 py-2 text-sm text-white/70 hover:text-white"
                >
                    {tr('Скасувати')}
                </button>
                <button
                    type="button"
                    disabled={form.processing}
                    onClick={submit}
                    className="btn-glow rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50"
                >
                    {app ? tr('Зберегти') : tr('Створити')}
                </button>
            </div>
        </section>
    );
}

function AppCard({
    app,
    scopes,
    reveal,
}: {
    app: DevApp;
    scopes: Props['scopes'];
    reveal: Props['reveal'];
}) {
    const [editing, setEditing] = useState(false);
    const [overlay, setOverlay] = useState(false);
    const [personal, setPersonal] = useState<string[]>(['profile']);
    const post = (url: string, data: Record<string, string | string[]> = {}) =>
        router.post(url, data, { preserveScroll: true });
    const rotate = (what: 'secret' | 'bot' | 'public', ask: string) => {
        if (confirm(ask)) post(`/developers/apps/${app.id}/rotate`, { what });
    };
    // Секрет і токен бота — з перехідним періодом: старий ще діє, поки ви оновлюєте сервер.
    const [rotating, setRotating] = useState<'secret' | 'bot' | null>(null);

    if (editing)
        return (
            <AppForm
                app={app}
                scopes={scopes}
                onCancel={() => setEditing(false)}
            />
        );

    return (
        <section
            id={`app-${app.id}`}
            className="gc-solid space-y-4 rounded-2xl p-3.5"
        >
            <div className="flex flex-wrap items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                    <AppWindow className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <h2 className="font-display text-lg font-bold text-white">
                        {app.name}
                    </h2>
                    <p className="text-xs text-white/50">
                        {app.confidential
                            ? tr('Конфіденційний клієнт')
                            : tr('Публічний клієнт (PKCE)')}
                        {' · '}
                        {tr('{n} людей підключили', { n: app.users })}
                    </p>
                    {app.needs_2fa && (
                        <p className="mt-1 text-xs text-amber-300">
                            {tr(
                                'Застосунком уже користуються люди — нові ключі, токени й вебхук лише з двофакторним захистом.',
                            )}{' '}
                            <Link
                                href="/settings/security"
                                className="underline"
                            >
                                {tr('Увімкнути')}
                            </Link>
                        </p>
                    )}
                    {app.blocked && (
                        <p className="mt-1 text-xs text-rose-300">
                            {tr('Заблоковано адміністрацією')}
                            {app.blocked_reason
                                ? `: ${app.blocked_reason}`
                                : ''}
                        </p>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => setOverlay((o) => !o)}
                    aria-expanded={overlay}
                    className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-white/70 hover:bg-white/[0.06] hover:text-white"
                >
                    <Layers className="size-4" />
                    {tr('Оверлей')}
                </button>
                <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="rounded-lg px-3 py-1.5 text-sm text-white/70 hover:bg-white/[0.06] hover:text-white"
                >
                    {tr('Змінити')}
                </button>
                <button
                    type="button"
                    onClick={() => {
                        if (
                            confirm(
                                tr(
                                    'Видалити «{name}»? Усі токени й ключі перестануть діяти.',
                                    { name: app.name },
                                ),
                            )
                        )
                            router.delete(`/developers/apps/${app.id}`);
                    }}
                    aria-label={tr('Видалити')}
                    className="rounded-lg p-2 text-rose-300 hover:bg-rose-500/10"
                >
                    <Trash2 className="size-4" />
                </button>
            </div>

            {overlay && (
                <OverlayEditor
                    appId={app.id}
                    appName={app.name}
                    initial={app.overlay}
                    dirty={app.overlay_dirty}
                    publishedAt={app.overlay_published_at}
                    versions={app.overlay_versions}
                    onClose={() => setOverlay(false)}
                />
            )}

            {reveal && (
                <div className="space-y-2 rounded-2xl bg-amber-500/[0.07] p-3">
                    <p className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                        <KeyRound className="size-4" />
                        {tr('Скопіюйте зараз — більше не покажемо')}
                    </p>
                    {reveal.client_secret && (
                        <KeyLine
                            label={tr('Секретний ключ (client_secret)')}
                            value={reveal.client_secret}
                            secret
                        />
                    )}
                    {reveal.bot_token && (
                        <KeyLine
                            label={tr('Токен бота')}
                            value={reveal.bot_token}
                            secret
                        />
                    )}
                    {reveal.access_token && (
                        <KeyLine
                            label={tr('OAuth-токен доступу (1 год)')}
                            value={reveal.access_token}
                            secret
                        />
                    )}
                    {reveal.refresh_token && (
                        <KeyLine
                            label={tr('Refresh-токен (30 днів)')}
                            value={reveal.refresh_token}
                            secret
                        />
                    )}
                    {reveal.webhook_secret && (
                        <KeyLine
                            label={tr('Секрет вебхука')}
                            value={reveal.webhook_secret}
                            secret
                        />
                    )}
                </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
                <KeyLine label={tr('Client ID')} value={app.client_id} />
                <KeyLine
                    label={tr('Публічний ключ (можна в браузері)')}
                    value={app.public_key}
                />
            </div>
            <div className="grid gap-2 text-sm">
                {app.confidential && (
                    <Row
                        icon={KeyRound}
                        title={tr('Секретний ключ')}
                        hint={
                            app.has_secret
                                ? tr('Збережено. Тримайте лише на сервері.')
                                : tr('Ще немає')
                        }
                        action={tr('Новий секрет')}
                        onClick={() => setRotating('secret')}
                    />
                )}
                {app.previous_secret_until && (
                    <GraceLine
                        appId={app.id}
                        what="secret"
                        until={app.previous_secret_until}
                    />
                )}
                {rotating === 'secret' && (
                    <RotateChooser
                        appId={app.id}
                        what="secret"
                        onClose={() => setRotating(null)}
                    />
                )}
                <Row
                    icon={Bot}
                    title={tr('Токен бота')}
                    hint={
                        app.has_bot
                            ? tr('Діє. Запити: Authorization: Bot …')
                            : tr('Для дій від імені застосунку без людини')
                    }
                    action={app.has_bot ? tr('Новий токен') : tr('Створити')}
                    onClick={() =>
                        app.has_bot
                            ? setRotating('bot')
                            : post(`/developers/apps/${app.id}/rotate`, {
                                  what: 'bot',
                              })
                    }
                />
                {app.previous_bot_until && (
                    <GraceLine
                        appId={app.id}
                        what="bot"
                        until={app.previous_bot_until}
                    />
                )}
                {rotating === 'bot' && (
                    <RotateChooser
                        appId={app.id}
                        what="bot"
                        onClose={() => setRotating(null)}
                    />
                )}
                <Row
                    icon={RotateCw}
                    title={tr('Публічний ключ')}
                    hint={tr('Змініть, якщо ключ потрапив туди, де не треба')}
                    action={tr('Новий ключ')}
                    onClick={() =>
                        rotate('public', tr('Замінити публічний ключ?'))
                    }
                />
            </div>

            <div className="space-y-2 rounded-2xl bg-white/[0.03] p-3">
                <p className="flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldCheck className="size-4 text-primary" />
                    {tr('OAuth-токен на свій акаунт (для перевірки API)')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                    {app.scopes.map((s) => (
                        <button
                            key={s}
                            type="button"
                            onClick={() =>
                                setPersonal((p) =>
                                    p.includes(s)
                                        ? p.filter((x) => x !== s)
                                        : [...p, s],
                                )
                            }
                            className={cn(
                                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs',
                                personal.includes(s)
                                    ? 'bg-primary/20 text-white'
                                    : 'bg-white/[0.05] text-white/55',
                            )}
                        >
                            {personal.includes(s) && (
                                <Check className="size-3" />
                            )}
                            {s}
                        </button>
                    ))}
                </div>
                <button
                    type="button"
                    disabled={personal.length === 0}
                    onClick={() =>
                        post(`/developers/apps/${app.id}/personal-token`, {
                            scopes: personal,
                        })
                    }
                    className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                    {tr('Видати токен')}
                </button>
            </div>

            <BotPanel
                appId={app.id}
                appName={app.name}
                hasToken={app.has_bot}
                bot={app.bot}
            />

            <WebhookPanel appId={app.id} webhook={app.webhook} />

            <ProtectPanel
                appId={app.id}
                clientId={app.client_id}
                protect={app.protect}
            />

            {app.rate_limit && (
                <p className="text-xs text-white/45">
                    {tr('Ліміт від адміністрації: {n} запитів на хвилину', {
                        n: app.rate_limit,
                    })}
                </p>
            )}

            <p className="text-xs text-white/45">
                {tr('Адреси повернення')}:{' '}
                <span className="font-mono">
                    {app.redirect_uris.join(', ')}
                </span>
            </p>
        </section>
    );
}

/** Новий секрет чи токен бота: скільки ще діятиме старий (поки ви оновлюєте сервер). */
function RotateChooser({
    appId,
    what,
    onClose,
}: {
    appId: number;
    what: 'secret' | 'bot';
    onClose: () => void;
}) {
    const [grace, setGrace] = useState(24);
    const options = [
        { hours: 0, label: tr('Одразу') },
        { hours: 1, label: tr('1 година') },
        { hours: 24, label: tr('24 години') },
        { hours: 168, label: tr('7 днів') },
    ];

    return (
        <div className="space-y-2.5 rounded-xl bg-white/[0.05] p-3 ring-1 ring-white/10">
            <p className="text-sm font-semibold text-white">
                {what === 'secret'
                    ? tr('Новий секрет: скільки ще діятиме старий?')
                    : tr('Новий токен бота: скільки ще діятиме старий?')}
            </p>
            <div className="flex flex-wrap gap-1.5">
                {options.map((g) => (
                    <button
                        key={g.hours}
                        type="button"
                        aria-pressed={grace === g.hours}
                        onClick={() => setGrace(g.hours)}
                        className={cn(
                            'rounded-full px-3 py-1 text-xs ring-1',
                            grace === g.hours
                                ? 'bg-primary/20 text-white ring-primary/50'
                                : 'text-white/65 ring-white/10',
                        )}
                    >
                        {g.label}
                    </button>
                ))}
            </div>
            <p className="text-xs text-white/50">
                {grace === 0
                    ? tr(
                          'Старий ключ перестане діяти одразу — так роблять, якщо його вкрали.',
                      )
                    : tr(
                          'Обидва ключі діятимуть разом — встигнете оновити сервер без простою. Вимкнути старий можна раніше.',
                      )}
            </p>
            <div className="flex gap-2">
                <button
                    type="button"
                    onClick={() =>
                        router.post(
                            `/developers/apps/${appId}/rotate`,
                            { what, grace },
                            { preserveScroll: true, onSuccess: onClose },
                        )
                    }
                    className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-white"
                >
                    {tr('Створити новий')}
                </button>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl px-3 py-1.5 text-sm text-white/60"
                >
                    {tr('Скасувати')}
                </button>
            </div>
        </div>
    );
}

/** Старий ключ ще діє до … — можна вимкнути раніше. */
function GraceLine({
    appId,
    what,
    until,
}: {
    appId: number;
    what: 'secret' | 'bot';
    until: string;
}) {
    return (
        <p className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            <Clock className="size-3.5" />
            {what === 'secret'
                ? tr('Старий секрет ще діє до {time}', {
                      time: new Date(until).toLocaleString(LOCALE),
                  })
                : tr('Старий токен бота ще діє до {time}', {
                      time: new Date(until).toLocaleString(LOCALE),
                  })}
            <button
                type="button"
                onClick={() =>
                    router.post(
                        `/developers/apps/${appId}/rotate/expire`,
                        { what },
                        { preserveScroll: true },
                    )
                }
                className="ml-auto rounded-lg px-2 py-0.5 font-semibold text-amber-100 hover:bg-white/[0.08]"
            >
                {tr('Вимкнути зараз')}
            </button>
        </p>
    );
}

function Row({
    icon: Icon,
    title,
    hint,
    action,
    onClick,
}: {
    icon: typeof Bot;
    title: string;
    hint: string;
    action: string;
    onClick: () => void;
}) {
    return (
        <div className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2">
            <Icon className="size-4 shrink-0 text-white/55" />
            <div className="min-w-0 flex-1">
                <p className="text-white">{title}</p>
                <p className="truncate text-xs text-white/45">{hint}</p>
            </div>
            <button
                type="button"
                onClick={onClick}
                className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-white/[0.06]"
            >
                {action}
            </button>
        </div>
    );
}

function OAuthDocs({
    base,
    scopes,
}: {
    base: string;
    scopes: Props['scopes'];
}) {
    return (
        <section className="gc-solid space-y-4 rounded-2xl p-3.5 text-sm text-white/75">
            <h2 className="font-display text-xl font-bold text-white">
                {tr('Увійти через GameCon (OAuth 2.1)')}
            </h2>
            <p>
                {tr(
                    'Лише код авторизації з PKCE (S256) — для всіх клієнтів. Implicit і password grant не підтримуються. Адреса повернення має точно збігатися з однією зі збережених.',
                )}
            </p>
            <h3 className="font-semibold text-white">
                {tr('1. Відправте людину на сторінку згоди')}
            </h3>
            <Code>{`${base}/oauth/authorize?response_type=code
  &client_id=gc_…
  &redirect_uri=https://example.com/callback
  &scope=profile friends
  &state=випадковий_рядок
  &code_challenge=BASE64URL(SHA256(code_verifier))
  &code_challenge_method=S256`}</Code>
            <p>
                {tr(
                    'Після згоди повернемо на redirect_uri з ?code=…&state=…&iss=…. Перевірте, що state збігається.',
                )}
            </p>
            <h3 className="font-semibold text-white">
                {tr('2. Обміняйте код на токени')}
            </h3>
            <Code>{`curl -X POST ${base}/oauth/token \\
  -u "gc_…:gcs_…" \\
  -d grant_type=authorization_code \\
  -d code=… \\
  -d redirect_uri=https://example.com/callback \\
  -d code_verifier=…`}</Code>
            <Code>{`{ "access_token": "gca_…", "token_type": "Bearer",
  "expires_in": 3600, "refresh_token": "gcr_…", "scope": "profile friends" }`}</Code>
            <h3 className="font-semibold text-white">
                {tr('3. Оновлення й відкликання')}
            </h3>
            <Code>{`curl -X POST ${base}/oauth/token -u "gc_…:gcs_…" \\
  -d grant_type=refresh_token -d refresh_token=gcr_…

curl -X POST ${base}/oauth/revoke -u "gc_…:gcs_…" -d token=gca_…`}</Code>
            <p className="text-white/60">
                {tr(
                    'Refresh-токен одноразовий: кожне оновлення видає нову пару. Повторне використання старого відкликає всі токени (захист від крадіжки). Публічні клієнти передають лише client_id без секрету.',
                )}
            </p>
            <p>
                {tr('Метадані сервера (RFC 8414)')}:{' '}
                <a
                    className="font-mono text-primary"
                    href="/.well-known/oauth-authorization-server"
                >
                    /.well-known/oauth-authorization-server
                </a>
            </p>
            <h3 className="font-semibold text-white">{tr('Права (scope)')}</h3>
            <ul className="grid gap-1">
                {scopes.map((s) => (
                    <li key={s.key} className="flex gap-2">
                        <code className="w-28 shrink-0 font-mono text-primary">
                            {s.key}
                        </code>
                        <span>{tr(s.label)}</span>
                    </li>
                ))}
            </ul>
        </section>
    );
}

type Feature = { key: string; name: string; description: string };
function ApiDocs({
    base,
    limits,
    reference,
    features,
}: Pick<Props, 'limits' | 'features' | 'reference'> & { base: string }) {
    const [query, setQuery] = useState('');
    const matches = (...terms: string[]) =>
        terms.join(' ').toLowerCase().includes(query.trim().toLowerCase());
    const rows = reference.operations.filter((op) =>
        matches(
            op.method,
            op.path,
            op.access,
            op.description,
            op.sdk_method ?? '',
        ),
    );

    return (
        <section className="gc-solid space-y-4 rounded-2xl p-3.5 text-sm text-(--gc-text)">
            <h2 className="font-display text-xl font-bold text-(--gc-text)">
                {tr('Публічний API')} {reference.version}
            </h2>
            <div className="flex flex-wrap gap-x-5 gap-y-2 font-semibold">
                <a
                    className="text-primary hover:underline"
                    href={base + '/sdk/v1/gamecon-sdk.js'}
                >
                    Web SDK {reference.version} ↗
                </a>
                <a
                    className="text-primary hover:underline"
                    href={base + '/api/developer/v1/catalog'}
                >
                    gamecon-api.json ↗
                </a>
            </div>
            <p>
                {tr(
                    'Доступні модулі та плагіни залежать від акаунта. Для перевірки через API запитайте право capabilities. Читання тем GameCon Family потребує окремого права forum:read.',
                )}
            </p>
            <input
                type="search"
                className="gc-solid-2 h-11 w-full rounded-xl px-3 text-(--gc-text)"
                aria-label={tr('Пошук у довіднику')}
                placeholder={tr(
                    'Метод API чи SDK, шлях, право, модуль або плагін',
                )}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
            />
            {(['modules', 'plugins'] as const).map((group) => {
                const items = features[group].filter((item) =>
                    matches(item.key, item.name, item.description),
                );
                return (
                    <details key={group} className="rounded-xl bg-white/5 p-3">
                        <summary className="cursor-pointer">
                            {group === 'modules' ? tr('Модулі') : tr('Плагіни')}{' '}
                            ({items.length})
                        </summary>
                        {items.map((item) => (
                            <p key={item.key} className="mt-2">
                                <code className="text-primary">{item.key}</code>{' '}
                                · <strong>{tr(item.name)}</strong> —{' '}
                                {tr(item.description)}
                            </p>
                        ))}
                    </details>
                );
            })}
            <h2 className="font-display text-lg font-bold text-(--gc-text)">
                {tr('Методи')} ({rows.length})
            </h2>
            <p>
                {tr('Адреса')}:{' '}
                <code className="font-mono text-primary">
                    {base}/api/developer/v1
                </code>
                {' · '}
                {tr('Для методів OAuth')}{' '}
                <code className="font-mono">Authorization: Bearer gca_…</code>
            </p>
            <div className="overflow-x-auto">
                <table className="w-full text-left wrap-anywhere max-sm:block">
                    <thead className="text-xs whitespace-nowrap text-(--gc-text-2) max-sm:sr-only">
                        <tr>
                            <th className="py-1 pr-3">{tr('Метод')}</th>
                            <th className="py-1 pr-3">{tr('Шлях')}</th>
                            <th className="py-1 pr-3">{tr('Доступ')}</th>
                            <th className="py-1">{tr('Що робить')}</th>
                        </tr>
                    </thead>
                    <tbody className="max-sm:block">
                        {rows.map(
                            ({
                                method: m,
                                path: p,
                                access: s,
                                description: d,
                                throttles,
                                sdk_method,
                            }) => (
                                <tr
                                    key={m + p}
                                    className="border-t border-current/10 align-top max-sm:grid max-sm:grid-cols-[auto_1fr] max-sm:py-2"
                                >
                                    <td className="py-1.5 pr-3 font-mono text-xs whitespace-nowrap text-primary">
                                        {m}
                                    </td>
                                    <td className="py-1.5 pr-3 font-mono text-xs sm:w-[38%]">
                                        {p
                                            .split('/')
                                            .slice(1)
                                            .map((segment, i) => (
                                                <span key={i}>
                                                    <wbr />/{segment}
                                                </span>
                                            ))}
                                        {sdk_method && (
                                            <code className="mt-1 block font-semibold text-primary">
                                                sdk.{sdk_method}()
                                            </code>
                                        )}
                                    </td>
                                    <td className="py-1.5 pr-3 font-mono text-xs text-(--gc-text-2) max-sm:col-span-2">
                                        <span className="sm:hidden">
                                            {tr('Доступ')} ·{' '}
                                        </span>
                                        {s}
                                    </td>
                                    <td className="py-1.5 max-sm:col-span-2">
                                        {tr(d)}{' '}
                                        {throttles.map((limit) => {
                                            const [requests, minutes] =
                                                limit.split(',');
                                            return (
                                                <small
                                                    key={limit}
                                                    className="mt-1 block text-(--gc-text-2)"
                                                >
                                                    {tr(
                                                        'Ліміт — {requests} запитів за {minutes} хв',
                                                        { requests, minutes },
                                                    )}
                                                </small>
                                            );
                                        })}
                                    </td>
                                </tr>
                            ),
                        )}
                    </tbody>
                </table>
            </div>
            <Code>{`curl ${base}/api/developer/v1/me -H "Authorization: Bearer gca_…"`}</Code>
            <p className="text-white/60">
                {tr(
                    'Ліміт — {n} запитів на хвилину на токен (заголовки X-GameCon-RateLimit-*). Помилки: 401 invalid_token, 403 insufficient_scope, 429 rate_limited.',
                    { n: limits.user },
                )}
            </p>
            <h3 className="pt-2 font-display text-lg font-bold text-white">
                {tr('Вебхуки')}
            </h3>
            {Object.entries(reference.webhooks).map(([event, label]) => (
                <p key={event}>
                    <code>{event}</code> · {tr(label)}
                </p>
            ))}
            <p>
                {tr(
                    'Тестова подія webhook.test. Невдалу доставку повторимо тричі (10 с, 1 хв, 5 хв). Перевіряйте підпис і відкидайте запити старші за 5 хвилин.',
                )}
            </p>
            <Code>{`POST /your/webhook
X-GameCon-Event: post.created
X-GameCon-Delivery: 5f0c…-uuid
X-GameCon-Timestamp: 1765500000
X-GameCon-Signature: sha256=hex(hmac_sha256(secret, timestamp + "." + body))

{"id":"5f0c…","event":"post.created","created_at":"…","data":{"user":{"id":7,"username":"…"},"post":{"id":123,"body":"…","url":"…"}}}`}</Code>
        </section>
    );
}

function BotDocs({ base, limits }: { base: string; limits: Props['limits'] }) {
    return (
        <section className="gc-solid space-y-4 rounded-2xl p-3.5 text-sm text-white/75">
            <h2 className="font-display text-xl font-bold text-white">
                {tr('Боти GameCon')}
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-white/[0.04] p-3">
                    <p className="font-semibold text-white">
                        {tr('Початківцям — конструктор')}
                    </p>
                    <p className="mt-1 text-white/60">
                        {tr(
                            'Без коду й без сервера: команди через «/», картки, кнопки, автовідповіді, привітання. Створіть застосунок → «Бот» → «Конструктор».',
                        )}
                    </p>
                </div>
                <div className="rounded-xl bg-white/[0.04] p-3">
                    <p className="font-semibold text-white">
                        {tr('Профі — власний код')}
                    </p>
                    <p className="mt-1 text-white/60">
                        {tr(
                            'Ваш бот на своєму сервері чи VDS: REST API, команди й кнопки, підпис Ed25519, події на вебхук.',
                        )}{' '}
                        <Link
                            href="/developers/bots"
                            className="text-sky-400 hover:underline"
                        >
                            {tr('Повна документація')}
                        </Link>
                    </p>
                </div>
            </div>
            <h3 className="font-semibold text-white">
                {tr('Ключі застосунку')}
            </h3>
            <ul className="grid gap-2">
                <li>
                    <b className="text-white">Client ID</b> (
                    <code className="font-mono">gc_…</code>) —{' '}
                    {tr('ім’я застосунку в OAuth, не секрет.')}
                </li>
                <li>
                    <b className="text-white">{tr('Публічний ключ')}</b> (
                    <code className="font-mono">gcp_…</code>) —{' '}
                    {tr(
                        'для публічних даних без людини; можна вбудувати в браузер чи віджет.',
                    )}
                </li>
                <li>
                    <b className="text-white">{tr('Секретний ключ')}</b> (
                    <code className="font-mono">gcs_…</code>) —{' '}
                    {tr('лише на вашому сервері, для обміну коду на токени.')}
                </li>
                <li>
                    <b className="text-white">{tr('OAuth-токен')}</b> (
                    <code className="font-mono">gca_…</code>) —{' '}
                    {tr('доступ від імені людини, що дала згоду; живе годину.')}
                </li>
                <li>
                    <b className="text-white">{tr('Токен бота')}</b> (
                    <code className="font-mono">gcb_…</code>) —{' '}
                    {tr('дії від імені самого застосунку; тримайте як пароль.')}
                </li>
            </ul>
            <Code>{`curl ${base}/api/developer/v1/public/app -H "Authorization: Bot gcb_…"
curl ${base}/api/developer/v1/public/users/nick -H "X-GameCon-Key: gcp_…"
curl ${base}/api/developer/v1/public/users/nick/posts -H "X-GameCon-Key: gcp_…"`}</Code>
            <p className="text-white/60">
                {tr('Ліміт ключа застосунку — {n} запитів на хвилину.', {
                    n: limits.app,
                })}
            </p>
            <p className="text-white/60">
                {tr(
                    'Двофакторний вхід на GameCon можна підтверджувати кодами з вбудованого автентифікатора застосунку GameCon (як Google Authenticator).',
                )}
            </p>
        </section>
    );
}
