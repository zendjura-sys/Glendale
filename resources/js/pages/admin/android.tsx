import { Head, useForm } from '@inertiajs/react';
import type { ComponentProps } from 'react';
import { IntegrationCard } from '@/components/cinema/integration-card';
import type { CinemaIntegration } from '@/components/cinema/integration-card';
import { PageHeader } from '@/components/gc/admin';
import { tr } from '@/lib/i18n';
import { AppLinksCard } from './design';

type Stores = ComponentProps<typeof AppLinksCard>;
export default function Android({
    cards,
    carousel,
    providers,
    appLinks,
    appFiles,
    appFileTypes,
}: {
    cards: Record<string, string>;
    carousel: string[];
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
            <AndroidCarousel choices={cards} selected={carousel} />
            <h2 className="mt-6 mb-3 text-lg font-bold">
                {tr('Магазини Android і файл APK')}
            </h2>
            <AppLinksCard
                android
                links={appLinks}
                files={appFiles}
                types={appFileTypes}
            />
            {providers.map((provider) => (
                <section key={provider.key} className="mt-6">
                    <h2 className="mb-3 text-lg font-bold">
                        {provider.key === 'push'
                            ? tr('Push-сповіщення')
                            : tr('Google Play Billing і посилання застосунку')}
                    </h2>
                    <IntegrationCard integration={provider} />
                </section>
            ))}
            <a
                href="/admin/billing"
                className="my-4 inline-flex rounded-xl bg-primary/15 px-4 py-3 font-semibold"
            >
                {tr('Товари та платежі')} →
            </a>
        </>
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
    function move(index: number, offset: number) {
        const next = [...cards];
        const [card] = next.splice(index, 1);
        next.splice(index + offset, 0, card);
        form.setData('cards', next);
    }
    return (
        <form
            className="gc-solid my-5 space-y-3 rounded-2xl p-4"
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
            <p className="text-sm text-white/65">
                {tr(
                    'Оберіть розділи та розташуйте картки стрілками. Людина побачить лише доступні їй розділи. Зніміть усі позначки, щоб сховати карусель.',
                )}
            </p>
            <fieldset
                disabled={form.processing}
                className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
            >
                {[
                    ...cards,
                    ...Object.keys(choices).filter(
                        (key) => !cards.includes(key),
                    ),
                ].map((key, index) => {
                    const active = cards.includes(key);
                    return (
                        <div
                            key={key}
                            className="flex min-h-12 items-center gap-1 rounded-xl bg-white/5 px-3"
                        >
                            <label className="flex flex-1 items-center gap-2 text-sm">
                                <input
                                    type="checkbox"
                                    checked={active}
                                    onChange={() =>
                                        form.setData(
                                            'cards',
                                            active
                                                ? cards.filter((v) => v !== key)
                                                : [...cards, key],
                                        )
                                    }
                                />
                                {active && index + 1 + '. '}
                                {tr(choices[key])}
                            </label>
                            {active &&
                                ([-1, 1] as const).map((delta) => (
                                    <button
                                        type="button"
                                        key={delta}
                                        className="size-9 rounded-lg bg-white/10 disabled:opacity-30"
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
                                        {delta === -1 ? '↑' : '↓'}
                                    </button>
                                ))}
                        </div>
                    );
                })}
            </fieldset>
            {form.hasErrors && (
                <p role="alert">{Object.values(form.errors).join(' ')}</p>
            )}
            <button
                className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold disabled:opacity-50"
                disabled={!form.isDirty || form.processing}
            >
                {tr('Зберегти карусель')}
            </button>
        </form>
    );
}
