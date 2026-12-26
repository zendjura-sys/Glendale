import { Head, router, useForm } from '@inertiajs/react';
import {
    Check,
    Crown,
    FlaskConical,
    Pause,
    Play,
    Plus,
    Trash2,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { StackedTable } from '@/components/admin/stacked-table';
import { PageHeader } from '@/components/gc/admin';
import { EmptyState } from '@/components/gc/widget';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Tone = 'indigo' | 'sky' | 'emerald' | 'amber' | 'rose';

type Variant = {
    id: number;
    label: string;
    title: string;
    text: string | null;
    cta: string;
    url: string;
    tone: Tone;
    weight: number;
    impressions: number;
    clicks: number;
    ctr: number;
    lift: number | null;
    confidence: number | null;
};

type Banner = {
    id: number;
    name: string;
    placement: string;
    status: 'draft' | 'running' | 'stopped';
    winner_id: number | null;
    created_at: string;
    variants: Variant[];
};

type Props = {
    banners: Banner[];
    placements: Record<string, string>;
    tones: Tone[];
};

type DraftVariant = {
    title: string;
    text: string;
    cta: string;
    url: string;
    tone: Tone;
    weight: number | '';
};

const TONE_DOT: Record<Tone, string> = {
    indigo: 'bg-indigo-500',
    sky: 'bg-sky-500',
    emerald: 'bg-emerald-500',
    amber: 'bg-amber-500',
    rose: 'bg-rose-500',
};

const STATUS: Record<Banner['status'], { label: string; className: string }> = {
    draft: { label: 'Чернетка', className: 'gc-solid-2 text-(--gc-text-2)' },
    running: {
        label: tr('Іде тест'),
        className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    },
    stopped: {
        label: tr('Зупинено'),
        className: 'gc-solid-2 text-(--gc-text-2)',
    },
};

const blank = (tone: Tone): DraftVariant => ({
    title: '',
    text: '',
    cta: '',
    url: '/',
    tone,
    weight: 50,
});

/** Упевненість словами: 95%+ — можна обирати переможця. */
function verdict(v: Variant): string | null {
    if (v.confidence === null || v.lift === null) return null;
    if (v.confidence >= 95)
        return v.lift > 0 ? tr('Краще за A — можна обирати') : tr('Гірше за A');

    return tr('Поки замало даних');
}

/** Адмінка → Банери й A/B: варіанти, ваги, CTR, упевненість, запуск і переможець. */
export default function Banners({ banners, placements, tones }: Props) {
    const form = useForm<{
        name: string;
        placement: string;
        variants: DraftVariant[];
    }>({
        name: '',
        placement: Object.keys(placements)[0] ?? 'feed',
        variants: [blank('indigo'), blank('sky')],
    });

    const setVariant = (i: number, patch: Partial<DraftVariant>) =>
        form.setData(
            'variants',
            form.data.variants.map((v, k) =>
                k === i ? { ...v, ...patch } : v,
            ),
        );

    const totalWeight = form.data.variants.reduce(
        (sum, v) => sum + Number(v.weight),
        0,
    );
    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post('/admin/banners', {
            preserveScroll: true,
            onSuccess: () => form.reset(),
        });
    };

    const status = (b: Banner, next: 'running' | 'stopped') =>
        router.put(
            `/admin/banners/${b.id}/status`,
            { status: next },
            { preserveScroll: true },
        );
    const winner = (b: Banner, v: Variant) => {
        if (
            !window.confirm(
                tr('Зробити варіант {label} єдиним для всіх?', {
                    label: v.label,
                }),
            )
        )
            return;
        router.put(
            `/admin/banners/${b.id}/winner/${v.id}`,
            {},
            { preserveScroll: true },
        );
    };
    const remove = (b: Banner) => {
        if (!window.confirm(tr('Видалити банер «{name}»?', { name: b.name })))
            return;
        router.delete(`/admin/banners/${b.id}`, { preserveScroll: true });
    };

    return (
        <>
            <Head title={tr('Банери й A/B — Адмін-панель')} />
            <PageHeader
                title={tr('Банери й A/B-тести')}
                description={tr(
                    'Показ у вебстрічці вимкнено. Можна готувати чернетки й порівнювати варіанти без запису показів і кліків.',
                )}
            />

            <form
                onSubmit={submit}
                className="mb-6 min-w-0 space-y-4 text-(--gc-text)"
            >
                <section className="gc-solid space-y-3 rounded-2xl p-4">
                    <h2 className="font-display text-lg font-bold">
                        {tr('Новий тест')}
                    </h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid min-w-0 gap-1 text-sm">
                            {tr('Назва для команди')}
                            <Input
                                required
                                minLength={3}
                                maxLength={80}
                                value={form.data.name}
                                onChange={(e) =>
                                    form.setData('name', e.target.value)
                                }
                                className="text-(--gc-text)"
                            />
                        </label>
                        <label className="grid min-w-0 gap-1 text-sm">
                            {tr('Місце показу')}
                            <select
                                value={form.data.placement}
                                onChange={(e) =>
                                    form.setData('placement', e.target.value)
                                }
                                className="gc-solid-2 h-11 w-full min-w-0 rounded-xl px-3 text-base sm:text-sm"
                            >
                                {Object.entries(placements).map(
                                    ([k, label]) => (
                                        <option key={k} value={k}>
                                            {tr(label)}
                                        </option>
                                    ),
                                )}
                            </select>
                        </label>
                    </div>
                </section>
                <div className="grid gap-4 xl:grid-cols-2">
                    {form.data.variants.map((v, i) => {
                        const label = String.fromCharCode(65 + i);
                        const share =
                            totalWeight && v.weight
                                ? Math.round((v.weight * 1000) / totalWeight) /
                                  10
                                : null;
                        return (
                            <fieldset
                                key={i}
                                className="gc-solid min-w-0 space-y-3 rounded-2xl p-4"
                            >
                                <legend className="sr-only">
                                    {tr('Варіант {label}', { label })}
                                </legend>
                                <div className="flex items-center gap-2">
                                    <span
                                        className={cn(
                                            'size-3 rounded-full',
                                            TONE_DOT[v.tone],
                                        )}
                                    />
                                    <h3 className="font-display text-lg font-bold">
                                        {tr('Варіант {label}', { label })}
                                    </h3>
                                    {form.data.variants.length > 1 && (
                                        <button
                                            type="button"
                                            aria-label={tr(
                                                'Прибрати варіант {label}',
                                                { label },
                                            )}
                                            onClick={() => {
                                                form.clearErrors();
                                                form.setData(
                                                    'variants',
                                                    form.data.variants.filter(
                                                        (_, k) => k !== i,
                                                    ),
                                                );
                                            }}
                                            className="ml-auto grid size-10 place-items-center rounded-xl text-(--gc-text-2) hover:text-destructive"
                                        >
                                            <Trash2 className="size-4" />
                                        </button>
                                    )}
                                </div>
                                {(
                                    [
                                        ['title', tr('Заголовок'), 3, 80],
                                        [
                                            'text',
                                            tr('Текст (необов’язково)'),
                                            0,
                                            200,
                                        ],
                                        ['cta', tr('Текст кнопки'), 2, 30],
                                        ['url', tr('Посилання'), 1, 300],
                                    ] as const
                                ).map(([key, title, min, max]) => (
                                    <label
                                        key={key}
                                        className="grid min-w-0 gap-1 text-sm"
                                    >
                                        {title}
                                        <Input
                                            value={v[key]}
                                            required={min > 0}
                                            minLength={min}
                                            maxLength={max}
                                            placeholder={
                                                key === 'url'
                                                    ? '/pricing'
                                                    : undefined
                                            }
                                            pattern={
                                                key === 'url'
                                                    ? String.raw`(?:/[^\/\s][^\s]*|/|https://[^\s]+)`
                                                    : undefined
                                            }
                                            onChange={(e) =>
                                                setVariant(i, {
                                                    [key]: e.target.value,
                                                })
                                            }
                                            className="text-(--gc-text)"
                                        />
                                    </label>
                                ))}
                                <div className="flex flex-wrap items-end justify-between gap-3">
                                    <div>
                                        <p className="text-sm">
                                            {tr('Колір кнопки')}
                                        </p>
                                        <div className="flex flex-wrap">
                                            {tones.map((t) => (
                                                <button
                                                    type="button"
                                                    key={t}
                                                    aria-label={t}
                                                    aria-pressed={v.tone === t}
                                                    onClick={() =>
                                                        setVariant(i, {
                                                            tone: t,
                                                        })
                                                    }
                                                    className="grid size-10 place-items-center rounded-full"
                                                >
                                                    <span
                                                        className={cn(
                                                            'grid size-7 place-items-center rounded-full',
                                                            TONE_DOT[t],
                                                        )}
                                                    >
                                                        {v.tone === t && (
                                                            <Check className="size-5 text-black" />
                                                        )}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <label className="grid gap-1 text-sm">
                                        {tr('Вага')}
                                        <Input
                                            type="number"
                                            required
                                            min={1}
                                            max={100}
                                            value={v.weight}
                                            onChange={(e) =>
                                                setVariant(i, {
                                                    weight:
                                                        e.target.value === ''
                                                            ? ''
                                                            : Number(
                                                                  e.target
                                                                      .value,
                                                              ),
                                                })
                                            }
                                            className="h-10 w-24 text-(--gc-text)"
                                        />
                                    </label>
                                </div>
                                <div className="flex flex-wrap justify-between gap-1 text-xs text-(--gc-text-2)">
                                    <span>{tr('Попередній перегляд')}</span>
                                    <span aria-live="polite">
                                        {share === null
                                            ? '—'
                                            : tr(
                                                  'Частка аудиторії · {share}%',
                                                  { share },
                                              )}
                                    </span>
                                </div>
                                <div className="gc-solid-2 rounded-xl p-4 wrap-anywhere">
                                    <p className="font-display font-bold">
                                        {v.title || tr('Заголовок')}
                                    </p>
                                    {v.text && (
                                        <p className="mt-1 text-sm text-(--gc-text-2)">
                                            {v.text}
                                        </p>
                                    )}
                                    <span
                                        className={cn(
                                            'mt-3 inline-block max-w-full rounded-xl px-3 py-2 text-sm font-semibold',
                                            TONE_DOT[v.tone],
                                            v.tone === 'indigo'
                                                ? 'text-white'
                                                : 'text-black',
                                        )}
                                    >
                                        {v.cta || tr('Кнопка')} ↗
                                    </span>
                                </div>
                            </fieldset>
                        );
                    })}
                </div>
                <div className="flex flex-wrap gap-2">
                    {form.data.variants.length < 4 && (
                        <button
                            type="button"
                            onClick={() =>
                                form.setData('variants', [
                                    ...form.data.variants,
                                    blank(
                                        tones[
                                            form.data.variants.length %
                                                tones.length
                                        ],
                                    ),
                                ])
                            }
                            className="gc-solid-2 inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-medium text-(--gc-text-2)"
                        >
                            <Plus className="size-4" />
                            {tr('Ще варіант')}
                        </button>
                    )}
                    <button
                        type="submit"
                        disabled={form.processing || !form.data.name.trim()}
                        className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                    >
                        <FlaskConical className="size-4" />
                        {tr('Створити тест')}
                    </button>
                </div>
                {Object.values(form.errors).length > 0 && (
                    <p className="text-sm text-rose-700 dark:text-rose-300">
                        {Object.values(form.errors)[0]}
                    </p>
                )}
            </form>

            {banners.length === 0 ? (
                <EmptyState
                    icon={FlaskConical}
                    title={tr('Тестів ще не було')}
                    text={tr('Створіть банер із двома варіантами вище.')}
                />
            ) : (
                <div className="space-y-4">
                    {banners.map((b) => (
                        <section
                            key={b.id}
                            className="gc-solid rounded-2xl p-4"
                        >
                            <div className="mb-3 flex flex-wrap items-center gap-2">
                                <h2 className="min-w-0 basis-full font-display text-lg font-bold wrap-anywhere text-(--gc-text) sm:flex-1">
                                    {b.name}
                                </h2>
                                <span
                                    className={cn(
                                        'rounded-lg px-2 py-1 text-xs font-semibold',
                                        STATUS[b.status].className,
                                    )}
                                >
                                    {tr(STATUS[b.status].label)}
                                </span>
                                <span className="text-xs text-(--gc-text-2)">
                                    {formatDate(b.created_at)}
                                </span>
                                {b.status !== 'running' ? (
                                    <button
                                        type="button"
                                        onClick={() => status(b, 'running')}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white"
                                    >
                                        <Play className="size-4" />
                                        {tr('Запустити')}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => status(b, 'stopped')}
                                        className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-(--gc-text-2)"
                                    >
                                        <Pause className="size-4" />
                                        {tr('Зупинити')}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => remove(b)}
                                    aria-label={tr('Видалити')}
                                    className="grid size-9 place-items-center rounded-xl text-(--gc-text-2) hover:bg-white/[0.06] hover:text-(--gc-text)"
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            </div>
                            <StackedTable
                                tabIndex={0}
                                role="region"
                                aria-label={b.name}
                            >
                                <table className="w-full min-w-[640px] text-sm">
                                    <thead>
                                        <tr className="text-left text-xs text-(--gc-text-2)">
                                            <th className="pb-2 font-medium">
                                                {tr('Варіант')}
                                            </th>
                                            <th className="px-3 pb-2 text-right font-medium">
                                                {tr('Вага')}
                                            </th>
                                            <th className="px-3 pb-2 text-right font-medium">
                                                {tr('Покази')}
                                            </th>
                                            <th className="px-3 pb-2 text-right font-medium">
                                                {tr('Кліки')}
                                            </th>
                                            <th className="px-3 pb-2 text-right font-medium">
                                                CTR
                                            </th>
                                            <th className="px-3 pb-2 text-right font-medium">
                                                {tr('Проти A')}
                                            </th>
                                            <th className="pb-2" />
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/[0.06]">
                                        {b.variants.map((v) => (
                                            <tr key={v.id}>
                                                <td className="py-2.5 pr-3">
                                                    <span className="flex items-center gap-2">
                                                        <span
                                                            className={cn(
                                                                'grid size-6 shrink-0 place-items-center rounded-md text-xs font-bold text-white',
                                                                TONE_DOT[
                                                                    v.tone
                                                                ],
                                                            )}
                                                        >
                                                            {v.label}
                                                        </span>
                                                        <span className="min-w-0">
                                                            <span className="block truncate font-semibold text-(--gc-text)">
                                                                {v.title}
                                                            </span>
                                                            <span className="block truncate text-xs text-(--gc-text-2)">
                                                                {v.cta} →{' '}
                                                                {v.url}
                                                            </span>
                                                        </span>
                                                        {b.winner_id ===
                                                            v.id && (
                                                            <Crown className="size-4 shrink-0 text-amber-700 dark:text-amber-300" />
                                                        )}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2.5 text-right text-(--gc-text-2) tabular-nums">
                                                    {v.weight}
                                                </td>
                                                <td className="px-3 py-2.5 text-right text-(--gc-text-2) tabular-nums">
                                                    {v.impressions}
                                                </td>
                                                <td className="px-3 py-2.5 text-right text-(--gc-text-2) tabular-nums">
                                                    {v.clicks}
                                                </td>
                                                <td className="px-3 py-2.5 text-right font-semibold text-(--gc-text) tabular-nums">
                                                    {v.ctr}%
                                                </td>
                                                <td className="px-3 py-2.5 text-right text-xs">
                                                    {v.lift !== null ? (
                                                        <span className="block">
                                                            <span
                                                                className={cn(
                                                                    'font-semibold tabular-nums',
                                                                    v.lift >= 0
                                                                        ? 'text-emerald-700 dark:text-emerald-300'
                                                                        : 'text-rose-700 dark:text-rose-300',
                                                                )}
                                                            >
                                                                {v.lift > 0
                                                                    ? '+'
                                                                    : ''}
                                                                {v.lift}%
                                                            </span>
                                                            <span className="block text-(--gc-text-2)">
                                                                {(v.confidence ??
                                                                    0) >= 99
                                                                    ? tr(
                                                                          'упевненість 99%+',
                                                                      )
                                                                    : tr(
                                                                          'упевненість {p}%',
                                                                          {
                                                                              p:
                                                                                  v.confidence ??
                                                                                  0,
                                                                          },
                                                                      )}{' '}
                                                                · {verdict(v)}
                                                            </span>
                                                        </span>
                                                    ) : (
                                                        <span className="text-(--gc-text-2)">
                                                            —
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-2.5 pl-3 text-right">
                                                    {b.winner_id !== v.id &&
                                                        b.variants.length >
                                                            1 && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    winner(b, v)
                                                                }
                                                                className="gc-solid-2 inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-(--gc-text-2) hover:text-(--gc-text)"
                                                            >
                                                                <Crown className="size-3.5" />
                                                                {tr(
                                                                    'Переможець',
                                                                )}
                                                            </button>
                                                        )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </StackedTable>
                        </section>
                    ))}
                </div>
            )}
        </>
    );
}
