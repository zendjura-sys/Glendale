import { GcIdShield } from '@/components/gc/gc-id';
import { Link, usePage } from '@inertiajs/react';
import { Download } from 'lucide-react';
import { PaymentBadges } from '@/components/billing/payment-badges';
import { LogoMark } from '@/components/gc/logo';
import { reopenConsent } from '@/lib/consent';
import { useAppLabel } from '@/lib/app-platforms';
import { tr } from '@/lib/i18n';
import type { Line } from '@/lib/lines';
import { cn } from '@/lib/utils';
import { usePlugin } from '@/lib/plugins';

const LINES: Line[] = ['home', 'talk', 'club', 'play', 'media', 'event'];

/** «Публічна оферта (договір про надання…)» → «Публічна оферта»: у футері — коротко, повна назва на сторінці. */
function short(label: string | undefined): string {
    return (label ?? '').replace(/\s*\(.*\)\s*$/, '').trim();
}

/**
 * Наскрізний футер: одна картка зі смугою шести ліній. Бренд і застосунок, посилання
 * («Сервіс», «Документи»), захист і оплата, унизу копірайт. Підписи документів приходять із сервера (lang/{locale}/ui.php).
 */
export function SiteFooter({
    className,
    labels,
    lang,
    compact = false,
}: {
    className?: string;
    /** Усередині сайту — один рядок посилань; повний підвал бачать гості. */
    compact?: boolean;
    /** На юридичних сторінках — підписи мовою документа. */
    labels?: Partial<
        Record<
            'terms' | 'privacy' | 'refund' | 'pricing' | 'contacts' | 'rights',
            string
        >
    >;
    /** Мова документа: посилання ведуть на ту саму мову. */
    lang?: string;
}) {
    const { footer, name, site } = usePage().props;
    const developersOn = usePlugin('developers');
    const appLabel = useAppLabel();
    const t = { ...footer, ...labels };
    const q = lang ? `?lang=${lang}` : '';
    // Короткі підписи (повні назви документів — на самих сторінках).
    const groups: {
        title: string;
        links: {
            href?: string;
            label: string;
            onClick?: () => void;
        }[];
    }[] = [
        {
            title: tr('Сервіс'),
            links: [
                { href: '/help', label: tr('Довідка') },
                { href: `/pricing${q}`, label: short(t.pricing) },
                { href: `/contacts${q}`, label: short(t.contacts) },
                ...(developersOn
                    ? [{ href: '/developers', label: tr('Розробникам') }]
                    : []),
                {
                    href: '/transparency',
                    label: tr('Прозорість'),
                },
            ],
        },
        {
            title: tr('Документи'),
            links: [
                { href: `/terms${q}`, label: tr('Оферта') },
                {
                    href: `/privacy${q}`,
                    label: tr('Конфіденційність'),
                },
                {
                    href: `/refund-policy${q}`,
                    label: tr('Повернення коштів'),
                },
                {
                    href: `/child-safety${q}`,
                    label: tr('Безпека дітей'),
                },
                // Без аналітики обирати нічого: лишаємо пояснення в документі.
                site?.analytics
                    ? { label: tr('Cookie'), onClick: reopenConsent }
                    : { href: `/privacy${q}`, label: tr('Cookie') },
            ],
        },
    ];
    const link =
        'inline-flex min-h-11 items-center text-left text-(--gc-text-2) transition-colors hover:text-(--gc-text) md:min-h-9';

    if (compact) {
        const quiet =
            'inline-flex min-h-9 items-center transition-colors hover:text-(--gc-text)';
        return (
            <footer
                className={cn('gc-site-footer gc-site-footer--line', className)}
            >
                <nav aria-label={tr('Посилання футера')}>
                    <Link href="/app" className={quiet}>
                        {appLabel}
                    </Link>
                    {groups
                        .flatMap((group) => group.links)
                        .map((item) =>
                            item.href ? (
                                <Link
                                    key={item.label}
                                    href={item.href}
                                    className={quiet}
                                >
                                    {item.label}
                                </Link>
                            ) : (
                                <button
                                    key={item.label}
                                    type="button"
                                    onClick={item.onClick}
                                    className={quiet}
                                >
                                    {item.label}
                                </button>
                            ),
                        )}
                </nav>
                <p>
                    © {footer.year} {name || 'GameCon'}
                    {site.release && (
                        <span className="tabular-nums">
                            {' '}
                            · {site.release.version} · {site.release.codename}
                        </span>
                    )}
                </p>
            </footer>
        );
    }

    return (
        <footer className={cn('gc-site-footer', className)}>
            <div className="gc-site-footer__card">
                {/* Шість ліній проєкту: головна, розмови, свої, гра, медіа, події. */}
                <div className="gc-site-footer__lines" aria-hidden>
                    {LINES.map((line) => (
                        <span key={line} data-line={line} />
                    ))}
                </div>
                <div className="gc-site-footer__grid">
                    <div className="gc-site-footer__brand">
                        <Link
                            href="/"
                            className="flex items-center gap-3 text-(--gc-text)"
                        >
                            <LogoMark className="size-11" />
                            <span className="text-xl font-bold tracking-tight">
                                {name || 'GameCon'}
                            </span>
                        </Link>
                        <p className="mt-3 max-w-[30ch] leading-relaxed">
                            {tr('Соцмережа, де свої поруч')}
                        </p>
                        <Link href="/app" className="gc-site-footer__app">
                            <Download className="size-5 shrink-0" aria-hidden />
                            <span>{appLabel}</span>
                        </Link>
                    </div>
                    <nav
                        aria-label={tr('Посилання футера')}
                        className="gc-site-footer__nav"
                    >
                        {groups.map((group) => (
                            <div key={group.title} className="min-w-0">
                                <p className="mb-1.5 text-[15px] font-bold text-(--gc-text)">
                                    {group.title}
                                </p>
                                <ul>
                                    {group.links.map((item) => (
                                        <li key={item.label}>
                                            {item.href ? (
                                                <Link
                                                    href={item.href}
                                                    className={link}
                                                >
                                                    {item.label}
                                                </Link>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={item.onClick}
                                                    className={link}
                                                >
                                                    {item.label}
                                                </button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </nav>
                    <div className="gc-site-footer__trust">
                        {/* Знак захисту: усі входи — через GC ID (2FA, ключі доступу, перевірка входів). */}
                        <Link
                            href="/settings/account"
                            className="gc-site-footer__shield"
                        >
                            <GcIdShield className="h-10" />
                            <span className="leading-snug">
                                <span className="block font-bold text-(--gc-text)">
                                    GC ID Protect
                                </span>
                                <span className="block text-[13px]">
                                    {tr('Один акаунт, захищений вхід')}
                                </span>
                            </span>
                        </Link>
                        <PaymentBadges className="justify-start gap-2 [&>li]:h-9 [&>li]:min-w-13 [&>li]:rounded-lg" />
                    </div>
                </div>
                <div className="gc-site-footer__end">
                    <p>
                        © {footer.year} {name || 'GameCon'}. {t.rights}
                    </p>
                    {site.release && (
                        <p className="tabular-nums">
                            {tr('Версія')} {site.release.version} ·{' '}
                            {site.release.codename}
                        </p>
                    )}
                </div>
            </div>
        </footer>
    );
}
