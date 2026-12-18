import { Head, Link, router } from '@inertiajs/react';
import { FileKey2, Search } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { PageHeader, Pagination } from '@/components/gc/admin';
import { GcIdShield } from '@/components/gc/gc-id';
import { EmptyState } from '@/components/gc/widget';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types';

type Cert = {
    id: number;
    serial: string;
    level: string;
    subject: string;
    app: { id: number; name: string } | null;
    key_bits: number;
    not_after: string;
    status: 'good' | 'revoked' | 'expired';
    revoke_reason: string | null;
};

/** Адмінка → GC ID Protect Certification: стан центру, видані сертифікати, відкликання (у журналі). */
export default function GcIdProtectAdmin({
    ready,
    root_fingerprint,
    service,
    active,
    certificates,
    levels,
    q,
}: {
    ready: boolean;
    root_fingerprint: string | null;
    service: { serial: string; not_after: string } | null;
    active: number;
    certificates: Paginated<Cert>;
    levels: Record<string, string>;
    q: string;
}) {
    const [query, setQuery] = useState(q);
    const search = (e: FormEvent) => {
        e.preventDefault();
        router.get('/admin/gcid-protect', query ? { q: query } : {}, {
            preserveState: true,
        });
    };
    const revoke = (cert: Cert) => {
        const reason = prompt(
            tr('Причина відкликання {serial} (побачить розробник)', {
                serial: cert.serial,
            }),
        );
        if (!reason) return;
        router.post(
            `/admin/gcid-protect/${cert.id}/revoke`,
            { reason },
            { preserveScroll: true },
        );
    };

    return (
        <>
            <Head title="GC ID Protect Certification" />
            <PageHeader
                title="GC ID Protect Certification"
                description={tr(
                    'Центр сертифікації GameCon: сертифікати застосунків розробників і службовий сертифікат вебхуків. Відкликання — у журналі.',
                )}
            />
            <div className="gc-solid mb-4 flex flex-wrap items-center gap-4 rounded-2xl p-4">
                <GcIdShield className="h-12" />
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <p
                        className={cn(
                            'font-semibold',
                            ready ? 'text-emerald-300' : 'text-amber-300',
                        )}
                    >
                        {ready
                            ? tr('Центр сертифікації працює')
                            : tr(
                                  'Центр ще не створено: php artisan gcid-protect:init на сервері',
                              )}
                    </p>
                    {root_fingerprint && (
                        <p className="truncate font-mono text-xs text-white/50">
                            Root SHA-256: {root_fingerprint}
                        </p>
                    )}
                    {service && (
                        <p className="text-xs text-white/50">
                            {tr('Службовий сертифікат {serial} — до {date}', {
                                serial: service.serial,
                                date: formatDate(service.not_after),
                            })}
                        </p>
                    )}
                </div>
                <p className="text-sm text-white/70">
                    {tr('Чинних у застосунків: {n}', { n: active })}
                </p>
            </div>
            <form onSubmit={search} className="relative mb-3">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-white/40" />
                <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={tr('Номер, Client ID чи відбиток')}
                    aria-label={tr('Пошук сертифіката')}
                    className="gc-solid w-full rounded-xl py-2.5 pr-3 pl-9 text-sm text-white outline-none focus:ring-2 focus:ring-primary/50"
                />
            </form>
            {certificates.data.length === 0 ? (
                <EmptyState
                    icon={FileKey2}
                    title={tr('Сертифікатів ще немає')}
                />
            ) : (
                <ul className="gc-solid divide-y divide-white/[0.06] rounded-2xl">
                    {certificates.data.map((c) => (
                        <li
                            key={c.id}
                            className="flex flex-wrap items-center gap-3 p-4 text-sm"
                        >
                            <div className="min-w-0 flex-1">
                                <p className="font-mono text-white">
                                    {c.serial}
                                </p>
                                <p className="text-xs text-white/50">
                                    {c.app ? (
                                        <Link
                                            href="/admin/developer-apps"
                                            className="hover:underline"
                                        >
                                            {c.app.name}
                                        </Link>
                                    ) : (
                                        tr('Службовий GameCon')
                                    )}
                                    {' · '}
                                    {tr(levels[c.level] ?? c.level)} · RSA{' '}
                                    {c.key_bits} ·{' '}
                                    {tr('до {date}', {
                                        date: formatDate(c.not_after),
                                    })}
                                </p>
                                {c.revoke_reason && (
                                    <p className="text-xs text-red-300">
                                        {c.revoke_reason}
                                    </p>
                                )}
                            </div>
                            <span
                                className={cn(
                                    'rounded-full px-2 py-0.5 text-xs',
                                    c.status === 'good'
                                        ? 'bg-emerald-500/15 text-emerald-300'
                                        : 'bg-red-500/15 text-red-300',
                                )}
                            >
                                {c.status === 'good'
                                    ? tr('Чинний')
                                    : c.status === 'revoked'
                                      ? tr('Відкликано')
                                      : tr('Прострочено')}
                            </span>
                            {c.status === 'good' && (
                                <button
                                    type="button"
                                    onClick={() => revoke(c)}
                                    className="rounded-lg px-3 py-1.5 text-sm font-medium text-red-300 hover:bg-red-500/10"
                                >
                                    {tr('Відкликати')}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            <Pagination data={certificates} />
        </>
    );
}
