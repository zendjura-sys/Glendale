import { TermsConsent } from '@/components/billing/terms-consent';
import { Check } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Платний пакет розділу («Студія+», «Клан+»): стан і ціна з сервера (Packs::studioCard / clanCard). */
export type Pack = {
    label: string;
    product: string;
    price: number;
    days: number;
    enabled: boolean;
    features: string[];
    active?: boolean;
    until?: string | null;
    by_partner?: boolean;
};

const date = (iso: string) => new Date(iso).toLocaleDateString('uk-UA');

/** Замовлення й сторінка оплати банку (GC Coin тут не використовуються). */
async function buy(product: string, extra: Record<string, unknown>) {
    try {
        const res = await api<{
            redirect: string | null;
            message: string | null;
        }>('POST', '/plus/billing/purchase', {
            product,
            consent: true,
            ...extra,
        });
        if (res.redirect) window.location.href = res.redirect;
        else if (res.message) toast.success(res.message);
    } catch (e) {
        toast.error(
            e instanceof Error ? e.message : tr('Не вдалося почати оплату.'),
        );
    }
}

/**
 * Вкладка «Назва+» у налаштуваннях розділу: що дає пакет і покупка карткою.
 * Якщо пакет уже діє — його можна продовжити наперед.
 */
export function PackPlus({
    pack,
    icon,
    title,
    input = {},
}: {
    pack: Pack;
    icon: ReactNode;
    title?: string;
    input?: Record<string, unknown>;
}) {
    const [agree, setAgree] = useState(false);
    const [busy, setBusy] = useState(false);
    const active = !!pack.active;
    // Оплачений пакет можна продовжити наперед, щоб не було перерви; партнерський — не продається.
    const buyable = pack.enabled && !(active && pack.by_partner);

    return (
        <section className="gc-solid rounded-2xl p-5">
            <div className="flex flex-wrap items-center gap-2.5">
                <span className="gc-solid-2 grid size-12 place-items-center rounded-xl text-(--gc-text)">
                    {icon}
                </span>
                <div className="min-w-0">
                    <h2 className="font-display text-lg font-bold text-(--gc-text)">
                        {title ?? pack.label}
                    </h2>
                    <p className="text-xs text-(--gc-text-2) tabular-nums">
                        {active
                            ? pack.by_partner
                                ? tr('Діє за партнерською програмою')
                                : pack.until
                                  ? tr('Діє до {date}', {
                                        date: date(pack.until),
                                    })
                                  : tr('Діє')
                            : 'plata by mono'}
                    </p>
                </div>
                {buyable && (
                    <div className="ml-auto flex flex-wrap items-baseline gap-1.5 tabular-nums">
                        <strong className="font-display text-2xl text-(--gc-text)">
                            {pack.price.toLocaleString('uk-UA')} ₴
                        </strong>
                        <span className="text-sm text-(--gc-text-2)">
                            {tr('за {days} днів', { days: pack.days })}
                        </span>
                    </div>
                )}
            </div>
            <ul className="mt-3 grid gap-1.5 text-sm text-(--gc-text-2)">
                {pack.features.map((f) => (
                    <li key={f} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-(--gc-text-2)" />
                        {tr(f)}
                    </li>
                ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                {buyable && (
                    <label className="flex cursor-pointer items-start gap-2 text-sm text-(--gc-text-2)">
                        <input
                            type="checkbox"
                            checked={agree}
                            onChange={(e) => setAgree(e.target.checked)}
                            className="mt-0.5 size-4 shrink-0 accent-primary"
                        />
                        <TermsConsent />
                    </label>
                )}
                <button
                    type="button"
                    disabled={!buyable || !agree || busy}
                    onClick={async () => {
                        setBusy(true);
                        await buy(pack.product, input);
                        setBusy(false);
                    }}
                    className={cn(
                        'h-12 w-full rounded-xl px-6 text-sm font-semibold sm:w-auto',
                        !buyable
                            ? 'cursor-default bg-white/10 text-(--gc-text-2)'
                            : 'bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50',
                    )}
                >
                    {!buyable
                        ? active
                            ? tr('Активно')
                            : tr('Зараз не продається')
                        : active
                          ? tr('Продовжити на {n} днів', { n: pack.days })
                          : tr('Купити')}
                </button>
            </div>
        </section>
    );
}
