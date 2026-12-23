import { Link } from '@inertiajs/react';
import { Clapperboard, Headphones, Loader2, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState } from '@/components/gc/widget';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

export type RecordingCard = {
    id: number;
    kind: 'livecast' | 'show';
    source_id: number;
    title: string;
    audio_only: boolean;
    status: 'pending' | 'recording' | 'ready' | 'failed';
    error: string | null;
    duration: number | null;
    size: number | null;
    views: number;
    created_at: string | null;
    ended_at: string | null;
    url: string;
    mine: boolean;
    host: UserCard | null;
};

/** 3725 → «1:02:05», 75 → «1:15». */
export function clock(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');

    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

const STATUS: Record<RecordingCard['status'], string> = {
    pending: tr('Чекає ефіру'),
    recording: tr('Пишеться'),
    ready: '',
    failed: 'Не вдалося',
};

/**
 * Записи ефірів: розділу (kind) або ведучого (user). Порожньо й `hideEmpty` — нічого не малює
 * (у профілі блок з’являється лише тоді, коли записи є).
 */
export function RecordingsList({
    kind,
    user,
    hideEmpty = false,
    title,
}: {
    kind?: 'livecast' | 'show';
    user?: number;
    hideEmpty?: boolean;
    title?: string;
}) {
    const [items, setItems] = useState<RecordingCard[] | null>(null);

    useEffect(() => {
        const query = new URLSearchParams();
        if (kind) query.set('kind', kind);
        if (user) query.set('user', String(user));
        let alive = true;
        api<{ recordings: RecordingCard[] }>('GET', `/recordings?${query}`)
            .then((r) => alive && setItems(r.recordings))
            .catch(() => alive && setItems([]));

        return () => {
            alive = false;
        };
    }, [kind, user]);

    if (items === null) {
        return hideEmpty ? null : (
            <div className="flex justify-center py-10 text-white/50">
                <Loader2
                    className="size-5 animate-spin"
                    aria-label={tr('Завантаження')}
                />
            </div>
        );
    }
    if (items.length === 0) {
        return hideEmpty ? null : (
            <EmptyState
                icon={Clapperboard}
                title={tr('Записів поки немає')}
                text={tr(
                    'Ведучі вмикають «Записувати ефір» на старті — записи з’являться тут після завершення.',
                )}
            />
        );
    }

    return (
        <section className="space-y-2">
            {title && (
                <h2 className="text-sm font-semibold text-white/70">{title}</h2>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
                {items.map((r) => (
                    <RecordingTile key={r.id} recording={r} />
                ))}
            </div>
        </section>
    );
}

function RecordingTile({ recording: r }: { recording: RecordingCard }) {
    const Icon = r.audio_only ? Headphones : Play;
    const ready = r.status === 'ready';

    return (
        <Link
            href={r.url}
            className={cn(
                'gc-solid flex gap-3 rounded-2xl p-3 transition hover:bg-white/[0.04]',
                !ready && 'opacity-70',
            )}
        >
            <span className="relative grid size-14 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                <Icon className="size-6" />
                {r.duration !== null && (
                    <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-white tabular-nums">
                        {clock(r.duration)}
                    </span>
                )}
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-xs text-white/50">
                    <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white/80">
                        {r.kind === 'show' ? 'GameCast' : 'LiveCast'}
                    </span>
                    {STATUS[r.status] !== '' && (
                        <span
                            className={
                                r.status === 'failed'
                                    ? 'text-rose-400'
                                    : 'text-amber-300'
                            }
                        >
                            {tr(STATUS[r.status])}
                        </span>
                    )}
                    {r.created_at && <span>{timeAgo(r.created_at)}</span>}
                </span>
                <span className="mt-1 block truncate font-semibold text-white">
                    {r.title}
                </span>
                <span className="block truncate text-xs text-white/45">
                    {r.host?.name}
                    {ready && ` · ${tr('{n} переглядів', { n: r.views })}`}
                </span>
            </span>
        </Link>
    );
}

/** Живий блок лобі: свіжі записи ефірів (до трьох). */
export function LobbyRecordings({ items }: { items: RecordingCard[] }) {
    return (
        <div className="space-y-2">
            <p className="text-sm font-semibold text-white">
                {tr('Нові записи ефірів')}
            </p>
            <ul className="space-y-1.5">
                {items.map((r) => {
                    const Icon = r.audio_only ? Headphones : Play;

                    return (
                        <li key={r.id}>
                            <Link
                                href={r.url}
                                className="flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-white/[0.05]"
                            >
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                                    <Icon className="size-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm text-white">
                                        {r.title}
                                    </span>
                                    <span className="block truncate text-xs text-white/45">
                                        {r.host?.name}
                                        {r.duration !== null &&
                                            ` · ${clock(r.duration)}`}
                                    </span>
                                </span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/** Перемикач «Ефіри · Записи» над розділом LiveCast / GameCast. */
export function LiveTabs<T extends string = 'live' | 'recordings'>({
    value,
    onChange,
    recordings = true,
    plus,
}: {
    value: T;
    onChange: (v: T) => void;
    recordings?: boolean;
    /** Вкладка платного пакета розділу, напр. «Студія+». */
    plus?: string;
}) {
    const tabs = [
        ['live', tr('Ефіри')],
        ...(recordings ? [['recordings', tr('Записи')]] : []),
        ...(plus ? [['plus', plus]] : []),
    ] as [T, string][];
    return (
        <div role="tablist" className="gc-solid-2 inline-flex rounded-xl p-1">
            {tabs.map(([key, label]) => (
                <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={value === key}
                    onClick={() => onChange(key)}
                    className={cn(
                        'h-9 rounded-lg px-4 text-sm',
                        value === key
                            ? 'bg-primary text-white'
                            : 'text-white/60',
                    )}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}
