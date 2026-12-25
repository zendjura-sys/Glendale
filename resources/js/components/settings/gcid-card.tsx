import { Link } from '@inertiajs/react';
import {
    CircleHelp,
    BadgeCheck,
    Check,
    Copy,
    KeyRound,
    Mail,
    ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { DiscordIcon, GoogleIcon } from '@/components/auth/brand-icons';
import { GcIdLogo } from '@/components/gc/gc-id';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type GcIdSummary = {
    id: string;
    username: string;
    email: string;
    email_verified: boolean;
    since: string | null;
    two_factor: boolean;
    methods: {
        provider: 'email' | 'google' | 'discord';
        label: string;
        connected: boolean;
        account: string | null;
    }[];
    apps: string[];
};

const ICONS = { email: Mail, google: GoogleIcon, discord: DiscordIcon };

/** GC ID у налаштуваннях акаунта: номер, пошта, способи входу й де діє акаунт. */
export function GcIdCard({ gcid }: { gcid: GcIdSummary }) {
    const [copied, setCopied] = useState(false);

    return (
        <section className="relative overflow-hidden rounded-3xl bg-card p-5 ring-1 ring-border sm:p-6">
            <span
                aria-hidden
                className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-[radial-gradient(circle,rgb(99_102_241/0.22),transparent_65%)]"
            />
            <div className="relative flex flex-wrap items-center gap-3">
                <GcIdLogo size="md" />
                <button
                    type="button"
                    onClick={() => {
                        void navigator.clipboard.writeText(gcid.id);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1600);
                    }}
                    className="ml-auto flex items-center gap-1.5 rounded-full bg-foreground/[0.06] px-3 py-1.5 font-mono text-xs tracking-wider text-muted-foreground hover:text-foreground"
                    aria-label={tr('Скопіювати номер GC ID')}
                >
                    {gcid.id}
                    {copied ? (
                        <Check className="size-3.5 text-primary" />
                    ) : (
                        <Copy className="size-3.5" />
                    )}
                </button>
            </div>
            <p className="relative mt-3 text-sm text-muted-foreground">
                {tr('Один акаунт для всього GameCon: {apps}.', {
                    apps: gcid.apps.map((a) => tr(a)).join(', '),
                })}
                {gcid.since &&
                    ` ${tr('З {date}.', { date: formatDate(gcid.since) }).replace('..', '.')}`}
            </p>

            <div className="relative mt-4 grid gap-2 sm:grid-cols-3">
                {gcid.methods.map((m) => {
                    const Icon = ICONS[m.provider] ?? CircleHelp;
                    return (
                        <div
                            key={m.provider}
                            className={cn(
                                'flex items-center gap-2.5 rounded-2xl px-3 py-2.5 ring-1',
                                m.connected
                                    ? 'bg-primary/[0.07] ring-primary/25'
                                    : 'bg-foreground/[0.03] ring-border',
                            )}
                        >
                            <Icon className="size-4 shrink-0" />
                            <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-medium">
                                    {tr(m.label)}
                                </span>
                                <span className="block truncate text-[11px] text-muted-foreground">
                                    {m.connected
                                        ? (m.account ?? tr('Під’єднано'))
                                        : tr('Не під’єднано')}
                                </span>
                            </span>
                            {m.connected &&
                                m.provider === 'email' &&
                                gcid.email_verified && (
                                    <BadgeCheck
                                        className="size-4 shrink-0 text-primary"
                                        aria-label={tr('Пошту підтверджено')}
                                    />
                                )}
                        </div>
                    );
                })}
            </div>

            <div className="relative mt-4 flex flex-wrap gap-2 text-xs">
                <Link
                    href="#linked"
                    className="rounded-full bg-foreground/[0.06] px-3 py-1.5 hover:bg-foreground/[0.1]"
                >
                    {tr('Google і Discord')}
                </Link>
                <Link
                    href="/settings/security"
                    className="flex items-center gap-1.5 rounded-full bg-foreground/[0.06] px-3 py-1.5 hover:bg-foreground/[0.1]"
                >
                    {gcid.two_factor ? (
                        <ShieldCheck className="size-3.5 text-emerald-500" />
                    ) : (
                        <KeyRound className="size-3.5" />
                    )}
                    {gcid.two_factor
                        ? tr('Двоетапний вхід увімкнено')
                        : tr('Пароль, 2FA й ключі доступу')}
                </Link>
            </div>
        </section>
    );
}
