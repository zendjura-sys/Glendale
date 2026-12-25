import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Cloud,
    Languages,
    Loader2,
    PencilLine,
    PlugZap,
    Plus,
    RefreshCw,
    Sparkles,
    Trash2,
} from 'lucide-react';
import { useEffect } from 'react';
import { PageHeader, StatCard } from '@/components/gc/admin';
import { formatDate } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Language = {
    code: string;
    native: string;
    name: string;
    enabled: boolean;
    deepl: boolean;
    stats: { translated: number; manual: number; total: number };
    progress: {
        done: number;
        total: number;
        running: boolean;
        error: string | null;
        finished_at: string | null;
    };
};

type Engine = 'deepl' | 'azure' | 'libretranslate';

type Props = {
    languages: Language[];
    default_locale: string;
    suggested: { code: string; native: string }[];
    active: Engine | null;
    enabled: Record<Engine, boolean>;
    deepl: {
        configured: boolean;
        usage: { used: number; limit: number } | null;
        exhausted: boolean;
        exhausted_at: string | null;
    };
    azure: {
        configured: boolean;
        region: string | null;
        exhausted: boolean;
        usage: { used: number; limit: number; resets_at: string };
    };
    libretranslate: {
        configured: boolean;
        url: string | null;
        up: boolean;
        languages: string[];
    };
    catalog: number;
    content_translation: boolean;
};

const pct = (a: number, b: number) =>
    b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0;

/** Адмінка → Мови: мови сайту й застосунку, автопереклад DeepL, ручні правки. */
export default function AdminLanguages({
    languages,
    default_locale,
    suggested,
    active,
    enabled,
    deepl,
    azure,
    libretranslate,
    catalog,
    content_translation,
}: Props) {
    const form = useForm({ code: '' });
    const running = languages.some((l) => l.progress.running);

    // Поки йде автопереклад — оновлюємо прогрес.
    useEffect(() => {
        if (!running) return;
        const timer = setInterval(
            () =>
                router.reload({
                    only: ['languages'],
                }),
            4000,
        );

        return () => clearInterval(timer);
    }, [running]);

    const add = (codes: string[]) =>
        router.post(
            '/admin/languages',
            { codes },
            {
                preserveScroll: true,
                onSuccess: () => form.reset(),
                onError: (e) => form.setError('code', e.codes ?? ''),
            },
        );

    return (
        <>
            <Head title={tr('Мови — адмінка')} />
            <PageHeader
                title={tr('Мови')}
                description={tr(
                    'Мова визначається автоматично за браузером чи телефоном; людина може вибрати іншу вручну. Нові рядки інтерфейсу перекладаються щоночі.',
                )}
            />

            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                    label={tr('Рядків інтерфейсу')}
                    value={catalog}
                    icon={Languages}
                />
                <StatCard
                    label={tr('Увімкнено мов')}
                    value={languages.filter((l) => l.enabled).length + 1}
                    icon={Sparkles}
                    delay={50}
                />
                <StatCard
                    label={tr('DeepL за місяць')}
                    value={
                        deepl.exhausted
                            ? tr('Вичерпано')
                            : deepl.usage
                              ? `${pct(deepl.usage.used, deepl.usage.limit)}%`
                              : '—'
                    }
                    hint={
                        deepl.usage
                            ? `${deepl.usage.used.toLocaleString(LOCALE)} / ${deepl.usage.limit.toLocaleString(LOCALE)}`
                            : deepl.configured
                              ? tr('немає даних')
                              : tr('ключ не додано')
                    }
                    icon={RefreshCw}
                    delay={100}
                />
                <StatCard
                    label={tr('Azure за місяць')}
                    value={
                        !azure.configured
                            ? '—'
                            : azure.exhausted
                              ? tr('Вичерпано')
                              : `${pct(azure.usage.used, azure.usage.limit)}%`
                    }
                    hint={
                        azure.configured
                            ? `${azure.usage.used.toLocaleString(LOCALE)} / ${azure.usage.limit.toLocaleString(LOCALE)}`
                            : tr('ключ не додано')
                    }
                    icon={Cloud}
                    delay={150}
                />
            </div>

            <EnginesCard
                active={active}
                enabled={enabled}
                deepl={deepl}
                azure={azure}
                libretranslate={libretranslate}
            />

            {!active && (
                <p className="mb-6 rounded-2xl bg-amber-500/10 p-4 text-sm text-amber-100">
                    {tr(
                        'Щоб перекладати автоматично, додайте ключ DeepL чи Azure або підключіть LibreTranslate в Інтеграціях і увімкніть їх тут. Без них переклади можна вписати вручну.',
                    )}{' '}
                    <Link
                        href="/admin/integrations"
                        className="font-semibold underline"
                    >
                        {tr('Інтеграції')}
                    </Link>
                </p>
            )}

            <section className="gc-solid mb-6 flex flex-wrap items-center gap-3 rounded-3xl p-4 sm:p-5">
                <div className="min-w-[min(100%,18rem)] flex-1">
                    <h2 className="font-display text-lg font-semibold text-white">
                        {tr('Кнопка «Перекласти»')}
                    </h2>
                    <p className="text-sm text-white/50">
                        {tr(
                            'Під записами, коментарями й повідомленнями: DeepL перекладає текст мовою інтерфейсу людини. Переклади зберігаються, тож символи витрачаються один раз.',
                        )}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() =>
                        router.put(
                            '/admin/languages/settings',
                            { content_translation: !content_translation },
                            { preserveScroll: true },
                        )
                    }
                    className={cn(
                        'h-9 rounded-xl px-3 text-sm font-semibold transition',
                        content_translation
                            ? 'bg-emerald-500/15 text-emerald-200'
                            : 'gc-solid-2 text-white/60 hover:text-white',
                    )}
                >
                    {content_translation ? tr('Увімкнено') : tr('Вимкнено')}
                </button>
            </section>

            <section className="gc-solid mb-6 rounded-3xl p-4 sm:p-5">
                <h2 className="mb-1 font-display text-lg font-semibold text-white">
                    {tr('Додати мову')}
                </h2>
                <p className="mb-3 text-sm text-white/50">
                    {tr(
                        'Код мови: en, de, pt-BR, zh-Hans, ko… Після додавання мова вимкнена — увімкніть її, коли переклад буде готовий.',
                    )}
                </p>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (form.data.code.trim()) add([form.data.code.trim()]);
                    }}
                    className="flex flex-wrap gap-2"
                >
                    <input
                        value={form.data.code}
                        onChange={(e) => form.setData('code', e.target.value)}
                        placeholder="pt-BR"
                        className="input-glass h-10 w-40 rounded-xl px-3 text-sm text-white"
                    />
                    <button
                        type="submit"
                        className="btn-glow inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold"
                    >
                        <Plus className="size-4" /> {tr('Додати')}
                    </button>
                    {suggested.length > 0 && (
                        <button
                            type="button"
                            onClick={() => add(suggested.map((s) => s.code))}
                            className="gc-solid-2 inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm text-white/80 hover:bg-white/10"
                        >
                            <Sparkles className="size-4" />{' '}
                            {tr('Додати рекомендовані: {list}', {
                                list: suggested.map((s) => s.native).join(', '),
                            })}
                        </button>
                    )}
                </form>
                {form.errors.code && (
                    <p className="mt-2 text-xs text-red-400">
                        {form.errors.code}
                    </p>
                )}
            </section>

            <section className="gc-solid mb-6 rounded-3xl p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                    <h2 className="flex-1 font-display text-lg font-semibold text-white">
                        {tr('Мови сайту й застосунку')}
                    </h2>
                    <label className="flex items-center gap-2 text-sm text-white/60">
                        {tr('Типова мова')}
                        <select
                            value={default_locale}
                            onChange={(e) =>
                                router.put(
                                    '/admin/languages/settings',
                                    { default_locale: e.target.value },
                                    { preserveScroll: true },
                                )
                            }
                            className="input-glass h-9 rounded-xl px-2 text-sm text-white"
                        >
                            <option value="uk">Українська</option>
                            {languages
                                .filter((l) => l.enabled)
                                .map((l) => (
                                    <option key={l.code} value={l.code}>
                                        {l.native}
                                    </option>
                                ))}
                        </select>
                    </label>
                </div>
                <div className="divide-y divide-white/[0.05]">
                    <div className="flex items-center gap-3 py-3">
                        <span className="w-14 font-mono text-sm text-white/50">
                            uk
                        </span>
                        <span className="flex-1 text-sm font-semibold text-white">
                            Українська{' '}
                            <span className="font-normal text-white/40">
                                · {tr('основна мова')}
                            </span>
                        </span>
                    </div>
                    {languages.map((l) => {
                        const ready = pct(l.stats.translated, l.stats.total);

                        return (
                            <div
                                key={l.code}
                                className="flex flex-wrap items-center gap-3 py-3"
                            >
                                <span className="w-14 font-mono text-sm text-white/50">
                                    {l.code}
                                </span>
                                <div className="min-w-[12rem] flex-1">
                                    <p className="text-sm font-semibold text-white">
                                        {l.native}{' '}
                                        <span className="font-normal text-white/40">
                                            · {l.name}
                                        </span>
                                    </p>
                                    <div className="gc-solid-2 mt-1.5 h-1.5 overflow-hidden rounded-full">
                                        <div
                                            className="h-full rounded-full bg-[#6d7dff] transition-all"
                                            style={{
                                                width: `${l.progress.running ? pct(l.progress.done, l.progress.total) : ready}%`,
                                            }}
                                        />
                                    </div>
                                    <p className="mt-1 text-xs text-white/45">
                                        {l.progress.running ? (
                                            <span className="inline-flex items-center gap-1">
                                                <Loader2 className="size-3 animate-spin" />
                                                {tr(
                                                    'Перекладаємо: {done} з {total}',
                                                    {
                                                        done: l.progress.done,
                                                        total: l.progress.total,
                                                    },
                                                )}
                                            </span>
                                        ) : (
                                            tr(
                                                'Перекладено {ready}% · вручну {manual}',
                                                {
                                                    ready,
                                                    manual: l.stats.manual,
                                                },
                                            )
                                        )}
                                        {!l.deepl &&
                                            ` · ${tr('Перекладач не знає цієї мови — лише вручну')}`}
                                        {l.progress.error &&
                                            !l.progress.running &&
                                            ` · ${l.progress.error}`}
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            router.patch(
                                                `/admin/languages/${l.code}`,
                                                { enabled: !l.enabled },
                                                { preserveScroll: true },
                                            )
                                        }
                                        className={cn(
                                            'h-9 rounded-xl px-3 text-sm font-semibold transition',
                                            l.enabled
                                                ? 'bg-emerald-500/15 text-emerald-200'
                                                : 'gc-solid-2 text-white/60 hover:text-white',
                                        )}
                                    >
                                        {l.enabled
                                            ? tr('Увімкнено')
                                            : tr('Вимкнено')}
                                    </button>
                                    {l.deepl && (
                                        <button
                                            type="button"
                                            disabled={
                                                l.progress.running || !active
                                            }
                                            onClick={() =>
                                                router.post(
                                                    `/admin/languages/${l.code}/translate`,
                                                    {},
                                                    { preserveScroll: true },
                                                )
                                            }
                                            className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/75 hover:bg-white/10 disabled:opacity-40"
                                            title={tr('Перекласти нові рядки')}
                                        >
                                            <RefreshCw className="size-4" />{' '}
                                            {tr('Докласти')}
                                        </button>
                                    )}
                                    <Link
                                        href={`/admin/languages/${l.code}/strings`}
                                        className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/75 hover:bg-white/10"
                                    >
                                        <PencilLine className="size-4" />{' '}
                                        {tr('Редагувати')}
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            confirm(
                                                tr(
                                                    'Видалити мову разом з перекладами?',
                                                ),
                                            ) &&
                                            router.delete(
                                                `/admin/languages/${l.code}`,
                                                { preserveScroll: true },
                                            )
                                        }
                                        className="rounded-lg p-2 text-white/35 hover:text-red-400"
                                        aria-label={tr('Видалити')}
                                    >
                                        <Trash2 className="size-4" />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>
        </>
    );
}

/**
 * Перекладачі по черзі: DeepL (лічильник символів за місяць — рахуються й пробіли та розділові знаки;
 * Free — 500 000), Azure Translator (F0 — 2 млн) і останнім — LibreTranslate на сервері.
 */
function EnginesCard({
    active,
    enabled,
    deepl,
    azure,
    libretranslate,
}: Pick<Props, 'active' | 'enabled' | 'deepl' | 'azure' | 'libretranslate'>) {
    const azureUsed = azure.exhausted
        ? 100
        : pct(azure.usage.used, azure.usage.limit);
    const used = deepl.usage
        ? pct(deepl.usage.used, deepl.usage.limit)
        : deepl.exhausted
          ? 100
          : 0;

    return (
        <section className="gc-solid mb-6 grid gap-4 rounded-3xl p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
            <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-semibold text-white">
                        DeepL
                    </h2>
                    <EngineSwitch engine="deepl" on={enabled.deepl} />
                    {active === 'deepl' && (
                        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-200">
                            {tr('Перекладає зараз')}
                        </span>
                    )}
                    {deepl.configured && (
                        <button
                            type="button"
                            onClick={() =>
                                router.post(
                                    '/admin/languages/deepl/refresh',
                                    {},
                                    { preserveScroll: true },
                                )
                            }
                            className="ml-auto rounded-lg p-2.5 text-white/40 transition hover:bg-white/10 hover:text-white"
                            title={tr('Оновити лічильник')}
                            aria-label={tr('Оновити лічильник')}
                        >
                            <RefreshCw className="size-3.5" />
                        </button>
                    )}
                </div>
                <div className="gc-solid-2 mt-2 h-1.5 overflow-hidden rounded-full">
                    <div
                        className={cn(
                            'h-full rounded-full transition-all',
                            deepl.exhausted || used >= 90
                                ? 'bg-amber-400'
                                : 'bg-gc-blue',
                        )}
                        style={{ width: `${used}%` }}
                    />
                </div>
                <p className="mt-1.5 text-xs text-white/50">
                    {!deepl.configured
                        ? tr('Ключ не додано')
                        : deepl.exhausted
                          ? enabled.azure &&
                            azure.configured &&
                            !azure.exhausted
                              ? tr('Вичерпано — працює Azure Translator')
                              : enabled.libretranslate && libretranslate.up
                                ? tr('Вичерпано — працює LibreTranslate')
                                : tr(
                                      'Вичерпано до нового місяця, LibreTranslate недоступний',
                                  )
                          : deepl.usage
                            ? tr('{used} з {limit} символів цього місяця', {
                                  used: deepl.usage.used.toLocaleString(LOCALE),
                                  limit: deepl.usage.limit.toLocaleString(
                                      LOCALE,
                                  ),
                              })
                            : tr('немає даних')}
                </p>
            </div>
            <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-semibold text-white">
                        Azure Translator
                    </h2>
                    <EngineSwitch engine="azure" on={enabled.azure} />
                    {active === 'azure' && (
                        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-200">
                            {tr('Перекладає зараз')}
                        </span>
                    )}
                </div>
                {azure.configured && (
                    <div className="gc-solid-2 mt-2 h-1.5 overflow-hidden rounded-full">
                        <div
                            className={cn(
                                'h-full rounded-full transition-all',
                                azure.exhausted || azureUsed >= 90
                                    ? 'bg-amber-400'
                                    : 'bg-gc-blue',
                            )}
                            style={{ width: `${azureUsed}%` }}
                        />
                    </div>
                )}
                <p className="mt-2 flex items-center gap-1.5 text-xs text-white/50">
                    <span
                        className={cn(
                            'size-2 rounded-full',
                            !azure.configured
                                ? 'bg-white/25'
                                : azure.exhausted
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400',
                        )}
                    />
                    {!azure.configured
                        ? tr('Ключ не додано — Адмінка → Інтеграції')
                        : azure.exhausted
                          ? tr('Ліміт цього місяця вичерпано')
                          : tr('Готовий · регіон {region}', {
                                region: azure.region ?? 'global',
                            })}
                </p>
                {azure.configured && (
                    <p className="mt-1 text-xs text-white/50">
                        {tr('{used} з {limit} символів цього місяця', {
                            used: azure.usage.used.toLocaleString(LOCALE),
                            limit: azure.usage.limit.toLocaleString(LOCALE),
                        })}
                        {' · '}
                        {tr('обнулиться {date}', {
                            date: formatDate(azure.usage.resets_at, false),
                        })}
                    </p>
                )}
                <p className="mt-1 text-xs text-white/35">
                    {tr(
                        'Хмара Microsoft, сервер не навантажує. Безкоштовно до 2 млн символів на місяць. Витрату рахує сайт — Azure її за ключем не показує.',
                    )}
                </p>
            </div>
            <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-semibold text-white">
                        LibreTranslate
                    </h2>
                    <EngineSwitch
                        engine="libretranslate"
                        on={enabled.libretranslate}
                    />
                    {active === 'libretranslate' && (
                        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-200">
                            {tr('Перекладає зараз')}
                        </span>
                    )}
                    <button
                        type="button"
                        onClick={() =>
                            router.post(
                                '/admin/languages/libretranslate/test',
                                {},
                                { preserveScroll: true },
                            )
                        }
                        disabled={!libretranslate.configured}
                        className="gc-solid-2 ml-auto inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs text-white/75 transition hover:bg-white/10 disabled:opacity-40"
                    >
                        <PlugZap className="size-3.5" /> {tr('Перевірити')}
                    </button>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-white/50">
                    <span
                        className={cn(
                            'size-2 rounded-full',
                            libretranslate.up
                                ? 'bg-emerald-400'
                                : 'bg-white/25',
                        )}
                    />
                    {!libretranslate.configured
                        ? tr('Вимкнено — адресу не вказано')
                        : libretranslate.up
                          ? tr('Працює · мови: {list}', {
                                list: libretranslate.languages.join(', '),
                            })
                          : tr('Не відповідає ({url})', {
                                url: libretranslate.url ?? '',
                            })}
                </p>
                <p className="mt-1 text-xs text-white/35">
                    {tr(
                        'Безкоштовно й без ліміту, на вашому сервері. Вмикається сам, коли вичерпано ліміти DeepL і Azure.',
                    )}
                </p>
            </div>
        </section>
    );
}

const SWITCH_SETTING: Record<Engine, string> = {
    deepl: 'translate_deepl',
    azure: 'translate_azure',
    libretranslate: 'translate_libre',
};

/** Ручний вимикач перекладача. Вичерпаний ліміт і так вимикає перекладач сам — до нового місяця. */
function EngineSwitch({ engine, on }: { engine: Engine; on: boolean }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={
                on ? tr('Вимкнути перекладач') : tr('Увімкнути перекладач')
            }
            title={on ? tr('Вимкнути перекладач') : tr('Увімкнути перекладач')}
            onClick={() =>
                router.put(
                    '/admin/languages/settings',
                    { [SWITCH_SETTING[engine]]: !on },
                    { preserveScroll: true },
                )
            }
            className={cn(
                'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors after:absolute after:-inset-2.5',
                on ? 'bg-primary' : 'bg-white/15',
            )}
        >
            <span
                className={cn(
                    'inline-block size-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none',
                    on ? 'translate-x-[18px]' : 'translate-x-0.5',
                )}
            />
        </button>
    );
}
