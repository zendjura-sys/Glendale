import { Head, usePage } from '@inertiajs/react';
import { Check, ExternalLink, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { GcIdLogo } from '@/components/gc/gc-id';
import { UserAvatar } from '@/components/gc/user-avatar';
import { tr } from '@/lib/i18n';

type Props = {
    name: string;
    icon: ReactNode;
    details: ReactNode;
    scopes: { key: string; label: string }[];
    notice: string;
    website?: string | null;
    busy: boolean;
    onDecision: (approve: boolean) => void;
};

export function GcIdConsent({
    name,
    icon,
    details,
    scopes,
    notice,
    website,
    busy,
    onDecision,
}: Props) {
    const { auth } = usePage().props;
    return (
        <>
            <Head title={tr('Увійти через GC ID')} />
            <div className="mx-auto max-w-md py-4">
                <section className="gc-solid space-y-3.5 rounded-2xl p-6 wrap-anywhere">
                    <div className="flex justify-center">
                        <GcIdLogo size="sm" />
                    </div>
                    <div className="flex items-center justify-center gap-3">
                        {icon}
                        <span className="text-(color:--gc-text-secondary)">
                            ⇄
                        </span>
                        <UserAvatar user={auth.user} size="lg" />
                    </div>
                    <div className="text-center">
                        <h1 className="font-display text-xl font-bold text-(color:--gc-text-primary)">
                            {tr('{app} просить доступ', { app: name })}
                        </h1>
                        {details}
                    </div>
                    <ul className="space-y-2">
                        {scopes.map((scope) => (
                            <li
                                key={scope.key}
                                className="gc-solid-2 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm text-(color:--gc-text-primary)"
                            >
                                <Check className="size-4 shrink-0 text-emerald-300" />
                                {scope.label}
                            </li>
                        ))}
                    </ul>
                    <p className="flex gap-2 text-xs leading-relaxed text-(color:--gc-text-secondary)">
                        <ShieldCheck className="size-4 shrink-0 text-(color:--gc-text-secondary)" />
                        {notice}
                    </p>
                    {website && (
                        <a
                            href={website}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-center gap-1 text-xs text-primary hover:underline"
                        >
                            {website}
                            <ExternalLink className="size-3" />
                        </a>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDecision(false)}
                            className="gc-solid-2 h-11 rounded-xl text-sm font-medium text-(color:--gc-text-primary) transition hover:bg-foreground/10 disabled:opacity-50"
                        >
                            {tr('Відмовити')}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDecision(true)}
                            className="btn-glow h-11 rounded-xl text-sm font-semibold disabled:opacity-50"
                        >
                            {tr('Дозволити')}
                        </button>
                    </div>
                    <p className="text-center text-xs text-(color:--gc-text-secondary)">
                        {tr('Ви увійшли як {name}', { name: auth.user.name })}
                    </p>
                </section>
            </div>
        </>
    );
}
