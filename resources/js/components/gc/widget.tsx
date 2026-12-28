import { Link } from '@inertiajs/react';
import { Group, Header } from '@vkontakte/vkui';
import type { PropsWithChildren, ReactNode } from 'react';
import { tr } from '@/lib/i18n';

type Props = PropsWithChildren<{
    title: string;
    href?: string;
    action?: ReactNode;
    className?: string;
}>;

/** Блок бічної колонки чи сторінки — Group з VKUI: заголовок Header («Усі» праворуч) і вміст. */
export function Widget({ title, href, action, className, children }: Props) {
    const group = (
        <Group
            mode="card"
            separator="hide"
            className="gc-vk-group"
            header={
                <Header
                    size="m"
                    after={
                        action ??
                        (href && (
                            <Link
                                href={href}
                                className="text-[13px] text-[var(--vkui--color_text_accent)] hover:underline"
                            >
                                {tr('Усі')}
                            </Link>
                        ))
                    }
                >
                    {title}
                </Header>
            }
        >
            <div className="px-3 pb-3 sm:px-3.5 sm:pb-3.5">{children}</div>
        </Group>
    );

    // Відступи з className — на обгортці: власні поля Group скинуто (.gc-vk-group), і блоки злипалися б.
    return className ? <div className={className}>{group}</div> : group;
}

export function WidgetSkeleton({ rows = 3 }: { rows?: number }) {
    return (
        <div className="space-y-3 px-1">
            {Array.from({ length: rows }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                    <span className="skeleton size-11 rounded-full" />
                    <span className="flex-1 space-y-2">
                        <span className="skeleton block h-3 w-2/3 rounded" />
                        <span className="skeleton block h-3 w-1/3 rounded" />
                    </span>
                </div>
            ))}
        </div>
    );
}

/** Порожній стан: назва, одне речення й дія — одним спокійним рядком, без значка й великої порожнечі. */
export function EmptyState({
    title,
    text,
    action,
    link,
}: {
    title: string;
    text?: string;
    action?: ReactNode;
    /** Куди піти, щоб тут щось з’явилося. */
    link?: { href: string; label: string };
}) {
    return (
        <div className="gc-solid flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl p-4 text-left sm:p-5">
            <div className="max-w-prose min-w-0">
                <p className="font-semibold text-(--gc-text)">{title}</p>
                {text && (
                    <p className="mt-1 text-sm text-pretty text-(--gc-text-2)">
                        {text}
                    </p>
                )}
            </div>
            {action ??
                (link && (
                    <Link
                        href={link.href}
                        className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                        {link.label}
                    </Link>
                ))}
        </div>
    );
}
