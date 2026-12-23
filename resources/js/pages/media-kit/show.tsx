import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { Head, Link } from '@inertiajs/react';
import {
    CalendarClock,
    Clapperboard,
    Copy,
    Eye,
    Heart,
    MessageSquare,
    Printer,
    Radio,
    Trophy,
    Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type MediaKitData = {
    user: {
        id: number;
        name: string;
        username: string;
        avatar_url: string | null;
    };
    about: string | null;
    public: boolean;
    url: string;
    audience: {
        friends: number;
        subscribers: number;
        peak_viewers: number;
        avg_viewers_30d: number;
        chatters: number;
    };
    streams: {
        total: number;
        last_30d: number;
        hours: number;
        likes: number;
        messages: number;
        categories: { name: string; streams: number }[];
        recent: {
            id: number;
            title: string;
            category: string | null;
            date: string | null;
            minutes: number;
            peak_viewers: number;
            cover: string | null;
        }[];
    };
    schedule: { title: string; category: string | null; starts_at: string }[];
    moments: {
        total: number;
        likes: number;
        clip_wins: number;
        top: {
            id: number;
            title: string;
            thumbnail: string | null;
            likes: number;
            game: string | null;
            url: string;
        }[];
    } | null;
    generated_at: string;
};

const num = (n: number) => n.toLocaleString('uk-UA');
const date = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleDateString('uk-UA', {
              day: 'numeric',
              month: 'short',
          })
        : '';

function Stat({
    icon,
    label,
    value,
}: {
    icon: ReactNode;
    label: string;
    value: string;
}) {
    return (
        <div className="rounded-2xl bg-card p-4 print:border print:border-neutral-300 print:bg-white">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {icon}
                {label}
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
        </div>
    );
}

/** Медіакит стримера: аудиторія, ефіри й «Моменти» на одній сторінці; ?print=1 — одразу «Зберегти як PDF». */
export default function MediaKitShow({
    kit: initial,
    mine,
    print,
}: {
    kit: MediaKitData;
    mine: boolean;
    print: boolean;
}) {
    const [kit, setKit] = useState(initial);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (print) {
            const t = window.setTimeout(() => window.print(), 600);
            return () => window.clearTimeout(t);
        }
    }, [print]);

    const share = async (value: boolean) => {
        const res = await api<{ kit: MediaKitData }>('PATCH', '/media-kit', {
            public: value,
        });
        setKit(res.kit);
    };

    const copy = async () => {
        await navigator.clipboard.writeText(kit.url).catch(() => undefined);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
    };

    return (
        <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 print:max-w-none print:p-0 print:text-black">
            <Head title={tr('Медіакит · {name}', { name: kit.user.name })} />

            <header className="flex flex-wrap items-center gap-4">
                <UserAvatar user={kit.user} size="xl" showOnline={false} />
                <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                        {tr('Медіакит стримера')}
                    </p>
                    <h1 className="truncate text-2xl font-bold">
                        {kit.user.name}
                    </h1>
                    <Link
                        href={`/${kit.user.username}`}
                        className="text-sm text-muted-foreground hover:underline"
                    >
                        @{kit.user.username} · GameCon
                    </Link>
                </div>
                <div className="flex flex-wrap gap-2 print:hidden">
                    {mine && (
                        <button
                            type="button"
                            onClick={() => void share(!kit.public)}
                            className={cn(
                                'rounded-full px-4 py-2 text-sm font-semibold',
                                kit.public
                                    ? 'bg-primary text-primary-foreground'
                                    : 'bg-card',
                            )}
                        >
                            {kit.public
                                ? tr('Відкрито за посиланням')
                                : tr('Відкрити за посиланням')}
                        </button>
                    )}
                    {kit.public && (
                        <button
                            type="button"
                            onClick={() => void copy()}
                            className="inline-flex items-center gap-1.5 rounded-full bg-card px-4 py-2 text-sm font-semibold"
                        >
                            <Copy className="size-4" />
                            {copied ? tr('Скопійовано') : tr('Посилання')}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-card px-4 py-2 text-sm font-semibold"
                    >
                        <Printer className="size-4" />
                        PDF
                    </button>
                </div>
            </header>

            {kit.about && (
                <p className="max-w-2xl text-sm text-muted-foreground print:text-neutral-700">
                    {formatText(kit.about)}
                </p>
            )}

            <section>
                <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
                    {tr('Аудиторія')}
                </h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Stat
                        icon={<Eye className="size-3.5" />}
                        label={tr('Пік глядачів')}
                        value={num(kit.audience.peak_viewers)}
                    />
                    <Stat
                        icon={<Eye className="size-3.5" />}
                        label={tr('У середньому за 30 днів')}
                        value={num(kit.audience.avg_viewers_30d)}
                    />
                    <Stat
                        icon={<MessageSquare className="size-3.5" />}
                        label={tr('Глядачів у чаті')}
                        value={num(kit.audience.chatters)}
                    />
                    <Stat
                        icon={<Users className="size-3.5" />}
                        label={tr('Друзі й підписники')}
                        value={num(
                            kit.audience.friends + kit.audience.subscribers,
                        )}
                    />
                </div>
            </section>

            <section>
                <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
                    {tr('Ефіри')}
                </h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Stat
                        icon={<Radio className="size-3.5" />}
                        label={tr('Ефірів усього')}
                        value={num(kit.streams.total)}
                    />
                    <Stat
                        icon={<CalendarClock className="size-3.5" />}
                        label={tr('Годин в ефірі')}
                        value={num(kit.streams.hours)}
                    />
                    <Stat
                        icon={<Heart className="size-3.5" />}
                        label={tr('Вподобань')}
                        value={num(kit.streams.likes)}
                    />
                    <Stat
                        icon={<MessageSquare className="size-3.5" />}
                        label={tr('Повідомлень у чаті')}
                        value={num(kit.streams.messages)}
                    />
                </div>
                {kit.streams.categories.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {kit.streams.categories.map((c) => (
                            <span
                                key={c.name}
                                className="rounded-full bg-card px-3 py-1 text-xs font-medium print:border print:border-neutral-300"
                            >
                                {c.name} · {c.streams}
                            </span>
                        ))}
                    </div>
                )}
                {kit.streams.recent.length > 0 && (
                    <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl bg-card print:border print:border-neutral-300 print:bg-white">
                        {kit.streams.recent.map((s) => (
                            <li
                                key={s.id}
                                className="flex items-center gap-3 px-4 py-2.5 text-sm"
                            >
                                <span className="w-14 shrink-0 text-xs text-muted-foreground">
                                    {date(s.date)}
                                </span>
                                <span className="min-w-0 flex-1 truncate font-medium">
                                    {s.title}
                                </span>
                                {s.category && (
                                    <span className="hidden text-xs text-muted-foreground sm:inline">
                                        {s.category}
                                    </span>
                                )}
                                <span className="text-xs text-muted-foreground tabular-nums">
                                    {tr('{m} хв', { m: s.minutes })} ·{' '}
                                    {tr('до {n} глядачів', {
                                        n: s.peak_viewers,
                                    })}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {kit.moments && (
                <section>
                    <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
                        {tr('«Моменти»')}
                    </h2>
                    <div className="grid grid-cols-3 gap-3">
                        <Stat
                            icon={<Clapperboard className="size-3.5" />}
                            label={tr('Кліпів')}
                            value={num(kit.moments.total)}
                        />
                        <Stat
                            icon={<Heart className="size-3.5" />}
                            label={tr('Вподобань')}
                            value={num(kit.moments.likes)}
                        />
                        <Stat
                            icon={<Trophy className="size-3.5" />}
                            label={tr('«Кліп тижня»')}
                            value={num(kit.moments.clip_wins)}
                        />
                    </div>
                    {kit.moments.top.length > 0 && (
                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                            {kit.moments.top.map((m) => (
                                <a
                                    key={m.id}
                                    href={m.url}
                                    className="group overflow-hidden rounded-2xl bg-card print:break-inside-avoid print:border print:border-neutral-300"
                                >
                                    <div className="aspect-video bg-muted">
                                        {m.thumbnail && (
                                            <img
                                                src={thumb(m.thumbnail, 640)}
                                                alt=""
                                                className="size-full object-cover"
                                            />
                                        )}
                                    </div>
                                    <div className="p-2.5">
                                        <p className="truncate text-sm font-medium">
                                            {m.title}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {m.game ? `${m.game} · ` : ''}
                                            {num(m.likes)} ❤
                                        </p>
                                    </div>
                                </a>
                            ))}
                        </div>
                    )}
                </section>
            )}

            {kit.schedule.length > 0 && (
                <section>
                    <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
                        {tr('Найближчі ефіри')}
                    </h2>
                    <ul className="space-y-2">
                        {kit.schedule.map((s) => (
                            <li
                                key={s.starts_at + s.title}
                                className="flex items-center gap-3 rounded-2xl bg-card px-4 py-2.5 text-sm print:border print:border-neutral-300"
                            >
                                <CalendarClock className="size-4 text-primary" />
                                <span className="flex-1 font-medium">
                                    {s.title}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                    {new Date(s.starts_at).toLocaleString(
                                        'uk-UA',
                                        {
                                            day: 'numeric',
                                            month: 'short',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                        },
                                    )}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <footer className="text-xs text-muted-foreground">
                {tr('Дані GameCon на {date}', {
                    date: new Date(kit.generated_at).toLocaleDateString(
                        'uk-UA',
                    ),
                })}{' '}
                · {kit.url}
            </footer>
        </div>
    );
}
