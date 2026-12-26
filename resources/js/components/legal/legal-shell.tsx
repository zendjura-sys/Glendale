import { Head, Link, router } from '@inertiajs/react';
import {
    Globe2,
    FileText,
    ShieldCheck,
    ReceiptText,
    CreditCard,
    Mail,
    HeartHandshake,
    UserX,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { SiteBackground } from '@/components/backgrounds/site-background';
import { Logo } from '@/components/gc/logo';
import { SiteFooter } from '@/components/gc/site-footer';

export type LegalLabels = {
    terms: string;
    privacy: string;
    refund: string;
    pricing: string;
    contacts: string;
    child_safety: string;
    account_deletion: string;
    view_original: string;
    prevail: string;
    prevail_en: string;
    last_updated: string;
    language: string;
    rights: string;
};

/**
 * Оболонка юридичних сторінок і тарифів: відкрита без входу, з логотипом, перемикачем мови й футером.
 */
export function LegalShell({
    title,
    active,
    locale,
    labels,
    languages,
    children,
}: {
    active:
        | 'terms'
        | 'privacy'
        | 'refund'
        | 'contacts'
        | 'child-safety'
        | 'account-deletion'
        | 'pricing';
    title: string;
    locale: string;
    labels: LegalLabels;
    languages?: { code: string; name: string }[];
    children: ReactNode;
}) {
    const links = [
        ['terms', 'terms', labels.terms, FileText],
        ['privacy', 'privacy', labels.privacy, ShieldCheck],
        ['refund', 'refund-policy', labels.refund, ReceiptText],
        ['pricing', 'pricing', labels.pricing, CreditCard],
        ['child-safety', 'child-safety', labels.child_safety, HeartHandshake],
        [
            'account-deletion',
            'account-deletion',
            labels.account_deletion,
            UserX,
        ],
        ['contacts', 'contacts', labels.contacts, Mail],
    ] as const;
    return (
        <>
            <Head title={title}>
                <meta name="robots" content="index,follow" />
            </Head>
            <SiteBackground />
            <div className="relative mx-auto min-h-dvh max-w-6xl px-4 pt-6 pb-4 sm:pt-10">
                <header className="mb-6 flex items-center gap-3">
                    <Link href="/" aria-label="GameCon">
                        <Logo className="[&_.font-brand]:text-(--gc-text)" />
                    </Link>
                    {languages && languages.length > 1 && (
                        <label className="ml-auto flex items-center gap-2 text-xs text-(--gc-text-2)">
                            <Globe2 className="size-4" />
                            <span className="sr-only">{labels.language}</span>
                            <select
                                value={locale}
                                onChange={(event) =>
                                    router.get(
                                        window.location.pathname,
                                        { lang: event.target.value },
                                        { preserveScroll: false },
                                    )
                                }
                                className="gc-solid h-9 rounded-lg px-2 text-sm text-(--gc-text)"
                            >
                                {languages.map((l) => (
                                    <option key={l.code} value={l.code}>
                                        {l.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                </header>
                <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-6">
                    <nav
                        aria-label={locale === 'uk' ? 'Документи' : 'Documents'}
                        className="gc-solid grid min-w-0 grid-cols-2 gap-1 rounded-2xl p-2 text-sm sm:grid-cols-3 lg:sticky lg:top-5 lg:grid-cols-1"
                    >
                        {links.map(([key, path, label, Icon]) => (
                            <Link
                                key={key}
                                href={`/${path}?lang=${locale}`}
                                aria-current={
                                    active === key ? 'page' : undefined
                                }
                                className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-2 py-2 text-xs font-medium text-(--gc-text-2) hover:bg-(--gc-l2) aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground sm:gap-3 sm:px-3 sm:py-3 sm:text-sm"
                            >
                                <Icon
                                    className="size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span className="wrap-anywhere">
                                    {key === 'terms'
                                        ? locale === 'uk'
                                            ? 'Публічна оферта'
                                            : 'Public offer'
                                        : label}
                                </span>
                            </Link>
                        ))}
                    </nav>
                    <main
                        className="min-w-0 outline-none"
                        id="main-content"
                        tabIndex={-1}
                    >
                        {children}
                    </main>
                </div>
                <SiteFooter
                    lang={locale}
                    labels={{
                        terms: labels.terms,
                        privacy: labels.privacy,
                        refund: labels.refund,
                        pricing: labels.pricing,
                        contacts: labels.contacts,
                        rights: labels.rights,
                    }}
                />
            </div>
        </>
    );
}
