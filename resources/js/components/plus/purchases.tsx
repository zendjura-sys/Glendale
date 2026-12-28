import { Link, router, useForm, usePage } from '@inertiajs/react';
import { Megaphone, Phone, Tag, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { titleColor, UserTitle } from '@/components/gc/user-title';
import { useKind } from '@/lib/billing';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Props } from '@/components/plus/plus-types';
import { primary } from '@/components/plus/buttons';

/**
 * «Інші покупки»: усе платне, що продається не тут, — з цінами з адмінки й посиланнями,
 * щоб жодна позиція каталогу не губилася. Показуємо лише те, що в продажу й чий розділ увімкнено.
 */
export function OtherPurchases() {
    const modules = usePage().props.modules ?? [];
    const from = (items: [string, { price: number }][]) =>
        items.length > 0 ? Math.min(...items.map(([, p]) => p.price)) : null;
    const balance = from(useKind('balance'));
    const phone = from(useKind('phone'));
    const promo = from(useKind('promo'));
    const cards = [
        balance !== null && {
            key: 'balance',
            icon: Wallet,
            title: tr('Баланс GameCon'),
            text: tr(
                'Передоплата послуг сайту: підписки на авторів, просування спільнот, GameCon+.',
            ),
            price: balance,
            href: '/plus/billing',
        },
        phone !== null &&
            modules.includes('phone') && {
                key: 'phone',
                icon: Phone,
                title: tr('Номер +777'),
                text: tr(
                    'Власний внутрішній номер для дзвінків на GameCon; з GameCon+ — дешевше.',
                ),
                price: phone,
                href: '/phone',
            },
        promo !== null &&
            modules.includes('servers') && {
                key: 'promo',
                icon: Megaphone,
                title: tr('Просування сервера'),
                text: tr(
                    'Місце в топі, виділена картка чи банер у каталозі. Купується на сторінці вашого сервера.',
                ),
                price: promo,
                href: '/servers',
            },
    ].filter(Boolean) as {
        key: string;
        icon: LucideIcon;
        title: string;
        text: string;
        price: number;
        href: string;
    }[];
    if (cards.length === 0) return null;

    return (
        <section className="gc-solid rounded-2xl p-3.5">
            <h2 className="font-display text-lg font-bold text-white">
                {tr('Інші покупки')}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {cards.map((c) => (
                    <Link
                        key={c.key}
                        href={c.href}
                        className="gc-solid-2 flex flex-col gap-1.5 rounded-xl p-4 transition hover:bg-[var(--gc-l3)]"
                    >
                        <c.icon className="size-5 text-sky-400" />
                        <span className="font-semibold text-white">
                            {c.title}
                        </span>
                        <span className="text-xs leading-relaxed text-white/55">
                            {c.text}
                        </span>
                        <span className="mt-auto pt-1 text-sm font-semibold text-white tabular-nums">
                            {tr('від {n} ₴', {
                                n: c.price.toLocaleString('uk-UA'),
                            })}
                        </span>
                    </Link>
                ))}
            </div>
        </section>
    );
}

/** Власна роль-підпис біля ніка (GameCon+): текст до 24 символів і колір; текст — раз на тиждень. */
export function TitleForm({ title }: { title: Props['title'] }) {
    const form = useForm({ name: title.name ?? '', color: title.color });
    const locked =
        title.next_change !== null && form.data.name !== (title.name ?? '');

    return (
        <section className="gc-solid rounded-2xl p-3.5">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Tag className="size-5 text-sky-300" />
                {tr('Власна роль')}
            </h2>
            <p className="mt-1 text-sm text-white/55">
                {tr(
                    'Підпис біля вашого ніка в записах, коментарях і профілі. Змінити текст можна раз на тиждень, колір — будь-коли.',
                )}
            </p>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    form.put('/plus/title', { preserveScroll: true });
                }}
                className="mt-4 space-y-3"
            >
                <div className="flex flex-wrap items-center gap-3">
                    <input
                        value={form.data.name}
                        onChange={(e) => form.setData('name', e.target.value)}
                        maxLength={24}
                        placeholder={tr('Наприклад: Снайпер клану')}
                        aria-label={tr('Текст ролі')}
                        className="h-11 min-w-0 flex-1 rounded-xl bg-white/[0.06] px-3 text-sm text-white placeholder:text-white/40 focus:outline-none"
                    />
                    {form.data.name.trim() !== '' && (
                        <UserTitle
                            user={{
                                title: {
                                    name: form.data.name.trim(),
                                    color: form.data.color,
                                },
                            }}
                            className="px-2.5 py-1 text-xs"
                        />
                    )}
                </div>
                <div className="flex flex-wrap gap-2">
                    {title.colors.map((c) => (
                        <button
                            key={c}
                            type="button"
                            onClick={() => form.setData('color', c)}
                            aria-label={c}
                            aria-pressed={form.data.color === c}
                            className={cn(
                                'h-7 rounded-lg px-2.5 text-[11px] font-semibold',
                                titleColor(c),
                                form.data.color === c && 'ring-2 ring-white/60',
                            )}
                        >
                            Aa
                        </button>
                    ))}
                </div>
                {title.next_change && (
                    <p className="text-xs text-white/45">
                        {tr('Наступна зміна тексту — {date}', {
                            date: formatDate(title.next_change),
                        })}
                    </p>
                )}
                {form.errors.name && (
                    <p className="text-sm text-rose-400">{form.errors.name}</p>
                )}
                <div className="flex gap-2">
                    <button
                        type="submit"
                        disabled={form.processing || locked}
                        className={cn(primary, 'h-10')}
                    >
                        {tr('Зберегти')}
                    </button>
                    {title.name && (
                        <button
                            type="button"
                            onClick={() =>
                                router.put(
                                    '/plus/title',
                                    { name: '' },
                                    { preserveScroll: true },
                                )
                            }
                            className="h-10 rounded-xl px-3 text-sm text-white/60 hover:text-white"
                        >
                            {tr('Прибрати')}
                        </button>
                    )}
                </div>
            </form>
        </section>
    );
}
