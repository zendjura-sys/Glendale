import { Head, useForm } from '@inertiajs/react';
import { ArrowDown, ArrowUp, Plus, Search, X } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { IntegrationCard } from '@/components/cinema/integration-card';
import type { CinemaIntegration } from '@/components/cinema/integration-card';
import { PageHeader } from '@/components/gc/admin';
import { tr } from '@/lib/i18n';
import { AppLinksCard } from './design';

type Stores = ComponentProps<typeof AppLinksCard>;
export default function Android({
    cards,
    carousel,
    icon,
    icons,
    providers,
    appLinks,
    appFiles,
    appFileTypes,
}: {
    cards: Record<string, string>;
    carousel: string[];
    icon: string;
    icons: Record<string, string>;
    providers: CinemaIntegration[];
    appLinks: Stores['links'];
    appFiles: Stores['files'];
    appFileTypes: Stores['types'];
}) {
    return (
        <>
            <Head title={tr('Android — Адмін-панель')} />
            <PageHeader
                title="Android"
                description={tr(
                    'Налаштуйте головну сторінку застосунку, завантаження, сповіщення й оплату. Зміни каруселі з’являться після оновлення даних акаунта.',
                )}
            />
            <AndroidIcon icons={icons} selected={icon} />
            <AndroidCarousel choices={cards} selected={carousel} />
            <AppLinksCard
                android
                links={appLinks}
                files={appFiles}
                types={appFileTypes}
            />
            {providers.map((provider) => (
                <section key={provider.key} className="mt-5">
                    <IntegrationCard integration={provider} heading="h2" />
                    {provider.key === 'google_play' && (
                        <a
                            href="/admin/billing"
                            className="gc-solid-2 mt-3 inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold hover:underline"
                        >
                            {tr('Товари та платежі')} →
                        </a>
                    )}
                </section>
            ))}
        </>
    );
}

function AndroidIcon({
    icons,
    selected,
}: {
    icons: Record<string, string>;
    selected: string;
}) {
    const form = useForm({ icon: selected });

    return (
        <form
            id="android-icon"
            className="gc-solid my-5 scroll-mt-24 space-y-4 rounded-2xl p-4 text-(--gc-text) sm:p-5"
            onSubmit={(event) => {
                event.preventDefault();
                form.put('/admin/android/icon', {
                    preserveScroll: true,
                    onSuccess: () => form.setDefaults({ icon: form.data.icon }),
                });
            }}
        >
            <h2 className="font-display text-lg font-bold">
                {tr('Значок застосунку')}
            </h2>
            <p className="text-sm text-(--gc-text-2)">
                {tr(
                    'Один для всіх. На телефоні значок зміниться, коли людина згорне GameCon. Ярлик на головному екрані може переміститися.',
                )}
            </p>
            <fieldset
                disabled={form.processing}
                className="grid grid-cols-3 gap-2 sm:grid-cols-6"
            >
                <legend className="sr-only">{tr('Значок застосунку')}</legend>
                {Object.entries(icons).map(([key, name]) => (
                    <label
                        key={key}
                        className="flex cursor-pointer flex-col items-center gap-2 rounded-xl p-3 text-center text-sm hover:bg-(--gc-surface-card) has-checked:bg-(--gc-surface-card) has-checked:font-semibold has-checked:ring-2 has-checked:ring-primary has-focus-visible:ring-2"
                    >
                        <input
                            type="radio"
                            name="icon"
                            value={key}
                            className="sr-only"
                            checked={form.data.icon === key}
                            onChange={() => form.setData('icon', key)}
                        />
                        <img
                            src={`/images/app-icons/${key}.webp`}
                            alt=""
                            width={64}
                            height={64}
                        />
                        {tr(name)}
                    </label>
                ))}
            </fieldset>
            {form.errors.icon && <p role="alert">{form.errors.icon}</p>}
            <button
                type="submit"
                className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                disabled={!form.isDirty || form.processing}
            >
                {tr('Зберегти значок')}
            </button>
        </form>
    );
}

function AndroidCarousel({
    choices,
    selected,
}: {
    choices: Record<string, string>;
    selected: string[];
}) {
    const form = useForm({ cards: selected });
    const cards = form.data.cards;
    const [query, setQuery] = useState('');
    const normalize = (text: string) =>
        text.toLocaleLowerCase().replace(/[’'ʼ]/g, '').trim();
    const term = normalize(query);
    const available = Object.keys(choices).filter(
        (key) => !cards.includes(key),
    );
    const filtered = available.filter((key) =>
        normalize(tr(choices[key])).includes(term),
    );

    function move(index: number, offset: number) {
        const next = [...cards];
        const [card] = next.splice(index, 1);
        next.splice(index + offset, 0, card);
        form.setData('cards', next);
    }
    return (
        <form
            id="android-carousel"
            className="gc-solid my-5 scroll-mt-24 space-y-4 rounded-2xl p-4 text-(--gc-text) sm:p-5"
            onSubmit={(event) => {
                event.preventDefault();
                form.put('/admin/android/carousel', {
                    preserveScroll: true,
                    onSuccess: () => form.setDefaults({ cards }),
                });
            }}
        >
            <h2 className="font-display text-lg font-bold">
                {tr('Карусель головної сторінки Android')}
            </h2>
            <p className="text-sm text-(--gc-text-2)">
                {tr(
                    'Додавайте розділи з каталогу й змінюйте порядок стрілками. Користувачі побачать лише доступні їм картки.',
                )}
            </p>
            <fieldset
                disabled={form.processing}
                className="grid min-w-0 gap-5 lg:grid-cols-2"
            >
                <section className="min-w-0">
                    <h3 className="mb-3 font-semibold" aria-live="polite">
                        {tr('У каруселі')} · {cards.length}
                    </h3>
                    {!cards.length && (
                        <p className="gc-solid-2 rounded-xl p-4 text-sm">
                            {tr(
                                'Після збереження порожньої добірки карусель буде приховано.',
                            )}
                        </p>
                    )}
                    <ol className="max-h-96 space-y-1 overflow-y-auto">
                        {cards.map((key, index) => (
                            <li
                                key={key}
                                className="gc-solid-2 flex items-center rounded-xl px-1 text-sm"
                            >
                                <span className="w-8 shrink-0 text-center text-(--gc-text-2) tabular-nums">
                                    {index + 1}
                                </span>
                                <span className="min-w-0 flex-1 py-2 font-medium wrap-anywhere">
                                    {tr(choices[key])}
                                </span>
                                {([-1, 1] as const).map((delta) => (
                                    <button
                                        key={delta}
                                        type="button"
                                        className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-(--gc-surface-card) disabled:opacity-30"
                                        aria-label={
                                            tr(choices[key]) +
                                            ' ' +
                                            (delta === -1
                                                ? tr('Вище')
                                                : tr('Нижче'))
                                        }
                                        disabled={
                                            index + delta < 0 ||
                                            index + delta >= cards.length
                                        }
                                        onClick={() => move(index, delta)}
                                    >
                                        {delta === -1 ? (
                                            <ArrowUp size={18} />
                                        ) : (
                                            <ArrowDown size={18} />
                                        )}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-(--gc-surface-card)"
                                    aria-label={
                                        tr('Прибрати з каруселі') +
                                        ' ' +
                                        tr(choices[key])
                                    }
                                    onClick={() =>
                                        form.setData(
                                            'cards',
                                            cards.filter((v) => v !== key),
                                        )
                                    }
                                >
                                    <X size={18} />
                                </button>
                            </li>
                        ))}
                    </ol>
                </section>
                <section className="min-w-0">
                    <h3 className="mb-3 font-semibold">
                        {tr('Доступні розділи')} · {available.length}
                    </h3>
                    <label className="gc-solid-2 flex items-center gap-2 rounded-xl px-3 focus-within:ring-2">
                        <Search className="size-4 shrink-0" />
                        <input
                            type="search"
                            aria-label={tr('Пошук розділу')}
                            placeholder={tr('Пошук розділу')}
                            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter')
                                    event.preventDefault();
                            }}
                        />
                    </label>
                    <div className="mt-2 grid max-h-80 gap-1 overflow-y-auto sm:grid-cols-2">
                        {filtered.map((key) => (
                            <button
                                key={key}
                                type="button"
                                className="gc-solid-2 flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm wrap-anywhere hover:underline"
                                aria-label={
                                    tr('Додати до каруселі') +
                                    ' ' +
                                    tr(choices[key])
                                }
                                onClick={() =>
                                    form.setData('cards', [...cards, key])
                                }
                            >
                                <Plus size={17} className="shrink-0" />
                                {tr(choices[key])}
                            </button>
                        ))}
                    </div>
                    {!filtered.length && (
                        <p
                            className="py-3 text-sm text-(--gc-text-2)"
                            role="status"
                        >
                            {available.length
                                ? tr('Нічого не знайдено')
                                : tr('Усі розділи вже в каруселі.')}
                        </p>
                    )}
                </section>
            </fieldset>
            {form.hasErrors && (
                <p role="alert">{Object.values(form.errors).join(' ')}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
                <button
                    type="submit"
                    className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                    disabled={!form.isDirty || form.processing}
                >
                    {tr('Зберегти карусель')}
                </button>
                <button
                    type="button"
                    className="gc-solid-2 min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50"
                    disabled={!form.isDirty || form.processing}
                    onClick={() => {
                        form.reset();
                        form.clearErrors();
                    }}
                >
                    {tr('Скасувати зміни')}
                </button>
            </div>
        </form>
    );
}
