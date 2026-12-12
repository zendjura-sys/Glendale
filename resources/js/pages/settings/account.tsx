import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Archive,
    CircleCheck,
    CircleX,
    Download,
    LogOut,
    Monitor,
    Smartphone,
    Snowflake,
} from 'lucide-react';
import { SettingsCard, SettingsSwitch } from '@/layouts/settings/layout';
import { GcIdCard } from '@/components/settings/gcid-card';
import type { GcIdSummary } from '@/components/settings/gcid-card';
import { formatDate, timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { WebPushSettings } from '@/components/gc/web-push-toggle';
import { SCOPE_LABELS } from '@/components/servers/server-apps';
import { cn } from '@/lib/utils';

type Props = {
    gcid?: GcIdSummary;
    telegram: {
        available: boolean;
        username: string | null;
        discord: string | null;
    };
    connections: {
        client_id: number;
        name: string;
        server: string;
        slug: string;
        scopes: string[];
        last_used_at: string | null;
    }[];
    sessions: {
        id: number;
        device: string;
        ip: string | null;
        last_active_at: string;
        current: boolean;
    }[];
    tokens: { id: number; name: string; last_used_at: string | null }[];
    logins: {
        id: number;
        method: string;
        success: boolean;
        device: string;
        ip: string | null;
        at: string;
    }[];
    appeals: {
        id: number;
        kind: string;
        body: string;
        status: 'pending' | 'accepted' | 'rejected';
        reply: string | null;
        created_at: string;
        due_at?: string;
    }[];
    trust?: {
        level: number;
        label: string;
        limits: string[];
        next: string | null;
    };
    strikes?: {
        id: number;
        reason: string;
        rule?: string | null;
        appeal?: 'pending' | 'accepted' | 'rejected' | null;
        active: boolean;
        expires_at: string;
        created_at: string;
    }[];
    appealKinds: Record<string, string>;
    mute: { until: string | null; reason: string | null } | null;
    hideProfanity: boolean;
    exports?: {
        id: number;
        status: 'pending' | 'ready' | 'expired' | 'failed';
        size: number;
        created_at: string;
        expires_at: string | null;
        url: string | null;
    }[];
    loginAlerts?: boolean;
    teenMode: { on: boolean; locked: boolean };
};

const field =
    'input-glass w-full rounded-xl px-3.5 text-sm text-white placeholder:text-white/30 focus:outline-none';

const row = 'gc-row flex items-center gap-3 py-3 text-sm';

function methodLabel(method: string): string {
    const labels: Record<string, string> = {
        password: tr('Пароль'),
        google: 'Google',
        discord: 'Discord',
        passkey: tr('Ключ доступу'),
        '2fa': tr('Код 2FA'),
        app: tr('Застосунок'),
        register: tr('Реєстрація'),
    };

    return labels[method] ?? method;
}

function statusLabel(status: Props['appeals'][number]['status']): string {
    if (status === 'accepted') return tr('Прийнято');
    if (status === 'rejected') return tr('Відхилено');

    return tr('На розгляді');
}

export default function Account({
    gcid,
    telegram,
    connections,
    sessions,
    tokens,
    logins,
    appeals,
    appealKinds,
    mute,
    hideProfanity,
    exports = [],
    loginAlerts = true,
    teenMode,
    strikes = [],
    trust,
}: Props) {
    const appeal = useForm({
        kind: mute ? 'mute' : 'content',
        body: '',
    });
    const freeze = useForm({ password: '' });
    const options = { preserveScroll: true };
    const others = sessions.filter((s) => !s.current).length + tokens.length;

    return (
        <>
            <Head title={tr('Акаунт')} />
            <div className="space-y-7">
                {gcid && <GcIdCard gcid={gcid} />}
                <SettingsCard
                    title={tr('Сповіщення в браузері')}
                    description={tr('Push-сповіщення сайту на цьому пристрої.')}
                >
                    <WebPushSettings />
                </SettingsCard>
                <SettingsCard
                    list
                    title={tr('Telegram і Discord')}
                    description={tr(
                        'Щоб кнопки «Піду» в групах ботів GameCon записували саме вас.',
                    )}
                >
                    <div>
                        <div className="gc-row flex flex-wrap items-center gap-3 py-3">
                            <span className="min-w-0 flex-1 text-sm text-white">
                                Telegram
                                <span className="block text-xs text-white/45">
                                    {telegram.username !== null
                                        ? telegram.username
                                            ? `@${telegram.username}`
                                            : tr('Прив’язано')
                                        : tr('Не прив’язано')}
                                </span>
                            </span>
                            {telegram.username !== null ? (
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.delete(
                                            '/bots/telegram/account',
                                            options,
                                        )
                                    }
                                    className="text-sm font-medium text-red-400 hover:text-red-400"
                                >
                                    {tr('Відв’язати')}
                                </button>
                            ) : telegram.available ? (
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.post('/bots/telegram/account')
                                    }
                                    className="btn-glow h-9 rounded-xl px-4 text-sm font-semibold"
                                >
                                    {tr('Прив’язати Telegram')}
                                </button>
                            ) : (
                                <span className="text-xs text-white/40">
                                    {tr('Скоро')}
                                </span>
                            )}
                        </div>
                        <div className="gc-row flex flex-wrap items-center gap-3 py-3">
                            <span className="min-w-0 flex-1 text-sm text-white">
                                Discord
                                <span className="block text-xs text-white/45">
                                    {telegram.discord !== null
                                        ? telegram.discord || tr('Прив’язано')
                                        : tr(
                                              'Увійдіть через Discord на сторінці входу, щоб прив’язати.',
                                          )}
                                </span>
                            </span>
                        </div>
                    </div>
                </SettingsCard>
                {connections.length > 0 && (
                    <SettingsCard
                        list
                        title={tr('Підключені сервери')}
                        description={tr(
                            'Сервери, куди ви входили через GameCon. Скасуйте доступ, якщо більше там не граєте.',
                        )}
                    >
                        <ul>
                            {connections.map((item) => (
                                <li
                                    key={item.client_id}
                                    className="gc-row flex items-center gap-3 py-3"
                                >
                                    <span className="min-w-0 flex-1">
                                        <Link
                                            href={`/servers/${item.slug}`}
                                            className="block truncate text-sm font-semibold text-white hover:underline"
                                        >
                                            {item.server}
                                        </Link>
                                        <span className="block truncate text-xs text-white/45">
                                            {item.name} ·{' '}
                                            {item.scopes
                                                .map(
                                                    (scope) =>
                                                        SCOPE_LABELS()[scope] ??
                                                        scope,
                                                )
                                                .join(', ')}
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            router.delete(
                                                `/settings/account/connections/${item.client_id}`,
                                                options,
                                            )
                                        }
                                        className="shrink-0 text-sm font-medium text-red-400 hover:text-red-400"
                                    >
                                        {tr('Скасувати')}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </SettingsCard>
                )}
                <SettingsCard
                    list
                    title={tr('Пристрої і сесії')}
                    description={tr(
                        'Де ви зараз увійшли. Завершіть сесію, якщо не впізнаєте пристрій.',
                    )}
                >
                    <ul>
                        {sessions.map((session) => (
                            <li key={session.id} className={row}>
                                <Monitor className="size-5 shrink-0 text-white/50" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium text-white">
                                        {session.device}
                                    </span>
                                    <span className="block truncate text-xs text-white/45">
                                        {session.ip ?? '—'} ·{' '}
                                        {session.current
                                            ? tr('цей пристрій')
                                            : timeAgo(session.last_active_at)}
                                    </span>
                                </span>
                                {session.current ? (
                                    <span className="rounded-chip bg-gc-mint/15 px-2 py-0.5 text-xs font-medium text-gc-mint">
                                        {tr('Зараз')}
                                    </span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            router.delete(
                                                `/settings/account/sessions/${session.id}`,
                                                options,
                                            )
                                        }
                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-white/70 transition hover:bg-[var(--gc-l3)] hover:text-white"
                                    >
                                        <LogOut className="size-4" />
                                        {tr('Завершити')}
                                    </button>
                                )}
                            </li>
                        ))}
                        {tokens.map((token) => (
                            <li key={`t${token.id}`} className={row}>
                                <Smartphone className="size-5 shrink-0 text-white/50" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium text-white">
                                        {tr('Застосунок GameCon')} ·{' '}
                                        {token.name}
                                    </span>
                                    <span className="block truncate text-xs text-white/45">
                                        {token.last_used_at
                                            ? timeAgo(token.last_used_at)
                                            : '—'}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.delete(
                                            `/settings/account/tokens/${token.id}`,
                                            options,
                                        )
                                    }
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-white/70 transition hover:bg-[var(--gc-l3)] hover:text-white"
                                >
                                    <LogOut className="size-4" />
                                    {tr('Вийти')}
                                </button>
                            </li>
                        ))}
                    </ul>
                    {others > 0 && (
                        <button
                            type="button"
                            onClick={() =>
                                router.delete(
                                    '/settings/account/sessions',
                                    options,
                                )
                            }
                            className="flex min-h-12 w-full items-center gap-2 border-[var(--gc-hairline)] py-3 text-[15px] font-medium text-red-400 transition hover:text-red-400"
                        >
                            <LogOut className="size-4" />
                            {tr('Завершити всі інші сесії')}
                        </button>
                    )}
                    <SettingsSwitch
                        label={tr('Лист про вхід з нового пристрою')}
                        checked={loginAlerts}
                        onChange={(on) =>
                            router.put(
                                '/settings/account/login-alerts',
                                { on },
                                options,
                            )
                        }
                    />
                </SettingsCard>

                <SettingsCard
                    list
                    title={tr('Журнал входів')}
                    description={tr('Останні спроби увійти в акаунт')}
                >
                    {logins.length === 0 ? (
                        <p className="py-3.5 text-sm text-white/45">
                            {tr('Поки що порожньо.')}
                        </p>
                    ) : (
                        <ul>
                            {logins.map((login) => (
                                <li key={login.id} className={row}>
                                    {login.success ? (
                                        <CircleCheck className="size-5 shrink-0 text-gc-mint" />
                                    ) : (
                                        <CircleX className="size-5 shrink-0 text-gc-coral" />
                                    )}
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate font-medium text-white">
                                            {methodLabel(login.method)} ·{' '}
                                            {login.device}
                                        </span>
                                        <span className="block truncate text-xs text-white/45">
                                            {login.ip ?? '—'} ·{' '}
                                            {timeAgo(login.at)}
                                            {!login.success &&
                                                ` · ${tr('невдала спроба')}`}
                                        </span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </SettingsCard>

                <SettingsCard
                    list
                    title={tr('Образливі слова')}
                    description={tr(
                        'Ховати мат зірочками в записах, коментарях і чатах — лише для вас',
                    )}
                >
                    <SettingsSwitch
                        label={tr('Приховувати образливі слова')}
                        checked={hideProfanity}
                        onChange={(hide) =>
                            router.put(
                                '/settings/account/profanity',
                                { hide },
                                options,
                            )
                        }
                    />
                </SettingsCard>

                <SettingsCard
                    list
                    title={tr('Підлітковий режим')}
                    description={
                        teenMode.locked
                            ? tr(
                                  'Увімкнено за датою народження й діє до 18 років: писати в особисті можуть лише друзі, незнайомі дорослі не бачать вас у пошуку, образливі слова приховано.',
                              )
                            : tr(
                                  'Писати в особисті зможуть лише друзі, незнайомі дорослі не бачитимуть вас у пошуку, образливі слова й оголошення паті 18+ буде приховано.',
                              )
                    }
                >
                    <SettingsSwitch
                        label={tr('Підлітковий режим')}
                        checked={teenMode.on}
                        disabled={teenMode.locked}
                        onChange={(on) => {
                            // Якщо батьки задали PIN, без нього режим не вимкнути.
                            const pin = on
                                ? null
                                : window.prompt(
                                      tr(
                                          'Батьківський PIN (якщо батьки його задали)',
                                      ),
                                  );
                            router.put(
                                '/settings/account/teen-mode',
                                pin ? { on, parent_pin: pin } : { on },
                                options,
                            );
                        }}
                    />
                </SettingsCard>

                {trust && (
                    <SettingsCard
                        title={tr('Рівень довіри')}
                        description={tr(
                            'Права ростуть з активністю: так ми захищаємо всіх від спаму й шахраїв.',
                        )}
                    >
                        <p className="text-sm font-semibold text-white">
                            {trust.label}
                        </p>
                        {trust.limits.map((l) => (
                            <p key={l} className="text-xs text-white/55">
                                • {l}
                            </p>
                        ))}
                        {trust.next && (
                            <p className="mt-1 text-xs text-white/45">
                                {tr('Далі: {next}', { next: trust.next })}
                            </p>
                        )}
                    </SettingsCard>
                )}

                <SettingsCard
                    title={tr('Оскарження рішення модерації')}
                    description={tr(
                        'Якщо вам обмежили можливість писати або видалили вміст помилково',
                    )}
                >
                    {mute && (
                        <p className="mb-4 rounded-xl bg-gc-amber/10 px-3.5 py-3 text-sm text-gc-amber">
                            {tr('Вам заборонено писати до {date}.', {
                                date: mute.until ? formatDate(mute.until) : '—',
                            })}
                            {mute.reason && ` ${mute.reason}`}
                        </p>
                    )}
                    {strikes.length > 0 && (
                        <div className="gc-solid-2 mb-4 rounded-xl p-3.5">
                            <p className="text-sm font-medium text-white">
                                {tr('Страйки: активних {count} з 5', {
                                    count: strikes.filter((s) => s.active)
                                        .length,
                                })}
                            </p>
                            <p className="mt-0.5 text-xs text-white/45">
                                {tr(
                                    'Страйк діє 90 днів. 3 активні — заборона писати на добу, 5 — на тиждень. Вважаєте помилкою — оскаржте нижче.',
                                )}
                            </p>
                            <ul className="mt-2 space-y-1 text-sm">
                                {strikes.map((s) => (
                                    <li
                                        key={s.id}
                                        className={cn(
                                            'flex gap-2',
                                            s.active
                                                ? 'text-white/80'
                                                : 'text-white/35 line-through',
                                        )}
                                    >
                                        <span className="min-w-0 flex-1">
                                            {s.rule && (
                                                <span className="block text-xs font-semibold text-amber-200/90">
                                                    {tr('Правило {rule}', {
                                                        rule: s.rule,
                                                    })}
                                                </span>
                                            )}
                                            {s.reason}
                                            {s.appeal && (
                                                <span className="block text-xs text-white/50">
                                                    {s.appeal === 'pending'
                                                        ? tr(
                                                              'Оскарження розглядають',
                                                          )
                                                        : s.appeal ===
                                                            'accepted'
                                                          ? tr(
                                                                'Оскарження прийнято',
                                                            )
                                                          : tr(
                                                                'Оскарження відхилено',
                                                            )}
                                                </span>
                                            )}
                                        </span>
                                        <span className="shrink-0 text-xs text-white/45">
                                            {s.active
                                                ? tr('до {date}', {
                                                      date: formatDate(
                                                          s.expires_at,
                                                      ),
                                                  })
                                                : formatDate(s.created_at)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            appeal.post('/settings/account/appeals', {
                                ...options,
                                onSuccess: () => appeal.reset('body'),
                            });
                        }}
                        className="grid gap-3"
                    >
                        <select
                            value={appeal.data.kind}
                            onChange={(event) =>
                                appeal.setData('kind', event.target.value)
                            }
                            aria-label={tr('Що оскаржуєте')}
                            className={cn(field, 'h-11')}
                        >
                            {Object.entries(appealKinds)
                                .filter(([key]) => key !== 'ban')
                                .map(([key, label]) => (
                                    <option key={key} value={key}>
                                        {tr(label)}
                                    </option>
                                ))}
                        </select>
                        <textarea
                            value={appeal.data.body}
                            onChange={(event) =>
                                appeal.setData('body', event.target.value)
                            }
                            rows={4}
                            maxLength={2000}
                            placeholder={tr(
                                'Що сталося і чому рішення варто переглянути',
                            )}
                            className={cn(field, 'py-2.5')}
                        />
                        {appeal.errors.body && (
                            <p className="text-xs text-red-400">
                                {appeal.errors.body}
                            </p>
                        )}
                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={
                                    appeal.processing ||
                                    appeal.data.body.trim().length < 10
                                }
                                className="btn-glow rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                            >
                                {tr('Надіслати')}
                            </button>
                        </div>
                    </form>
                    {appeals.length > 0 && (
                        <ul className="mt-4 space-y-2">
                            {appeals.map((item) => (
                                <li
                                    key={item.id}
                                    className="gc-solid-2 rounded-xl px-3.5 py-3 text-sm"
                                >
                                    <p className="flex flex-wrap items-center gap-2 text-xs text-white/50">
                                        <span>
                                            {tr(appealKinds[item.kind] ?? '')}
                                        </span>
                                        <span>·</span>
                                        <span>{timeAgo(item.created_at)}</span>
                                        {item.status === 'pending' &&
                                            item.due_at && (
                                                <span>
                                                    ·{' '}
                                                    {tr('відповімо до {date}', {
                                                        date: formatDate(
                                                            item.due_at,
                                                        ),
                                                    })}
                                                </span>
                                            )}
                                        <span
                                            className={cn(
                                                'rounded-chip px-2 py-0.5 font-medium',
                                                item.status === 'accepted' &&
                                                    'bg-gc-mint/15 text-gc-mint',
                                                item.status === 'rejected' &&
                                                    'bg-gc-coral/15 text-gc-coral',
                                                item.status === 'pending' &&
                                                    'gc-solid-2 text-white/70',
                                            )}
                                        >
                                            {statusLabel(item.status)}
                                        </span>
                                    </p>
                                    <p className="mt-1 whitespace-pre-line text-white/80">
                                        {item.body}
                                    </p>
                                    {item.reply && (
                                        <p className="mt-2 border-l-2 border-gc-indigo/60 pl-3 text-white/70">
                                            {item.reply}
                                        </p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </SettingsCard>

                <SettingsCard
                    title={tr('Мої дані')}
                    description={tr(
                        'Повний архів ZIP: усі розділи окремими файлами плюс ваші фото, аватар і завантажені треки. Готується у фоні, посилання діє 7 днів.',
                    )}
                >
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            disabled={exports.some(
                                (e) => e.status === 'pending',
                            )}
                            onClick={() =>
                                router.post(
                                    '/settings/account/exports',
                                    {},
                                    options,
                                )
                            }
                            className="btn-glow inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50"
                        >
                            <Archive className="size-4" />
                            {tr('Підготувати архів')}
                        </button>
                        <a
                            href="/settings/account/export"
                            download
                            className="gc-solid-2 inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition hover:bg-white/[0.1]"
                        >
                            <Download className="size-4" />
                            {tr('Швидко: лише текст (JSON)')}
                        </a>
                    </div>
                    {exports.length > 0 && (
                        <ul className="mt-3 space-y-2">
                            {exports.map((e) => (
                                <li
                                    key={e.id}
                                    className="gc-solid-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm"
                                >
                                    <Archive className="size-4 shrink-0 text-white/50" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block font-medium text-white">
                                            {formatDate(e.created_at)}
                                        </span>
                                        <span className="block text-xs text-white/45">
                                            {e.status === 'pending'
                                                ? tr(
                                                      'Готуємо… повідомимо, коли буде готово',
                                                  )
                                                : e.status === 'failed'
                                                  ? tr(
                                                        'Не вдалося — спробуйте ще раз',
                                                    )
                                                  : e.status === 'expired'
                                                    ? tr('Посилання вже не діє')
                                                    : tr(
                                                          '{size} МБ · діє до {date}',
                                                          {
                                                              size: (
                                                                  e.size /
                                                                  1048576
                                                              ).toFixed(1),
                                                              date: formatDate(
                                                                  e.expires_at ??
                                                                      e.created_at,
                                                              ),
                                                          },
                                                      )}
                                        </span>
                                    </span>
                                    {e.url && (
                                        <a
                                            href={e.url}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-500 px-3 text-sm font-semibold text-white"
                                        >
                                            <Download className="size-4" />
                                            {tr('Завантажити')}
                                        </a>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </SettingsCard>

                <SettingsCard
                    title={tr('Заморозити акаунт')}
                    description={tr(
                        'Сторінку ніхто не бачить, усі сесії закриваються. Дані лишаються — щоб повернутися, просто увійдіть.',
                    )}
                >
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (
                                window.confirm(
                                    tr(
                                        'Заморозити акаунт? Ви вийдете на всіх пристроях.',
                                    ),
                                )
                            ) {
                                freeze.post('/settings/account/freeze');
                            }
                        }}
                        className="flex flex-col gap-3 sm:flex-row"
                    >
                        <input
                            type="password"
                            value={freeze.data.password}
                            onChange={(event) =>
                                freeze.setData('password', event.target.value)
                            }
                            autoComplete="current-password"
                            placeholder={tr('Пароль для підтвердження')}
                            className={cn(field, 'h-11 sm:flex-1')}
                        />
                        <button
                            type="submit"
                            disabled={
                                freeze.processing || freeze.data.password === ''
                            }
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white/[0.08] px-5 text-sm font-semibold text-white transition hover:bg-white/[0.12] disabled:opacity-40"
                        >
                            <Snowflake className="size-4" />
                            {tr('Заморозити')}
                        </button>
                    </form>
                    {freeze.errors.password && (
                        <p className="mt-1 text-xs text-red-400">
                            {freeze.errors.password}
                        </p>
                    )}
                </SettingsCard>
            </div>
        </>
    );
}
