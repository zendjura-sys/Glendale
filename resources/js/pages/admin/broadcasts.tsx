import { formatText } from '@/components/gc/inline-format';
import { Head, useForm } from '@inertiajs/react';
import {
    Bell,
    Filter,
    Send,
    Users,
    Mail,
    RotateCcw,
    History,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { PageHeader } from '@/components/gc/admin';
import InputError from '@/components/input-error';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Audience = 'all' | 'plus' | 'app' | 'staff';

type Broadcast = {
    id: number;
    title: string;
    body: string;
    url: string | null;
    audience: Audience;
    filters: Partial<Segment> | null;
    sent_count: number;
    email?: boolean;
    emailed_count?: number;
    finished: boolean;
    by: string | null;
    created_at: string;
};

type Segment = {
    country: string;
    locale: string;
    joined: '' | 'week' | 'month' | 'old';
    activity: '' | 'active' | 'dormant';
    game_id: string;
    community_id: string;
};

type Props = {
    broadcasts: Broadcast[];
    audiences: Record<Audience, number>;
    segments: {
        countries: Record<string, number>;
        locales: Record<string, number>;
        games: { id: number; name: string }[];
        communities: { id: number; name: string }[];
    };
};

const EMPTY: Segment = {
    country: '',
    locale: '',
    joined: '',
    activity: '',
    game_id: '',
    community_id: '',
};

/** Короткий опис сегмента для історії розсилок. */
function segmentLabel(
    f: Partial<Segment> | null,
    segments: Props['segments'],
): string {
    if (!f) return '';
    const parts: string[] = [];
    if (f.country) parts.push(f.country);
    if (f.locale) parts.push(f.locale);
    if (f.joined)
        parts.push(
            {
                week: tr('нові за тиждень'),
                month: tr('нові за місяць'),
                old: tr('з нами 3+ міс.'),
            }[f.joined] ?? '',
        );
    if (f.activity)
        parts.push(
            f.activity === 'active' ? tr('активні') : tr('давно не заходили'),
        );
    if (f.game_id)
        parts.push(
            segments.games.find((g) => String(g.id) === String(f.game_id))
                ?.name ?? tr('гра'),
        );
    if (f.community_id)
        parts.push(
            segments.communities.find(
                (c) => String(c.id) === String(f.community_id),
            )?.name ?? tr('спільнота'),
        );

    return parts.filter(Boolean).join(' · ');
}

function Select({
    value,
    onChange,
    label,
    children,
}: {
    value: string;
    onChange: (v: string) => void;
    label: string;
    children: React.ReactNode;
}) {
    return (
        <label className="flex min-w-0 flex-col gap-1 text-sm text-(--gc-text-2)">
            {label}
            <select
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="gc-solid-2 h-11 w-full min-w-0 rounded-xl px-3 text-base text-(--gc-text) focus-visible:outline-primary sm:text-sm"
            >
                {children}
            </select>
        </label>
    );
}

function audienceLabel(a: Audience): string {
    return {
        all: tr('Усім'),
        plus: tr('Власникам GameCon+'),
        app: tr('Користувачам застосунку'),
        staff: tr('Команді'),
    }[a];
}

/** Розсилки від команди: сповіщення в дзвіночок і push обраній аудиторії й сегменту. */
export default function AdminBroadcasts({
    broadcasts,
    audiences,
    segments,
}: Props) {
    const form = useForm<
        {
            title: string;
            body: string;
            url: string;
            audience: Audience;
            email: boolean;
        } & Segment
    >({
        title: '',
        body: '',
        url: '',
        audience: 'all',
        email: false,
        ...EMPTY,
    });
    const {
        audience,
        country,
        locale,
        joined,
        activity,
        game_id,
        community_id,
    } = form.data;
    const filters = {
        country,
        locale,
        joined,
        activity,
        game_id,
        community_id,
    };
    const segment = segmentLabel(filters, segments);
    const query = new URLSearchParams(
        Object.entries({ audience, ...filters }).filter(([, v]) => v !== ''),
    ).toString();
    const [attempt, setAttempt] = useState(0);
    type Totals = { count: number; readers: number };
    const [result, setResult] = useState<{
        query: string;
        attempt: number;
        totals: Totals | null;
    }>();
    const totals =
        result?.query === query && result.attempt === attempt
            ? result.totals
            : undefined;
    // Як і Laravel min:3, рахуємо кодові точки Unicode після trim.
    const ready =
        !!totals &&
        totals.count > 0 &&
        !form.processing &&
        /^.{3}/su.test(form.data.title.trim()) &&
        /^.{3}/su.test(form.data.body.trim());

    useEffect(() => {
        let current = true;
        const timer = window.setTimeout(() => {
            api<Totals>('GET', `/admin/broadcasts/count?${query}`)
                .then((totals) => {
                    if (current) setResult({ query, attempt, totals });
                })
                .catch(() => {
                    if (current) setResult({ query, attempt, totals: null });
                });
        }, 250);
        return () => {
            current = false;
            window.clearTimeout(timer);
        };
    }, [query, attempt]);

    const changeFilters = (
        patch: Partial<Segment> & { audience?: Audience },
    ) => {
        setAttempt((n) => n + 1);
        form.clearErrors(
            'audience',
            ...(Object.keys(EMPTY) as (keyof Segment)[]),
        );
        form.setData({ ...form.data, ...patch });
    };

    const send = (e: FormEvent) => {
        e.preventDefault();

        if (!ready || !totals) return;
        const summary = [
            form.data.title.trim(),
            [audienceLabel(audience), segment].filter(Boolean).join(' · '),
            tr('Отримувачі сповіщення — {n}', { n: totals.count }),
            form.data.email &&
                tr('Додатково електронною поштою — {n}', { n: totals.readers }),
            tr('Надіслати розсилку?'),
        ]
            .filter(Boolean)
            .join('\n');
        if (!confirm(summary)) return;

        form.post('/admin/broadcasts', {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                setAttempt((n) => n + 1);
            },
            onError: () => setAttempt((n) => n + 1),
        });
    };

    return (
        <>
            <Head title={tr('Розсилки — Адмін-панель')} />
            <PageHeader
                title={tr('Розсилки')}
                description={tr(
                    'Сповіщення від команди GameCon у дзвіночок і push. Люди з вимкненими новинами сайту його не отримають.',
                )}
            />

            <form
                onSubmit={send}
                className="mb-7 grid min-w-0 items-start gap-4 text-(--gc-text) xl:grid-cols-[minmax(0,1fr)_20rem]"
            >
                <fieldset
                    disabled={form.processing}
                    className="grid min-w-0 gap-4"
                >
                    <section className="gc-solid min-w-0 space-y-4 rounded-2xl p-4 sm:p-5">
                        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                            <Users className="size-5" />
                            {tr('Аудиторія')}
                        </h2>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {(Object.keys(audiences) as Audience[]).map((a) => (
                                <button
                                    key={a}
                                    type="button"
                                    aria-pressed={audience === a}
                                    onClick={() =>
                                        changeFilters({ audience: a })
                                    }
                                    className={cn(
                                        'flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium',
                                        form.data.audience === a
                                            ? 'bg-primary text-primary-foreground'
                                            : 'gc-solid-2 text-(--gc-text-2) hover:text-(--gc-text)',
                                    )}
                                >
                                    {audienceLabel(a)}{' '}
                                    <span className="font-bold tabular-nums">
                                        {audiences[a]}
                                    </span>
                                </button>
                            ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="flex items-center gap-2 text-sm font-semibold">
                                <Filter className="size-4" />
                                {tr('Фільтри')}
                            </h3>
                            <button
                                type="button"
                                disabled={!segment}
                                onClick={() => changeFilters(EMPTY)}
                                className="inline-flex min-h-10 items-center gap-1.5 text-sm disabled:opacity-45"
                            >
                                <RotateCcw className="size-4" />
                                {tr('Скинути фільтри')}
                            </button>
                        </div>
                        <div className="grid min-w-0 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                            <Select
                                label={tr('Країна')}
                                value={form.data.country}
                                onChange={(v) => changeFilters({ country: v })}
                            >
                                <option value="">{tr('Будь-яка')}</option>
                                {Object.entries(segments.countries).map(
                                    ([c, n]) => (
                                        <option key={c} value={c}>
                                            {c} · {n}
                                        </option>
                                    ),
                                )}
                            </Select>
                            <Select
                                label={tr('Мова інтерфейсу')}
                                value={form.data.locale}
                                onChange={(v) => changeFilters({ locale: v })}
                            >
                                <option value="">{tr('Будь-яка')}</option>
                                {Object.entries(segments.locales).map(
                                    ([l, n]) => (
                                        <option key={l} value={l}>
                                            {l} · {n}
                                        </option>
                                    ),
                                )}
                            </Select>
                            <Select
                                label={tr('Реєстрація')}
                                value={form.data.joined}
                                onChange={(v) => {
                                    if (
                                        v === '' ||
                                        v === 'week' ||
                                        v === 'month' ||
                                        v === 'old'
                                    )
                                        changeFilters({ joined: v });
                                }}
                            >
                                <option value="">{tr('Будь-коли')}</option>
                                <option value="week">
                                    {tr('Нові за тиждень')}
                                </option>
                                <option value="month">
                                    {tr('Нові за місяць')}
                                </option>
                                <option value="old">
                                    {tr('З нами понад 3 місяці')}
                                </option>
                            </Select>
                            <Select
                                label={tr('Активність')}
                                value={form.data.activity}
                                onChange={(v) => {
                                    if (
                                        v === '' ||
                                        v === 'active' ||
                                        v === 'dormant'
                                    )
                                        changeFilters({ activity: v });
                                }}
                            >
                                <option value="">{tr('Будь-яка')}</option>
                                <option value="active">
                                    {tr('Заходили за тиждень')}
                                </option>
                                <option value="dormant">
                                    {tr('Не заходили понад місяць')}
                                </option>
                            </Select>
                            <Select
                                label={tr('Грає в')}
                                value={form.data.game_id}
                                onChange={(v) => changeFilters({ game_id: v })}
                            >
                                <option value="">{tr('Будь-яку гру')}</option>
                                {segments.games.map((g) => (
                                    <option key={g.id} value={g.id}>
                                        {g.name}
                                    </option>
                                ))}
                            </Select>
                            <Select
                                label={tr('Учасники спільноти')}
                                value={form.data.community_id}
                                onChange={(v) =>
                                    changeFilters({ community_id: v })
                                }
                            >
                                <option value="">{tr('Будь-якої')}</option>
                                {segments.communities.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <p className="text-xs text-(--gc-text-2)">
                            {tr('Усі вибрані умови діють одночасно.')}
                        </p>
                        {Object.entries(form.errors).map(
                            ([key, message]) =>
                                !['title', 'body', 'url'].includes(key) && (
                                    <InputError
                                        key={key}
                                        message={message}
                                        role="alert"
                                    />
                                ),
                        )}
                    </section>
                    <section className="gc-solid min-w-0 space-y-4 rounded-2xl p-4 sm:p-5">
                        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                            <Bell className="size-5" />
                            {tr('Сповіщення')}
                        </h2>
                        {(['title', 'body', 'url'] as const).map((key) => {
                            const limit = { title: 80, body: 500, url: 300 }[
                                key
                            ];
                            const props = {
                                id: 'broadcast-' + key,
                                value: form.data[key],
                                maxLength: limit,
                                required: key !== 'url',
                                minLength: key === 'url' ? undefined : 3,
                                'aria-invalid': !!form.errors[key],
                                'aria-describedby': form.errors[key]
                                    ? 'error-' + key
                                    : undefined,
                                onChange: (
                                    e: React.ChangeEvent<
                                        HTMLInputElement | HTMLTextAreaElement
                                    >,
                                ) => form.setData(key, e.target.value),
                                className:
                                    'gc-solid-2 w-full rounded-xl px-3 text-base text-(--gc-text) placeholder:text-(--gc-text-2) focus-visible:ring-2 focus-visible:ring-primary sm:text-sm',
                            };
                            return (
                                <div key={key} className="grid min-w-0 gap-2">
                                    <div className="flex items-center justify-between gap-2 text-sm">
                                        <label htmlFor={props.id}>
                                            {key === 'title'
                                                ? tr('Заголовок')
                                                : key === 'body'
                                                  ? tr('Текст сповіщення')
                                                  : tr(
                                                        'Посилання (необов’язково)',
                                                    )}
                                        </label>
                                        <span className="text-xs text-(--gc-text-2) tabular-nums">
                                            {form.data[key].length} / {limit}
                                        </span>
                                    </div>
                                    {key === 'body' ? (
                                        <textarea
                                            {...props}
                                            rows={5}
                                            className={cn(
                                                props.className,
                                                'resize-y py-3',
                                            )}
                                        />
                                    ) : (
                                        <Input
                                            {...props}
                                            placeholder={
                                                key === 'url'
                                                    ? '/games · https://…'
                                                    : undefined
                                            }
                                        />
                                    )}
                                    <InputError
                                        id={'error-' + key}
                                        message={form.errors[key]}
                                    />
                                </div>
                            );
                        })}
                    </section>
                </fieldset>
                <aside className="gc-solid min-w-0 space-y-4 rounded-2xl p-4 sm:p-5 xl:sticky xl:top-5">
                    <h2 className="font-display text-lg font-bold">
                        {tr('Попередній перегляд')}
                    </h2>
                    <div className="gc-solid-2 space-y-2 rounded-xl p-4 text-sm wrap-anywhere">
                        <div className="flex items-center gap-2 text-xs text-(--gc-text-2)">
                            <Bell className="size-4" />
                            GameCon
                        </div>
                        <h3 className="font-bold">
                            {form.data.title.trim() || tr('Заголовок')}
                        </h3>
                        <div className="whitespace-pre-wrap text-(--gc-text-2)">
                            {formatText(form.data.body.trim()) ||
                                tr('Текст сповіщення')}
                        </div>
                        {form.data.url.trim() && (
                            <p className="text-xs text-(--gc-text-2)">
                                {form.data.url.trim()}
                            </p>
                        )}
                    </div>
                    <div role="status" className="text-sm">
                        <p className="wrap-anywhere text-(--gc-text-2)">
                            {[audienceLabel(audience), segment]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                        {totals === undefined ? (
                            <p>{tr('Рахуємо отримувачів…')}</p>
                        ) : totals === null ? (
                            <>
                                <p>
                                    {tr('Не вдалося підрахувати отримувачів.')}
                                </p>
                                <button
                                    type="button"
                                    className="min-h-11 font-semibold underline"
                                    onClick={() => setAttempt((n) => n + 1)}
                                >
                                    {tr('Повторити')}
                                </button>
                            </>
                        ) : (
                            <p className="mt-1 font-bold tabular-nums">
                                {totals.count === 0
                                    ? tr('У сегменті нікого немає.')
                                    : tr('Отримувачі сповіщення — {n}', {
                                          n: totals.count,
                                      })}
                            </p>
                        )}
                    </div>
                    <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                        <input
                            type="checkbox"
                            disabled={form.processing}
                            checked={form.data.email}
                            onChange={(e) =>
                                form.setData('email', e.target.checked)
                            }
                            className="mt-0.5 size-4 shrink-0 accent-primary"
                        />
                        <span>
                            {tr('Також листом на пошту')}
                            <span className="mt-1 block text-xs text-(--gc-text-2)">
                                {tr(
                                    'Лише тим, хто погодився на новини й підтвердив пошту.',
                                )}
                            </span>
                            {totals && (
                                <span className="mt-1 flex items-center gap-1.5 font-medium">
                                    <Mail className="size-4" />
                                    {tr('Погодилися на листи — {n}', {
                                        n: totals.readers,
                                    })}
                                </span>
                            )}
                        </span>
                    </label>
                    <button
                        type="submit"
                        disabled={!ready}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                    >
                        <Send className="size-4" />
                        {tr('Надіслати')}
                    </button>
                </aside>
            </form>
            <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold text-(--gc-text)">
                <History className="size-5" />
                {tr('Історія розсилок')}
            </h2>
            <div className="space-y-3">
                {broadcasts.map((b) => (
                    <article
                        key={b.id}
                        className="gc-solid rounded-2xl p-4 wrap-anywhere"
                    >
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <h3 className="min-w-0 grow font-semibold text-(--gc-text)">
                                {b.title}
                            </h3>
                            <span className="text-xs text-(--gc-text-2)">
                                {audienceLabel(b.audience)}
                                {b.filters &&
                                    ` · ${segmentLabel(b.filters, segments)}`}{' '}
                                ·{' '}
                                {b.finished
                                    ? tr('отримали {count}', {
                                          count: b.sent_count,
                                      })
                                    : tr('надсилається…')}
                                {b.email &&
                                    b.finished &&
                                    ` · ${tr('листів: {n}', { n: b.emailed_count ?? 0 })}`}
                            </span>
                        </div>
                        <p className="mt-1 text-sm whitespace-pre-line text-(--gc-text)">
                            {formatText(b.body)}
                        </p>
                        <p className="mt-2 text-xs text-(--gc-text-2)">
                            {formatDate(b.created_at)}
                            {b.by ? ` · ${b.by}` : ''}
                            {b.url ? ` · ${b.url}` : ''}
                        </p>
                    </article>
                ))}
                {broadcasts.length === 0 && (
                    <p className="gc-solid rounded-2xl px-6 py-10 text-center text-sm text-(--gc-text-2)">
                        {tr('Розсилок ще не було.')}
                    </p>
                )}
            </div>
        </>
    );
}
