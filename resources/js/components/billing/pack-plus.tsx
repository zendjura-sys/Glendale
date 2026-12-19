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
 * Якщо пакет уже діє — сіра неактивна кнопка «Активно».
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

    return (
        <section className="gc-solid rounded-2xl p-4">
            <div className="flex items-center gap-2.5">
                <span className="grid size-10 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300">
                    {icon}
                </span>
                <div className="min-w-0">
                    <h2 className="font-display text-lg font-bold text-white">
                        {title ?? pack.label}
                    </h2>
                    <p className="text-xs text-white/55 tabular-nums">
                        {active
                            ? pack.by_partner
                                ? tr('Діє за партнерською програмою')
                                : pack.until
                                  ? tr('Діє до {date}', {
                                        date: date(pack.until),
                                    })
                                  : tr('Діє')
                            : tr(
                                  '{price} ₴ за {days} днів · карткою через банк',
                                  {
                                      price: pack.price,
                                      days: pack.days,
                                  },
                              )}
                    </p>
                </div>
            </div>
            <ul className="mt-3 grid gap-1.5 text-sm text-white/80">
                {pack.features.map((f) => (
                    <li key={f} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-indigo-300" />
                        {tr(f)}
                    </li>
                ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--gc-hairline)] pt-3">
                {!active && pack.enabled && (
                    <label className="flex items-start gap-2 text-xs text-white/55">
                        <input
                            type="checkbox"
                            checked={agree}
                            onChange={(e) => setAgree(e.target.checked)}
                            className="mt-0.5"
                        />
                        {tr(
                            'Прошу почати надання послуги одразу після оплати.',
                        )}
                    </label>
                )}
                <button
                    type="button"
                    disabled={active || !pack.enabled || !agree || busy}
                    onClick={async () => {
                        setBusy(true);
                        await buy(pack.product, input);
                        setBusy(false);
                    }}
                    className={cn(
                        'h-10 rounded-xl px-4 text-sm font-semibold',
                        active
                            ? 'cursor-default bg-white/10 text-white/50'
                            : 'bg-indigo-500 text-white hover:bg-indigo-400 disabled:opacity-50',
                    )}
                >
                    {active
                        ? tr('Активно')
                        : pack.enabled
                          ? tr('Підключити за {price} ₴', { price: pack.price })
                          : tr('Зараз не продається')}
                </button>
            </div>
        </section>
    );
}
