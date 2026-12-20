import { router, usePage } from '@inertiajs/react';
import { Sk, TextSkeleton } from '@/components/gc/skeletons';
import { CheckCircle2, Loader2, ShieldCheck, Tag, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { GooglePayButton } from '@/components/billing/google-pay-button';
import { PlusBadge } from '@/components/gc/plus';
import { api } from '@/lib/api';
import { money, PURCHASE_EVENT, useProducts } from '@/lib/billing';
import type { PurchaseRequest } from '@/lib/billing';
import { tr } from '@/lib/i18n';
import { PRODUCT_LABELS } from '@/lib/plus';
import { cn } from '@/lib/utils';
import type { PaymentOrderCard, Quote } from '@/types/billing';

const btn =
    'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition disabled:opacity-40';
const primary = cn(btn, 'bg-primary text-primary-foreground hover:opacity-90');
const secondary = cn(btn, 'gc-solid-2 text-(--gc-text) hover:opacity-80');

/** Вікно оплати для всього сайту: карткою через monobank (Visa, Mastercard, Apple Pay, Google Pay). */
export function BillingHost() {
    const [purchase, setPurchase] = useState<PurchaseRequest | null>(null);

    useEffect(() => {
        const onPurchase = (event: Event) =>
            setPurchase((event as CustomEvent<PurchaseRequest>).detail);
        window.addEventListener(PURCHASE_EVENT, onPurchase);

        return () => window.removeEventListener(PURCHASE_EVENT, onPurchase);
    }, []);

    if (!purchase) return null;

    return (
        <PurchaseDialog request={purchase} onClose={() => setPurchase(null)} />
    );
}

function Modal({
    title,
    subtitle,
    onClose,
    children,
}: {
    title: string;
    subtitle?: string;
    onClose: () => void;
    children: ReactNode;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';

        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [onClose]);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4"
        >
            {/* Затемнення — окремим шаром, щоб скло картки розмивало сторінку під собою. */}
            <div
                aria-hidden
                className="absolute inset-0 bg-black/60"
                onClick={onClose}
            />
            <div className="relative flex max-h-[92dvh] w-full max-w-md animate-rise flex-col overflow-hidden rounded-t-2xl bg-(--gc-l1) text-(--gc-text) sm:rounded-2xl">
                <header className="flex items-center gap-3 px-5 py-4">
                    <PlusBadge className="size-7 rounded-lg [&_svg]:size-5" />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-base font-bold text-(--gc-text)">
                            {title}
                        </span>
                        {subtitle && (
                            <span className="block truncate text-xs text-(--gc-text-2)">
                                {subtitle}
                            </span>
                        )}
                    </span>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl p-2 text-(--gc-text-2) transition hover:text-(--gc-text) hover:opacity-80"
                        aria-label={tr('Закрити')}
                    >
                        <X className="size-5" />
                    </button>
                </header>
                <div className="flex-1 overflow-y-auto px-5 py-5">
                    {children}
                </div>
            </div>
        </div>
    );
}

/**
 * Оплата: ціна (зі знижкою за промокодом і залишком старого балансу) → сторінка оплати monobank
 * або нативний Google Pay. Для підписок — автопродовження збереженою карткою.
 */
function PurchaseDialog({
    request,
    onClose,
}: {
    request: PurchaseRequest;
    onClose: () => void;
}) {
    const { billing } = usePage().props;
    const product = useProducts()[request.product];
    const title =
        product?.name ?? PRODUCT_LABELS()[request.product] ?? 'GameCon+';
    const renewable = Boolean(product?.recurring);
    const gift = product?.kind === 'gift' || request.extra?.gift_to != null;
    const subscription =
        product?.kind === 'plus' ||
        product?.kind === 'family' ||
        product?.kind === 'household';
    const action = gift
        ? tr('Подарувати')
        : product?.kind === 'balance'
          ? tr('Поповнити')
          : subscription
            ? tr('Підписатися')
            : tr('Купити');
    const [quote, setQuote] = useState<Quote | null>(null);
    const [renew, setRenew] = useState(true);
    const [saveCard, setSaveCard] = useState(billing.save_card);
    // Згода на негайне надання цифрової послуги (ЗУ «Про захист прав споживачів»): без неї оплата недоступна.
    const [consent, setConsent] = useState(false);
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);

    const load = useCallback(async () => {
        try {
            setQuote(
                await api<Quote>(
                    'GET',
                    `/plus/billing/quote?product=${encodeURIComponent(request.product)}`,
                ),
            );
        } catch (error) {
            toast.error((error as Error).message);
        }
    }, [request.product]);

    useEffect(() => {
        void load();
    }, [load]);

    const body = () => ({
        product: request.product,
        ...request.extra,
        renew: renewable && renew,
        save_card: renewable && renew && saveCard,
        // Без оплати карткою (повністю балансом) погоджуватися нема на що — галочки не показуємо.
        consent: consent || quote?.amount === 0,
    });

    const finish = (order: PaymentOrderCard, redirect: string | null) => {
        if (redirect) {
            window.location.href = redirect;

            return;
        }
        if (order.status === 'paid') {
            setDone(true);
            router.reload();
        }
    };

    const pay = async () => {
        setBusy(true);
        try {
            const result = await api<{
                order: PaymentOrderCard;
                redirect: string | null;
            }>('POST', '/plus/billing/purchase', body());
            finish(result.order, result.redirect);
        } catch (error) {
            toast.error((error as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const googlePay = async (token: string) => {
        setBusy(true);
        try {
            const created = await api<{ order: PaymentOrderCard }>(
                'POST',
                '/plus/billing/purchase',
                body(),
            );
            if (created.order.status === 'paid') {
                finish(created.order, null);

                return;
            }
            const result = await api<{
                order: PaymentOrderCard;
                redirect: string | null;
            }>('POST', `/plus/billing/orders/${created.order.id}/google-pay`, {
                token,
            });
            if (result.redirect || result.order.status === 'paid') {
                finish(result.order, result.redirect);
            } else if (result.order.status === 'failed') {
                toast.error(
                    result.order.failure ?? tr('Банк відхилив оплату.'),
                );
            } else {
                window.location.href = `/plus/billing?order=${result.order.id}`;
            }
        } catch (error) {
            toast.error((error as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const applyCode = async () => {
        if (!code.trim()) return;
        setBusy(true);
        try {
            const result = await api<{ message: string }>(
                'POST',
                '/plus/billing/promo',
                { code: code.trim(), product: request.product },
            );
            toast.success(result.message);
            setCode('');
            await load();
            router.reload({ only: ['auth'] });
        } catch (error) {
            toast.error((error as Error).message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal
            title={title}
            subtitle={
                quote && quote.amount > 0
                    ? 'plata by mono · Visa / Mastercard'
                    : undefined
            }
            onClose={onClose}
        >
            {done ? (
                <div className="flex flex-col items-center gap-3 py-6 text-center">
                    <CheckCircle2 className="size-12 text-emerald-500" />
                    <p className="font-display text-xl font-bold text-(--gc-text)">
                        {tr('Готово!')}
                    </p>
                    <p className="max-w-xs text-sm text-(--gc-text-2)">
                        {tr('Оплату зараховано, усе вже ввімкнено.')}
                    </p>
                    <button
                        type="button"
                        className={cn(primary, 'mt-2')}
                        onClick={onClose}
                    >
                        {tr('Чудово')}
                    </button>
                </div>
            ) : !quote ? (
                <div className="space-y-4">
                    <TextSkeleton
                        lines={3}
                        className="gc-solid-2 rounded-2xl p-4"
                    />
                    <Sk className="h-11 w-full rounded-xl" />
                </div>
            ) : (
                <div className="space-y-4">
                    <dl className="gc-solid-2 space-y-2 rounded-2xl p-4 text-sm">
                        <div className="flex justify-between gap-3">
                            <dt className="text-(--gc-text-2)">{tr('Ціна')}</dt>
                            <dd className="text-(--gc-text) tabular-nums">
                                {product?.old_price &&
                                    product.old_price > product.price && (
                                        <s className="mr-2 text-(--gc-text-2)">
                                            {money(product.old_price * 100)}
                                        </s>
                                    )}
                                {money(quote.price)}
                            </dd>
                        </div>
                        {quote.discount > 0 && (
                            <div className="flex justify-between gap-3">
                                <dt className="text-(--gc-text-2)">
                                    {tr('Знижка за промокодом')}
                                </dt>
                                <dd className="text-(--gc-text) tabular-nums">
                                    −{money(quote.discount)}
                                </dd>
                            </div>
                        )}
                        {quote.credit > 0 && (
                            <div className="flex justify-between gap-3">
                                <dt className="text-(--gc-text-2)">
                                    {tr('Залишок балансу')}
                                </dt>
                                <dd className="text-(--gc-text) tabular-nums">
                                    −{money(quote.credit)}
                                </dd>
                            </div>
                        )}
                        <div className="flex justify-between gap-3 pt-2">
                            <dt className="font-medium text-(--gc-text)">
                                {tr('До сплати')}
                            </dt>
                            <dd className="font-display text-lg font-bold text-(--gc-text) tabular-nums">
                                {money(quote.amount)}
                            </dd>
                        </div>
                    </dl>

                    {quote.promo && (
                        <p className="flex items-center gap-2 text-xs text-(--gc-text)/80">
                            <Tag className="size-3.5" /> {quote.promo}
                        </p>
                    )}

                    <div className="flex gap-2">
                        <input
                            value={code}
                            onChange={(e) =>
                                setCode(e.target.value.toUpperCase())
                            }
                            placeholder={tr('Промокод')}
                            maxLength={32}
                            className="gc-solid-2 h-11 min-w-0 flex-1 rounded-xl px-3 text-sm text-(--gc-text) uppercase placeholder:text-(--gc-text-2) placeholder:normal-case focus:outline-none"
                        />
                        <button
                            type="button"
                            className={secondary}
                            disabled={busy || !code.trim()}
                            onClick={applyCode}
                        >
                            {tr('Застосувати')}
                        </button>
                    </div>

                    {renewable && (
                        <label className="flex cursor-pointer items-start gap-3 rounded-2xl p-3.5">
                            <input
                                type="checkbox"
                                checked={renew}
                                onChange={(e) => setRenew(e.target.checked)}
                                className="mt-0.5 size-4 accent-primary"
                            />
                            <span className="text-sm">
                                <span className="font-medium text-(--gc-text)">
                                    {tr('Автопродовження')}
                                </span>
                                <span className="mt-0.5 block text-xs text-(--gc-text-2)">
                                    {tr(
                                        'Перед кінцем періоду оплата спишеться зі збереженої картки. Вимкнути можна будь-коли в GameCon+ → Оплата.',
                                    )}
                                </span>
                            </span>
                        </label>
                    )}
                    {renewable &&
                        renew &&
                        billing.save_card &&
                        quote.amount > 0 && (
                            <label className="flex cursor-pointer items-center gap-3 px-1 text-xs text-(--gc-text-2)">
                                <input
                                    type="checkbox"
                                    checked={saveCard}
                                    onChange={(e) =>
                                        setSaveCard(e.target.checked)
                                    }
                                    className="size-4 accent-primary"
                                />
                                {tr(
                                    'Зберегти картку для автопродовження (номер картки ми не бачимо й не зберігаємо)',
                                )}
                            </label>
                        )}

                    {quote.amount > 0 && (
                        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-(--gc-l2) p-3.5">
                            <input
                                type="checkbox"
                                checked={consent}
                                onChange={(e) => setConsent(e.target.checked)}
                                className="mt-0.5 size-4 shrink-0 accent-primary"
                            />
                            <span className="text-xs leading-relaxed text-(--gc-text-2)">
                                {renewable
                                    ? tr(
                                          'Прошу почати надання послуги одразу. Розумію, що підписку можна повернути лише протягом 24 годин від оплати, а після цього — тільки вимкнути продовження.',
                                      )
                                    : tr(
                                          'Прошу почати надання послуги одразу й розумію, що після цього втрачаю право на відмову від договору: кошти за цю послугу не повертаються.',
                                      )}
                            </span>
                        </label>
                    )}

                    {!quote.available && quote.amount > 0 ? (
                        <p className="rounded-2xl bg-amber-500/10 p-3 text-sm text-(--gc-text)">
                            {tr(
                                'Оплата карткою тимчасово недоступна. Спробуйте пізніше.',
                            )}
                        </p>
                    ) : (
                        <div className="space-y-2">
                            <button
                                type="button"
                                className={cn(primary, 'w-full')}
                                disabled={
                                    busy || (quote.amount > 0 && !consent)
                                }
                                onClick={pay}
                            >
                                {busy && (
                                    <Loader2 className="size-4 animate-spin" />
                                )}
                                {action}
                            </button>
                            {billing.google_pay && quote.amount > 0 && (
                                <GooglePayButton
                                    config={billing.google_pay}
                                    amount={quote.amount}
                                    disabled={busy || !consent}
                                    onToken={googlePay}
                                />
                            )}
                        </div>
                    )}

                    <p className="flex items-start gap-2 text-[11px] leading-relaxed text-(--gc-text-2)">
                        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                            {tr(
                                'Підтверджуючи замовлення, ви приймаєте публічну оферту. Повернення — лише підписки протягом 24 годин; подвійне списання чи збій повертаємо завжди.',
                            )}{' '}
                            <a
                                href="/terms"
                                target="_blank"
                                rel="noreferrer"
                                className="underline hover:text-(--gc-text)"
                            >
                                {tr('Оферта')}
                            </a>
                            {' · '}
                            <a
                                href="/refund-policy"
                                target="_blank"
                                rel="noreferrer"
                                className="underline hover:text-(--gc-text)"
                            >
                                {tr('Повернення коштів')}
                            </a>
                        </span>
                    </p>
                </div>
            )}
        </Modal>
    );
}
