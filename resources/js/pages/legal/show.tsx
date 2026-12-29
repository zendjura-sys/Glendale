import { tr } from '@/lib/i18n';
import { Link } from '@inertiajs/react';
import {
    Languages,
    ChevronDown,
    ListTree,
    ArrowUp,
    CalendarDays,
} from 'lucide-react';
import { LegalShell } from '@/components/legal/legal-shell';
import type { LegalLabels } from '@/components/legal/legal-shell';

type Props = {
    document: keyof typeof PATHS;
    sections: { id: string; label: string; level: 2 | 3 }[];
    title: string;
    html: string;
    locale: string;
    is_master: boolean;
    /** Мова майстер-версії (українська). */
    master: string;
    updated: string;
    labels: LegalLabels;
    translations: { code: string; name: string }[];
};

const PATHS = {
    terms: '/terms',
    privacy: '/privacy',
    refund: '/refund-policy',
    contacts: '/contacts',
    'child-safety': '/child-safety',
    'account-deletion': '/account-deletion',
} as const;

/**
 * Юридичний документ (Terms / Privacy / Refund). Текст — Blade-шаблон мовою документа
 * (resources/views/legal/{document}/{locale}.blade.php), а шапка — тут:
 * кнопка оригіналу (українська майстер-версія) і застереження, що вона має перевагу.
 */
export default function LegalDocument({
    document,
    title,
    html,
    sections,
    locale,
    is_master,
    master,
    updated,
    labels,
    translations,
}: Props) {
    return (
        <LegalShell
            active={document}
            title={title}
            locale={locale}
            labels={labels}
            languages={translations}
        >
            <article lang={locale} className="gc-solid rounded-2xl p-5 sm:p-9">
                <header className="mb-7 space-y-4">
                    <div className="flex flex-wrap items-start gap-3">
                        <h1 className="min-w-0 flex-auto font-display text-2xl font-bold text-balance text-(--gc-text) sm:text-3xl">
                            {title}
                        </h1>
                        {!is_master && (
                            <Link
                                href={`${PATHS[document]}?lang=${master}`}
                                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                            >
                                <Languages className="size-4" />
                                {labels.view_original}
                            </Link>
                        )}
                    </div>
                    <p className="flex items-center gap-2 text-sm text-(--gc-text-2)">
                        <CalendarDays className="size-4" />
                        {labels.last_updated}{' '}
                        <time dateTime={updated}>{updated}</time>
                    </p>
                    <div className="gc-solid-2 rounded-2xl px-4 py-3 text-xs leading-relaxed text-(--gc-text)">
                        <p lang={master}>{labels.prevail_en}</p>
                        {!is_master && (
                            <p className="mt-1.5 text-(--gc-text-2)">
                                {labels.prevail}
                            </p>
                        )}
                    </div>
                    {sections.length > 2 && (
                        <details className="group gc-solid-2 rounded-2xl">
                            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold text-(--gc-text)">
                                <ListTree className="size-5" />
                                {locale === 'uk'
                                    ? tr('Зміст документа')
                                    : 'Contents'}
                                <ChevronDown className="ml-auto size-4 group-open:rotate-180" />
                            </summary>
                            <ol className="px-4 pb-4 text-sm text-(--gc-text)">
                                {sections.map(({ id, label, level }) => (
                                    <li
                                        key={id}
                                        className={
                                            level === 3
                                                ? 'pl-5 text-(--gc-text-2)'
                                                : undefined
                                        }
                                    >
                                        <a
                                            href={`#${id}`}
                                            className="block py-2 hover:underline"
                                        >
                                            {label}
                                        </a>
                                    </li>
                                ))}
                            </ol>
                        </details>
                    )}
                </header>
                {/* Вміст — наш власний Blade-шаблон, без даних користувачів. */}
                <div
                    className="legal-doc wrap-anywhere [&_h2]:scroll-mt-6 [&_h3]:scroll-mt-6"
                    dangerouslySetInnerHTML={{ __html: html }}
                />
                <a
                    className="gc-solid-2 mt-8 inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-(--gc-text)"
                    href="#main-content"
                >
                    <ArrowUp className="size-4" />
                    {locale === 'uk' ? tr('До початку') : 'Back to top'}
                </a>
            </article>
        </LegalShell>
    );
}
