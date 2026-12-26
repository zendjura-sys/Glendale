import { TermsConsent } from '@/components/billing/terms-consent';
import { Megaphone } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';

export type Promotion = {
    until: string | null;
    price: string;
    days: number;
    listed: boolean;
};

/** Для керівників: просування спільноти в каталозі — оплата карткою через plata by mono. */
export function CommunityPromoteCard({
    slug,
    promotion,
}: {
    slug: string;
    promotion: Promotion;
}) {
    const [until, setUntil] = useState(promotion.until);
    const [busy, setBusy] = useState(false);
    const [agree, setAgree] = useState(false);
    const buy = async () => {
        setBusy(true);
        try {
            const result = await api<{
                promoted_until: string | null;
                redirect: string | null;
            }>('POST', `/c/${slug}/promote`, { consent: true });
            if (result.redirect) {
                window.location.href = result.redirect;

                return;
            }
            setUntil(result.promoted_until);
            toast.success(tr('Спільнота просувається в каталозі.'));
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-5">
            <span className="gc-solid-2 flex size-10 shrink-0 items-center justify-center rounded-xl">
                <Megaphone className="size-5 text-sky-700 dark:text-sky-300" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-(--gc-text)">
                    {until
                        ? tr('Просувається до {date}', {
                              date: formatDate(until, false),
                          })
                        : tr('Просування в каталозі')}
                </p>
                <p className="text-xs text-(--gc-text-2)">
                    {promotion.listed
                        ? tr(
                              '{days} днів угорі «Огляду» за {price} · карткою через plata by mono.',
                              {
                                  days: promotion.days,
                                  price: promotion.price,
                              },
                          )
                        : tr('Спершу зробіть спільноту видимою в каталозі.')}
                </p>
            </div>
            {promotion.listed && (
                <label className="flex w-full cursor-pointer items-start gap-2 text-sm text-(--gc-text-2) sm:w-auto">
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
                disabled={busy || !promotion.listed || !agree}
                onClick={buy}
                className="h-12 w-full shrink-0 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-40 sm:w-auto"
            >
                {until ? tr('Продовжити') : tr('Просувати')}
            </button>
        </section>
    );
}
