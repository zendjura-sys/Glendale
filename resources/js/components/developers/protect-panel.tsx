import { Link, router, usePage } from '@inertiajs/react';
import { Download, FileKey2, Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { GcIdShield } from '@/components/gc/gc-id';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type ProtectInfo = {
    seal_webhooks: boolean;
    certificates: {
        id: number;
        serial: string;
        level: string;
        key_bits: number;
        fingerprint: string;
        not_after: string;
        status: 'good' | 'revoked' | 'expired';
        revoke_reason: string | null;
    }[];
};

type Level = {
    key: string;
    label: string;
    days: number;
    bits: number;
    needs: string;
    missing: string | null;
};

const STATUS: Record<ProtectInfo['certificates'][number]['status'], string> = {
    good: 'Чинний',
    revoked: 'Відкликано',
    expired: 'Прострочено',
};

/**
 * GC ID Protect Certification у застосунку: CSR → сертифікат потрібного рівня захисту,
 * завантаження з ланцюгом, відкликання й шифрування даних у вебхуках.
 */
export function ProtectPanel({
    appId,
    clientId,
    protect,
}: {
    appId: number;
    clientId: string;
    protect: ProtectInfo;
}) {
    const page = usePage<{ protect?: { ready: boolean; levels: Level[] } }>();
    const ca = page.props.protect;
    const levels = ca?.levels ?? [];
    const [level, setLevel] = useState(
        () => levels.find((l) => !l.missing)?.key ?? 'basic',
    );
    const [csr, setCsr] = useState('');
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const picked = levels.find((l) => l.key === level);
    const active = protect.certificates.some((c) => c.status === 'good');

    const issue = () =>
        router.post(
            `/developers/apps/${appId}/protect`,
            { level, csr },
            {
                preserveScroll: true,
                onStart: () => setBusy(true),
                onFinish: () => setBusy(false),
                onError: (e) => setErrors(e),
                onSuccess: () => {
                    setCsr('');
                    setErrors({});
                },
            },
        );
    const revoke = (id: number, serial: string) => {
        if (
            window.confirm(
                tr(
                    'Відкликати сертифікат {serial}? Дані, зашифровані ним, ви ще зможете розшифрувати, але нові вже не прийдуть.',
                    { serial },
                ),
            )
        )
            router.post(
                `/developers/apps/${appId}/protect/${id}/revoke`,
                {},
                { preserveScroll: true },
            );
    };

    return (
        <section className="space-y-3 rounded-2xl bg-white/[0.03] p-3">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <GcIdShield className="h-9" />
                    <div>
                        <h3 className="text-sm font-semibold text-white">
                            GC ID Protect Certification
                        </h3>
                        <p className="text-xs text-white/50">
                            {tr(
                                'Сертифікат застосунку: GameCon шифрує ним дані людей для вас, а ви перевіряєте підпис GameCon.',
                            )}
                        </p>
                    </div>
                </div>
                <Link
                    href="/gcid-protect"
                    className="text-xs text-sky-400 hover:underline"
                >
                    {tr('Як це працює')}
                </Link>
            </header>

            {!ca?.ready ? (
                <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {tr(
                        'Центр сертифікації ще запускається — випуск сертифікатів з’явиться найближчим часом.',
                    )}
                </p>
            ) : (
                <div className="space-y-2 rounded-xl bg-black/20 p-3">
                    <div
                        className="grid gap-1.5 sm:grid-cols-3"
                        role="radiogroup"
                        aria-label={tr('Рівень захисту')}
                    >
                        {levels.map((l) => (
                            <button
                                key={l.key}
                                type="button"
                                role="radio"
                                aria-checked={level === l.key}
                                onClick={() => setLevel(l.key)}
                                className={cn(
                                    'rounded-xl px-3 py-2 text-left ring-1 transition',
                                    level === l.key
                                        ? 'bg-primary/15 ring-primary/60'
                                        : 'ring-white/10 hover:bg-white/[0.04]',
                                )}
                            >
                                <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                                    <ShieldCheck className="size-3.5 text-primary" />
                                    {tr(l.label)}
                                </span>
                                <span className="block text-[11px] text-white/50">
                                    {tr('RSA від {bits} біт · {days} днів', {
                                        bits: l.bits,
                                        days: l.days,
                                    })}
                                </span>
                                <span
                                    className={cn(
                                        'block text-[11px]',
                                        l.missing
                                            ? 'text-amber-300'
                                            : 'text-white/40',
                                    )}
                                >
                                    {l.missing ? tr(l.missing) : tr(l.needs)}
                                </span>
                            </button>
                        ))}
                    </div>
                    <label className="grid gap-1 text-xs text-white/60">
                        {tr('Запит на сертифікат (CSR, PEM)')}
                        <textarea
                            data-plain
                            value={csr}
                            rows={4}
                            spellCheck={false}
                            onChange={(e) => setCsr(e.target.value)}
                            placeholder="-----BEGIN CERTIFICATE REQUEST-----"
                            className="resize-y rounded-xl bg-black/30 px-3 py-2 font-mono text-[11px] text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                        />
                    </label>
                    <p className="text-[11px] text-white/45">
                        {tr(
                            'Приватний ключ створіть у себе — він ніколи не потрапляє на GameCon:',
                        )}
                        <code className="mt-1 block overflow-x-auto rounded-lg bg-black/40 px-2 py-1.5 font-mono text-[11px] whitespace-pre text-white/75">
                            {`openssl req -new -newkey rsa:${picked?.bits ?? 2048} -nodes -keyout app.key -subj "/CN=${clientId}" -out app.csr`}
                        </code>
                    </p>
                    {(errors.csr || errors.level) && (
                        <p className="text-xs text-red-300">
                            {errors.level ?? errors.csr}
                        </p>
                    )}
                    <button
                        type="button"
                        disabled={
                            busy ||
                            csr.trim() === '' ||
                            Boolean(picked?.missing)
                        }
                        onClick={issue}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                        <FileKey2 className="size-4" />
                        {tr('Випустити сертифікат')}
                    </button>
                </div>
            )}

            {protect.certificates.length > 0 && (
                <ul className="divide-y divide-white/[0.06]">
                    {protect.certificates.map((c) => (
                        <li
                            key={c.id}
                            className="flex flex-wrap items-center gap-2 py-2 text-xs"
                        >
                            <span className="font-mono text-white/80">
                                {c.serial}
                            </span>
                            <span className="text-white/50">
                                {tr(
                                    levels.find((l) => l.key === c.level)
                                        ?.label ?? c.level,
                                )}{' '}
                                · RSA {c.key_bits} ·{' '}
                                {tr('до {date}', {
                                    date: formatDate(c.not_after),
                                })}
                            </span>
                            <span
                                className={cn(
                                    'rounded-full px-2 py-0.5',
                                    c.status === 'good'
                                        ? 'bg-emerald-500/15 text-emerald-300'
                                        : 'bg-red-500/15 text-red-300',
                                )}
                                title={c.revoke_reason ?? undefined}
                            >
                                {tr(STATUS[c.status])}
                            </span>
                            <span className="ml-auto flex gap-1">
                                <a
                                    href={`/developers/apps/${appId}/protect/${c.id}?chain=1`}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-white/70 hover:bg-white/[0.06]"
                                >
                                    <Download className="size-3.5" />
                                    {tr('З ланцюгом')}
                                </a>
                                {c.status === 'good' && (
                                    <button
                                        type="button"
                                        onClick={() => revoke(c.id, c.serial)}
                                        className="rounded-lg px-2 py-1 text-red-300 hover:bg-red-500/10"
                                    >
                                        {tr('Відкликати')}
                                    </button>
                                )}
                            </span>
                        </li>
                    ))}
                </ul>
            )}

            <label
                className={cn(
                    'flex items-center gap-2 text-xs text-white/75',
                    !active && 'opacity-50',
                )}
            >
                <input
                    type="checkbox"
                    className="size-4 accent-(--primary)"
                    disabled={!active}
                    checked={protect.seal_webhooks}
                    onChange={(e) =>
                        router.put(
                            `/developers/apps/${appId}/protect/seal`,
                            { on: e.target.checked },
                            { preserveScroll: true },
                        )
                    }
                />
                <Lock className="size-3.5 text-primary" />
                {tr(
                    'Шифрувати дані у вебхуках (поле sealed, JWE RSA-OAEP + A256GCM)',
                )}
            </label>
        </section>
    );
}
