import { ZoneNote } from '@/components/events/zone-note';
import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { Link, router, useForm } from '@inertiajs/react';
import {
    CircleHelp,
    CalendarDays,
    ArrowRight,
    Check,
    Clapperboard,
    Headset,
    Crown,
    Download,
    ExternalLink,
    Gamepad2,
    Server,
    Swords,
    Trash2,
    UsersRound,
    X,
    Ticket,
} from 'lucide-react';
import { kyivHint, localDay, localTime, zoned } from '@/lib/event-time';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type CalendarEvent = {
    key: string;
    kind:
        | 'family'
        | 'clan'
        | 'community'
        | 'server'
        | 'game'
        | 'party'
        | 'cinema';
    id: number;
    title: string;
    type_label: string;
    description: string | null;
    starts_at: string;
    where: { name: string; url: string };
    status: 'going' | 'declined' | 'waitlist' | null;
    ics_url?: string;
    capacity?: number | null;
    going_count: number;
    can_decline: boolean;
    /** Немає — участь керується на сторінці заходу (паті, рейд, зміна…). */
    rsvp_url: string | null;
    host?: string | null;
    is_official?: boolean;
    can_delete?: boolean;
    delete_url?: string;
    all_day?: boolean;
    ends_at?: string | null;
    url?: string | null;
    image?: string | null;
    source?: string | null;
    games?: { name: string; url: string }[];
    /** Кнопка «Нагадати» замість «Цікаво» — для виходів і сезонів. */
    remind?: boolean;
    /** Платна зустріч: замість «Піду» — перехід на сторінку квитка. */
    ticket_price?: number;
    ticket_url?: string | null;
};

const KIND_ICON = {
    family: Crown,
    clan: Swords,
    community: UsersRound,
    server: Server,
    game: Gamepad2,
    party: Headset,
    cinema: Clapperboard,
} as const;

/** Підпис кнопки зовнішнього посилання: трансляція, Discord чи сайт. */
const linkLabel = (url: string) =>
    url.includes('discord.com')
        ? tr('Відкрити в Discord')
        : /twitch\.tv|youtube\.com|youtu\.be/.test(url)
          ? tr('Дивитися трансляцію')
          : tr('Докладніше');

/** Подія з календаря: де, коли, хто йде, «піду / не піду». Дії йдуть у розділи сім’ї, клану, спільноти чи сервера. */
function EventCard({ event }: { event: CalendarEvent }) {
    const Icon = KIND_ICON[event.kind] ?? CircleHelp;
    const game = event.kind === 'game';
    const rsvp = (going: boolean) =>
        event.rsvp_url &&
        router.post(event.rsvp_url, event.kind === 'clan' ? {} : { going }, {
            preserveScroll: true,
        });

    return (
        <article className="gc-solid flex flex-wrap items-start gap-3 rounded-2xl p-3.5 sm:flex-nowrap">
            <div className="gc-solid-2 flex w-[4.5rem] shrink-0 flex-col items-center rounded-xl py-2">
                {event.all_day ? (
                    <span className="text-center text-xs leading-tight font-semibold text-white">
                        {tr('Весь')}
                        <br />
                        {tr('день')}
                    </span>
                ) : (
                    <span className="text-base font-semibold text-white">
                        {localTime(event.starts_at)}
                    </span>
                )}
                {!event.all_day && kyivHint(event.starts_at) && (
                    <span
                        className="text-xs whitespace-nowrap text-white/55"
                        title={tr('За Києвом')}
                    >
                        {tr('Київ')} {kyivHint(event.starts_at)}
                    </span>
                )}
                <Icon className="mt-1 size-4 text-sky-400" />
            </div>
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-white/50">
                    <span className="gc-solid-2 rounded-md px-1.5 py-0.5 text-white/70">
                        {event.type_label}
                    </span>
                    {event.where.name !== event.type_label && (
                        <Link
                            href={event.where.url}
                            className="truncate hover:text-white"
                        >
                            {event.where.name}
                        </Link>
                    )}
                    {event.host && <span>· {event.host}</span>}
                </p>
                <h3 className="mt-1 font-semibold text-white">{event.title}</h3>
                {event.description && (
                    <p className="mt-0.5 line-clamp-2 text-sm text-white/60">
                        {formatText(event.description)}
                    </p>
                )}
                {event.games && event.games.length > 1 && (
                    <p className="mt-1 flex flex-wrap gap-1">
                        {event.games.map((g) => (
                            <Link
                                key={g.url}
                                href={g.url}
                                className="gc-solid-2 rounded-md px-1.5 py-0.5 text-xs text-white/60 hover:text-white"
                            >
                                {g.name}
                            </Link>
                        ))}
                    </p>
                )}
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/45">
                    {(event.rsvp_url || event.going_count > 0) && (
                        <span className="inline-flex items-center gap-1">
                            <UsersRound className="size-3.5" />{' '}
                            {game ? tr('Цікаво') : tr('Іде')}:{' '}
                            {event.going_count}
                        </span>
                    )}
                    {event.url && (
                        <a
                            href={event.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 text-sky-400 hover:text-white"
                        >
                            <ExternalLink className="size-3.5" />
                            {linkLabel(event.url)}
                        </a>
                    )}
                </p>
            </div>
            {event.image && (
                <img
                    src={thumb(event.image, 640)}
                    alt=""
                    loading="lazy"
                    className="gc-solid-2 hidden size-14 shrink-0 rounded-xl object-contain p-1 sm:block"
                />
            )}
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
                {!event.rsvp_url ? (
                    <Link
                        href={event.where.url}
                        className="gc-solid-2 inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-white/75 transition hover:bg-white/10 sm:flex-none"
                    >
                        {tr('Відкрити')} <ArrowRight className="size-4" />
                    </Link>
                ) : event.ticket_url ? (
                    <Link
                        href={event.ticket_url}
                        className={cn(
                            'inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition sm:flex-none',
                            event.status === 'going'
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : 'gc-solid-2 text-white/75 hover:bg-white/10',
                        )}
                    >
                        <Ticket className="size-4" />{' '}
                        {event.status === 'going'
                            ? tr('Мій квиток')
                            : tr('Квиток — {price}', {
                                  price: `${(event.ticket_price ?? 0) / 100} GC`,
                              })}
                    </Link>
                ) : (
                    <button
                        type="button"
                        onClick={() =>
                            rsvp(
                                event.remind || !event.can_decline
                                    ? event.status !== 'going'
                                    : true,
                            )
                        }
                        className={cn(
                            'inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition sm:flex-none',
                            event.status === 'going' ||
                                event.status === 'waitlist'
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : 'gc-solid-2 text-white/75 hover:bg-white/10',
                        )}
                    >
                        <Check className="size-4" />{' '}
                        {event.status === 'waitlist'
                            ? tr('У черзі')
                            : event.remind
                              ? event.status === 'going'
                                  ? tr('Нагадаємо')
                                  : tr('Нагадати')
                              : game
                                ? tr('Цікаво')
                                : tr('Піду')}
                    </button>
                )}
                {event.can_decline && !event.ticket_url && (
                    <button
                        type="button"
                        onClick={() => rsvp(false)}
                        className={cn(
                            'inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm transition sm:flex-none',
                            event.status === 'declined'
                                ? 'bg-red-500/15 text-red-400'
                                : 'gc-solid-2 text-white/55 hover:bg-white/10',
                        )}
                    >
                        <X className="size-4" />{' '}
                        {game ? tr('Не цікаво') : tr('Не піду')}
                    </button>
                )}
                {event.ics_url && (
                    <a
                        href={event.ics_url}
                        className="rounded-lg p-2 text-white/40 hover:text-white"
                        title={tr('Додати в календар телефона')}
                    >
                        <Download className="size-4" />
                        <span className="sr-only">{tr('У календар')}</span>
                    </a>
                )}
                {event.can_delete && (
                    <button
                        type="button"
                        onClick={() =>
                            confirm(tr('Видалити подію?')) &&
                            router.delete(
                                event.delete_url ??
                                    `/events/server/${event.id}`,
                                { preserveScroll: true },
                            )
                        }
                        className="rounded-lg p-2 text-white/35 hover:text-red-400"
                        aria-label={tr('Видалити')}
                    >
                        <Trash2 className="size-4" />
                    </button>
                )}
            </div>
        </article>
    );
}

/** Стрічка подій, згрупована за днями (у часовому поясі глядача). */
export function EventList({ events }: { events: CalendarEvent[] }) {
    const days = new Map<string, CalendarEvent[]>();
    for (const e of events) {
        const day = localDay(e.starts_at);
        days.set(day, [...(days.get(day) ?? []), e]);
    }

    return (
        <div className="space-y-5">
            {[...days.entries()].map(([day, items]) => (
                <section key={day}>
                    <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white/70 first-letter:uppercase">
                        <CalendarDays className="size-4 text-sky-400" /> {day}
                    </h2>
                    <div className="space-y-2">
                        {items.map((e) => (
                            <EventCard key={e.key} event={e} />
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}

/** Нова подія сервера: від сім’ї (керівникам сімей цього сервера) або офіційна (адміністрації). */
export function ServerEventForm({
    serverSlug,
    hosts,
    types,
}: {
    serverSlug: string;
    hosts: { id: number | null; name: string }[];
    types: Record<string, string>;
}) {
    const form = useForm({
        family_id: hosts[0]?.id ?? null,
        type: Object.keys(types)[0] ?? 'event',
        title: '',
        starts_at: '',
        description: '',
        weekly: false,
    });
    const input =
        'input-glass h-10 w-full min-w-0 rounded-xl px-3 text-sm text-white placeholder:text-white/30 focus:outline-none';

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                form.transform((data) => ({
                    ...data,
                    starts_at: zoned(data.starts_at),
                }));
                form.post(`/events/server/${serverSlug}`, {
                    preserveScroll: true,
                    onSuccess: () =>
                        form.reset('title', 'starts_at', 'description'),
                });
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
            <select
                value={form.data.family_id ?? ''}
                onChange={(e) =>
                    form.setData(
                        'family_id',
                        e.target.value === '' ? null : Number(e.target.value),
                    )
                }
                className={input}
                aria-label={tr('Від кого')}
            >
                {hosts.map((h) => (
                    <option key={h.id ?? 'official'} value={h.id ?? ''}>
                        {h.name}
                    </option>
                ))}
            </select>
            <select
                value={form.data.type}
                onChange={(e) => form.setData('type', e.target.value)}
                className={input}
                aria-label={tr('Тип')}
            >
                {Object.entries(types).map(([key, label]) => (
                    <option key={key} value={key}>
                        {label}
                    </option>
                ))}
            </select>
            <input
                value={form.data.title}
                maxLength={120}
                onChange={(e) => form.setData('title', e.target.value)}
                placeholder={tr('Назва: турнір, збір, рейд…')}
                className={input}
            />
            <input
                type="datetime-local"
                value={form.data.starts_at}
                onChange={(e) => form.setData('starts_at', e.target.value)}
                className={input}
                aria-label={tr('Початок')}
            />
            <textarea
                value={form.data.description}
                maxLength={1000}
                rows={2}
                onChange={(e) => form.setData('description', e.target.value)}
                placeholder={tr('Деталі (необов’язково)')}
                className="input-glass w-full rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none sm:col-span-2"
            />
            <label className="flex items-center gap-2 text-sm text-white/70 sm:col-span-2">
                <input
                    type="checkbox"
                    checked={form.data.weekly}
                    onChange={(e) => form.setData('weekly', e.target.checked)}
                />
                {tr('Щотижня')}
            </label>
            <ZoneNote at={form.data.starts_at} />
            {(form.errors.starts_at || form.errors.title) && (
                <p className="text-xs text-red-400 sm:col-span-2">
                    {form.errors.starts_at ?? form.errors.title}
                </p>
            )}
            <button
                type="submit"
                disabled={form.processing}
                className="btn-glow inline-flex h-10 items-center justify-center rounded-xl text-sm font-semibold disabled:opacity-50 sm:col-span-2"
            >
                {tr('Додати подію')}
            </button>
        </form>
    );
}

/** Офіційна подія гри від адміністрації GameCon (турнір, трансляція, оновлення). */
export function GameEventForm({
    gameSlug,
    types,
}: {
    gameSlug: string;
    types: Record<string, string>;
}) {
    const form = useForm({
        type: 'tournament',
        title: '',
        starts_at: '',
        url: '',
        description: '',
    });
    const input =
        'input-glass h-10 w-full min-w-0 rounded-xl px-3 text-sm text-white placeholder:text-white/30 focus:outline-none';

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                form.transform((data) => ({
                    ...data,
                    starts_at: zoned(data.starts_at),
                }));
                form.post(`/events/game/${gameSlug}`, {
                    preserveScroll: true,
                    onSuccess: () =>
                        form.reset('title', 'starts_at', 'url', 'description'),
                });
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
            <input
                value={form.data.title}
                maxLength={160}
                onChange={(e) => form.setData('title', e.target.value)}
                placeholder={tr('Назва події')}
                className={input}
            />
            <select
                value={form.data.type}
                onChange={(e) => form.setData('type', e.target.value)}
                className={input}
                aria-label={tr('Тип')}
            >
                {Object.entries(types)
                    .filter(([key]) => key !== 'release')
                    .map(([key, label]) => (
                        <option key={key} value={key}>
                            {label}
                        </option>
                    ))}
            </select>
            <input
                type="datetime-local"
                value={form.data.starts_at}
                onChange={(e) => form.setData('starts_at', e.target.value)}
                className={input}
                aria-label={tr('Початок')}
            />
            <input
                value={form.data.url}
                onChange={(e) => form.setData('url', e.target.value)}
                placeholder={tr('Посилання (https://…), необов’язково')}
                className={input}
            />
            <textarea
                value={form.data.description}
                maxLength={1000}
                rows={2}
                onChange={(e) => form.setData('description', e.target.value)}
                placeholder={tr('Деталі (необов’язково)')}
                className="input-glass w-full rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none sm:col-span-2"
            />
            <ZoneNote at={form.data.starts_at} />
            {(form.errors.starts_at ||
                form.errors.title ||
                form.errors.url) && (
                <p className="text-xs text-red-400 sm:col-span-2">
                    {form.errors.starts_at ??
                        form.errors.title ??
                        form.errors.url}
                </p>
            )}
            <button
                type="submit"
                disabled={form.processing}
                className="btn-glow inline-flex h-10 items-center justify-center rounded-xl text-sm font-semibold disabled:opacity-50 sm:col-span-2"
            >
                {tr('Додати подію гри')}
            </button>
        </form>
    );
}
