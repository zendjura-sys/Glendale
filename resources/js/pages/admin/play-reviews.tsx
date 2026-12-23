import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Info,
    KeyRound,
    MessageSquareReply,
    RefreshCw,
    Star,
    TriangleAlert,
} from 'lucide-react';
import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { PageHeader, Pill } from '@/components/gc/admin';
import { EmptyState } from '@/components/gc/widget';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Review = {
    id: string;
    author: string | null;
    stars: number;
    title: string | null;
    text: string;
    language: string | null;
    version: string | null;
    device: string | null;
    likes: number;
    at: string | null;
    reply: { text: string; at: string | null } | null;
    answered: boolean;
    edited: boolean;
};

type Props = {
    configured: boolean;
    package: string;
    show: 'all' | 'unanswered';
    stars: number | null;
    summary: { total: number; unanswered: number; average: number | null };
    reviews: Review[];
    fetchedAt: string | null;
    error: string | null;
    replyMax: number;
};

const when = (value: string) =>
    new Date(value).toLocaleString('uk-UA', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
    });

function languageName(code: string): string {
    try {
        return (
            new Intl.DisplayNames(['uk'], { type: 'language' }).of(
                code.replace('_', '-'),
            ) ?? code
        );
    } catch {
        return code;
    }
}

function Stars({ value }: { value: number }) {
    return (
        <span
            role="img"
            className="flex gap-0.5"
            aria-label={tr('Оцінка {n} із 5', { n: value })}
        >
            {[1, 2, 3, 4, 5].map((n) => (
                <Star
                    key={n}
                    aria-hidden
                    className={cn(
                        'size-4',
                        n <= value
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-white/25',
                    )}
                />
            ))}
        </span>
    );
}

function Segmented({
    label,
    value,
    options,
    onChange,
}: {
    label: string;
    value: string;
    options: { key: string; label: ReactNode; count?: number }[];
    onChange: (key: string) => void;
}) {
    return (
        <div
            role="group"
            aria-label={label}
            className="gc-solid-2 flex rounded-xl p-1 text-sm"
        >
            {options.map((option) => (
                <button
                    key={option.key}
                    type="button"
                    aria-pressed={value === option.key}
                    onClick={() => onChange(option.key)}
                    className={cn(
                        'flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-medium whitespace-nowrap transition',
                        value === option.key
                            ? 'bg-sky-500 text-white'
                            : 'text-white/70 hover:text-white',
                    )}
                >
                    {option.label}
                    {option.count !== undefined && (
                        <span className="tabular-nums opacity-75">
                            {option.count}
                        </span>
                    )}
                </button>
            ))}
        </div>
    );
}

function ReplyForm({
    review,
    max,
    onClose,
}: {
    review: Review;
    max: number;
    onClose: () => void;
}) {
    const id = useId();
    const form = useForm({ id: review.id, text: review.reply?.text ?? '' });
    const length = Array.from(form.data.text.trim()).length;
    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post('/admin/play-reviews/reply', {
            preserveScroll: true,
            onSuccess: onClose,
        });
    };

    return (
        <form onSubmit={submit} className="mt-4">
            <label
                htmlFor={id}
                className="mb-1.5 block text-sm font-medium text-white/75"
            >
                {tr('Відповідь від імені GameCon')}
            </label>
            <textarea
                id={id}
                value={form.data.text}
                onChange={(e) => form.setData('text', e.target.value)}
                rows={4}
                aria-describedby={`${id}-hint`}
                aria-invalid={length > max || undefined}
                className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-500"
            />
            <div
                id={`${id}-hint`}
                className="mt-1 flex justify-between gap-3 text-xs text-white/60"
            >
                <span>
                    {tr(
                        'Відповідь побачать усі в Google Play. Пишіть мовою відгуку.',
                    )}
                </span>
                <span
                    className={cn(
                        'shrink-0 tabular-nums',
                        length > max && 'text-red-400',
                    )}
                >
                    {length} / {max}
                </span>
            </div>
            {form.errors.text && (
                <p role="alert" className="mt-2 text-sm text-red-400">
                    {form.errors.text}
                </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
                <button
                    type="submit"
                    disabled={form.processing || length === 0 || length > max}
                    className="min-h-11 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-white transition hover:bg-sky-600 disabled:opacity-50"
                >
                    {form.processing
                        ? tr('Надсилаємо…')
                        : tr('Надіслати відповідь')}
                </button>
                <button
                    type="button"
                    onClick={onClose}
                    className="min-h-11 rounded-xl px-4 text-sm font-medium text-white/70 transition hover:bg-white/[0.06] hover:text-white"
                >
                    {tr('Скасувати')}
                </button>
            </div>
        </form>
    );
}

/** Адмінка → Відгуки Google Play: що пишуть люди й відповідь від імені GameCon. */
export default function PlayReviews({
    configured,
    package: packageName,
    show,
    stars,
    summary,
    reviews,
    fetchedAt,
    error,
    replyMax,
}: Props) {
    const [open, setOpen] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const visit = (next: { show?: string; stars?: number | null }) => {
        const query = { show, stars, ...next };
        router.get(
            '/admin/play-reviews',
            {
                show: query.show,
                ...(query.stars ? { stars: query.stars } : {}),
            },
            { preserveScroll: true, preserveState: true },
        );
    };

    return (
        <>
            <Head title={tr('Відгуки Google Play — Адмін-панель')} />
            <PageHeader
                title={tr('Відгуки Google Play')}
                description={tr(
                    'Google показує тут відгуки з текстом за останні 7 днів. Старіші відгуки відкривайте в Play Console.',
                )}
                actions={
                    configured && (
                        <button
                            type="button"
                            disabled={refreshing}
                            onClick={() =>
                                router.post(
                                    '/admin/play-reviews/refresh',
                                    {},
                                    {
                                        preserveScroll: true,
                                        onStart: () => setRefreshing(true),
                                        onFinish: () => setRefreshing(false),
                                    },
                                )
                            }
                            className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 text-sm font-medium text-white transition hover:bg-white/[0.06] disabled:opacity-50"
                        >
                            <RefreshCw
                                aria-hidden
                                className={cn(
                                    'size-4',
                                    refreshing &&
                                        'animate-spin motion-reduce:animate-none',
                                )}
                            />
                            {tr('Оновити')}
                        </button>
                    )
                }
            />

            {!configured ? (
                <section className="gc-solid rounded-[20px] p-5 sm:p-6">
                    <h2 className="flex items-center gap-2.5 text-lg font-semibold text-white">
                        <KeyRound aria-hidden className="size-5 text-sky-500" />
                        {tr('Потрібен ключ сервісного акаунта Google')}
                    </h2>
                    <p className="mt-2 max-w-prose text-sm leading-relaxed text-white/70">
                        {tr(
                            'Підійде той самий ключ, яким сервер перевіряє покупки в застосунку. Поки його немає, сторінка просто порожня, а решта сайту працює як завжди.',
                        )}
                    </p>
                    <ol className="mt-4 max-w-prose list-decimal space-y-2.5 pl-5 text-sm leading-relaxed text-white/80">
                        <li>
                            {tr(
                                'У Google Cloud Console увімкніть Google Play Android Developer API і створіть сервісний акаунт із ключем JSON.',
                            )}
                        </li>
                        <li>
                            {tr(
                                'У Play Console відкрийте «Користувачі й дозволи», запросіть пошту сервісного акаунта й дайте право «Відповіді на відгуки».',
                            )}
                        </li>
                        <li>
                            {tr(
                                'Вставте ключ в Адмінка → Інтеграції → Google Play, поле «Ключ сервісного акаунта».',
                            )}
                        </li>
                    </ol>
                    <Link
                        href="/admin/integrations"
                        className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-sky-500 px-4 text-sm font-semibold text-white transition hover:bg-sky-600"
                    >
                        {tr('Відкрити інтеграції')}
                    </Link>
                </section>
            ) : (
                <>
                    {error && (
                        <p
                            role="status"
                            className="gc-solid mb-4 flex items-start gap-2.5 rounded-[20px] p-4 text-sm text-white/80"
                        >
                            <TriangleAlert
                                aria-hidden
                                className="mt-0.5 size-4 shrink-0 text-amber-400"
                            />
                            <span>
                                {error}{' '}
                                {reviews.length > 0 &&
                                    tr('Показуємо останній збережений список.')}
                            </span>
                        </p>
                    )}

                    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                        <Segmented
                            label={tr('Які відгуки показати')}
                            value={show}
                            onChange={(key) => visit({ show: key })}
                            options={[
                                {
                                    key: 'unanswered',
                                    label: tr('Без відповіді'),
                                    count: summary.unanswered,
                                },
                                {
                                    key: 'all',
                                    label: tr('Усі'),
                                    count: summary.total,
                                },
                            ]}
                        />
                        <Segmented
                            label={tr('Оцінка')}
                            value={String(stars ?? 0)}
                            onChange={(key) =>
                                visit({ stars: Number(key) || null })
                            }
                            options={[0, 5, 4, 3, 2, 1].map((n) => ({
                                key: String(n),
                                label:
                                    n === 0 ? (
                                        tr('Усі')
                                    ) : (
                                        <span
                                            className="inline-flex items-center gap-0.5"
                                            aria-label={tr('Оцінка {n} із 5', {
                                                n,
                                            })}
                                        >
                                            {n}
                                            <Star
                                                aria-hidden
                                                className="size-3 fill-current"
                                            />
                                        </span>
                                    ),
                            }))}
                        />
                        <p className="text-sm text-white/60 sm:ml-auto">
                            {summary.average !== null &&
                                tr('Середня оцінка: {n}', {
                                    n: summary.average.toLocaleString('uk-UA'),
                                })}
                            {fetchedAt && (
                                <span className="block text-xs">
                                    {tr('Оновлено {date}', {
                                        date: when(fetchedAt),
                                    })}
                                </span>
                            )}
                        </p>
                    </div>

                    {reviews.length === 0 ? (
                        <EmptyState
                            icon={MessageSquareReply}
                            title={
                                summary.total === 0
                                    ? tr('Нових відгуків немає')
                                    : tr('Тут порожньо')
                            }
                            text={
                                summary.total === 0
                                    ? tr(
                                          'За останній тиждень ніхто не залишив відгук із текстом.',
                                      )
                                    : tr(
                                          'За цим фільтром відгуків немає. Спробуйте інший.',
                                      )
                            }
                        />
                    ) : (
                        <ul className="space-y-3">
                            {reviews.map((review) => (
                                <li
                                    key={review.id}
                                    className="gc-solid rounded-[20px] p-4 sm:p-5"
                                >
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                        <Stars value={review.stars} />
                                        <span className="text-sm font-semibold text-white">
                                            {review.author ??
                                                tr('Користувач Google Play')}
                                        </span>
                                        {review.answered && (
                                            <Pill tone="green">
                                                {tr('Є відповідь')}
                                            </Pill>
                                        )}
                                        {review.edited && (
                                            <Pill>
                                                {tr('Змінено після відповіді')}
                                            </Pill>
                                        )}
                                    </div>
                                    <p className="mt-1 text-xs text-white/60">
                                        {[
                                            review.at && when(review.at),
                                            review.version &&
                                                tr('Версія {v}', {
                                                    v: review.version,
                                                }),
                                            review.language &&
                                                languageName(review.language),
                                            review.device,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                    {review.title && (
                                        <p className="mt-3 font-semibold text-white">
                                            {review.title}
                                        </p>
                                    )}
                                    <p className="mt-2 text-[15px] leading-relaxed break-words whitespace-pre-line text-white/85">
                                        {review.text}
                                    </p>

                                    {review.reply && open !== review.id && (
                                        <div className="mt-4 rounded-xl bg-white/[0.04] p-3.5">
                                            <p className="text-xs text-white/60">
                                                {tr('Відповідь GameCon')}
                                                {review.reply.at &&
                                                    ` · ${when(review.reply.at)}`}
                                            </p>
                                            <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-line text-white/80">
                                                {review.reply.text}
                                            </p>
                                        </div>
                                    )}

                                    {open === review.id ? (
                                        <ReplyForm
                                            review={review}
                                            max={replyMax}
                                            onClose={() => setOpen(null)}
                                        />
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setOpen(review.id)}
                                            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 px-4 text-sm font-medium text-white transition hover:bg-white/[0.06]"
                                        >
                                            <MessageSquareReply
                                                aria-hidden
                                                className="size-4"
                                            />
                                            {review.reply
                                                ? tr('Змінити відповідь')
                                                : tr('Відповісти')}
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}

                    <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-white/60">
                        <Info
                            aria-hidden
                            className="mt-0.5 size-3.5 shrink-0"
                        />
                        {tr(
                            'Застосунок {package}. Відповідь надсилається лише після натискання кнопки й записується в журнал.',
                            { package: packageName },
                        )}
                    </p>
                </>
            )}
        </>
    );
}
