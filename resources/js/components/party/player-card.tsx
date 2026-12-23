import { Copy, ShieldCheck, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

type PlayerCardData = {
    accounts: {
        platform: string;
        name: string;
        value: string;
        mobile: boolean;
    }[];
    configs: {
        id: number;
        kind: string;
        title: string;
        code: string;
        game: string | null;
    }[];
    reputation: { level: string; label: string; reviews: number } | null;
};

const REP_TONE: Record<string, string> = {
    good: 'bg-emerald-400/10 text-emerald-200',
    ok: 'bg-white/[0.05] text-white/70',
    bad: 'bg-rose-500/10 text-rose-200',
    new: 'bg-white/[0.05] text-white/50',
};

/** Картка гравця на профілі: ID в іграх, конфіги й бінди (копіювання одним дотиком) і підсумок репутації. */
export function PlayerCard({
    username,
    isSelf,
}: {
    username: string;
    isSelf: boolean;
}) {
    const [data, setData] = useState<PlayerCardData | null>(null);
    useEffect(() => {
        void api<PlayerCardData>('GET', `/u/${username}/player-card`)
            .then(setData)
            .catch(() => undefined);
    }, [username]);

    if (
        !data ||
        (data.accounts.length === 0 &&
            data.configs.length === 0 &&
            (data.reputation?.reviews ?? 0) === 0 &&
            !isSelf)
    ) {
        return null;
    }
    const copy = (text: string, configId?: number) =>
        void navigator.clipboard.writeText(text).then(() => {
            toast.success(tr('Скопійовано'));
            if (configId) {
                void api('POST', `/configs/${configId}/copied`).catch(
                    () => undefined,
                );
            }
        });

    return (
        <section className="gc-solid space-y-3 rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-white">
                    {tr('Картка гравця')}
                </h3>
                {data.reputation && data.reputation.reviews > 0 && (
                    <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${REP_TONE[data.reputation.level] ?? REP_TONE.ok}`}
                    >
                        <ShieldCheck className="size-3.5" />
                        {tr(data.reputation.label)}
                    </span>
                )}
            </div>
            {data.accounts.length > 0 && (
                <div className="grid gap-1.5">
                    {data.accounts.map((a) => (
                        <button
                            key={a.platform}
                            type="button"
                            onClick={() => copy(a.value)}
                            className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-left ring-1 ring-white/[0.07] hover:bg-white/[0.08]"
                        >
                            <span className="w-28 shrink-0 truncate text-xs text-white/45">
                                {a.name}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-mono text-sm text-white">
                                {a.value}
                            </span>
                            {a.mobile && !isSelf ? (
                                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-indigo-300">
                                    <UserPlus className="size-3.5" />
                                    {tr('Додайте мене')}
                                </span>
                            ) : (
                                <Copy className="size-3.5 shrink-0 text-white/40" />
                            )}
                        </button>
                    ))}
                </div>
            )}
            {data.configs.length > 0 && (
                <div className="grid gap-1.5">
                    <p className="text-xs font-semibold tracking-wide text-white/40 uppercase">
                        {tr('Конфіги й бінди')}
                    </p>
                    {data.configs.map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            onClick={() => copy(c.code, c.id)}
                            className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-left ring-1 ring-white/[0.07] hover:bg-white/[0.08]"
                        >
                            <span className="min-w-0 flex-1 truncate text-sm text-white">
                                {c.title}
                                {c.game && (
                                    <span className="text-white/40">
                                        {' '}
                                        · {c.game}
                                    </span>
                                )}
                            </span>
                            <Copy className="size-3.5 shrink-0 text-white/40" />
                        </button>
                    ))}
                </div>
            )}
            {isSelf && data.accounts.length === 0 && (
                <a
                    href="/party/hub#ids"
                    className="text-sm font-semibold text-indigo-300"
                >
                    {tr('Додайте свої ID в іграх →')}
                </a>
            )}
        </section>
    );
}
