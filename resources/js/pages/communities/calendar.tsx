import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Download,
    MapPin,
    Plus,
    Trash2,
    Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { eventWhen } from '@/components/communities/community-hub';
import type { CommunityEventItem } from '@/components/communities/community-hub';
import { EventStories } from '@/components/communities/event-stories';
import { MeetupPanel } from '@/components/communities/meetup-panel';
import { CommunityAvatar } from '@/components/gc/community-avatar';
import { UserAvatar } from '@/components/gc/user-avatar';
import { LOCALE, tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';
import type { CommunityCard, UserCard } from '@/types';

type Props = {
    community: CommunityCard;
    month: string;
    events: CommunityEventItem[];
    upcoming: CommunityEventItem[];
    can: { sell_tickets?: boolean; manage: boolean; member: boolean };
};

const field =
    'input-glass h-11 w-full rounded-xl px-3.5 text-sm text-white placeholder:text-white/30 focus:outline-none';

function shift(month: string, by: number): string {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + by, 1);

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

type Attendee = { user: UserCard; status: 'going' | 'maybe'; at: string };

/** Звіт явки для керівників: хто «Буду» і «Можливо», вивантаження в CSV. */
function Attendees({ url }: { url: string }) {
    const [data, setData] = useState<{
        going: Attendee[];
        maybe: Attendee[];
    } | null>(null);
    useEffect(() => {
        let alive = true;
        fetch(url, { headers: { Accept: 'application/json' } })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => alive && setData(d))
            .catch(() => alive && setData(null));
        return () => {
            alive = false;
        };
    }, [url]);
    if (!data) return null;
    const group = (title: string, list: Attendee[]) => (
        <div>
            <p className="text-xs font-semibold tracking-wide text-white/45 uppercase">
                {title} · {list.length}
            </p>
            {list.length === 0 ? (
                <p className="mt-1 text-sm text-white/40">
                    {tr('Поки нікого')}
                </p>
            ) : (
                <ul className="mt-2 flex flex-wrap gap-2">
                    {list.map((a) => (
                        <li key={a.user.id}>
                            <Link
                                href={`/${a.user.username}`}
                                className="flex items-center gap-2 rounded-xl bg-white/[0.05] py-1 pr-3 pl-1 text-sm text-white/85 hover:bg-white/[0.09]"
                            >
                                <UserAvatar user={a.user} size="xs" />
                                {a.user.name}
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );

    return (
        <div className="mt-4 space-y-3 rounded-xl border border-white/[0.06] p-3">
            <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-white">
                    {tr('Звіт явки')}
                </p>
                <a
                    href={`${url}?format=csv`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 text-xs font-medium text-white hover:bg-white/[0.11]"
                >
                    <Download className="size-3.5" />
                    CSV
                </a>
            </div>
            {group(tr('Буду'), data.going)}
            {group(tr('Можливо'), data.maybe)}
        </div>
    );
}

/** Календар спільноти: місяць сіткою, найближчі події, «Буду / Можливо», спільні історії. */
export default function CommunityCalendar({
    community,
    month,
    events,
    upcoming,
    can,
}: Props) {
    const storiesOn = usePlugin('event_stories');
    const meetupsOn = usePlugin('community_meetups');
    const [adding, setAdding] = useState(false);
    const [selected, setSelected] = useState<number | null>(() => {
        if (typeof window === 'undefined') return null;
        const id = new URLSearchParams(window.location.search).get('event');
        return id ? Number(id) : null;
    });
    const form = useForm({
        title: '',
        description: '',
        place: '',
        kind: 'online' as 'online' | 'meetup',
        address: '',
        capacity: '',
        ticket_price: '',
        starts_at: '',
        ends_at: '',
    });
    const base = `/c/${community.slug}`;

    const [y, m] = month.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(y, m, 0).getDate();
    const cells = Array.from(
        { length: Math.ceil((offset + days) / 7) * 7 },
        (_, i) => i - offset + 1,
    );
    const byDay = (day: number) =>
        events.filter((e) => {
            const d = new Date(e.starts_at);
            return (
                d.getFullYear() === y &&
                d.getMonth() === m - 1 &&
                d.getDate() === day
            );
        });
    const today = new Date();
    const all = [
        ...upcoming,
        ...events.filter((e) => !upcoming.some((u) => u.id === e.id)),
    ];
    const active = all.find((e) => e.id === selected) ?? null;
    const rsvp = (
        event: CommunityEventItem,
        status: 'going' | 'maybe' | 'none',
    ) =>
        router.post(
            `${base}/events/${event.id}/rsvp`,
            { status },
            { preserveScroll: true, preserveState: true },
        );

    return (
        <>
            <Head title={`${tr('Календар')} — ${community.name}`} />
            <div className="mx-auto max-w-4xl space-y-4">
                <div className="flex items-center gap-3">
                    <Link
                        href={base}
                        aria-label={tr('Назад')}
                        className="gc-solid-2 flex size-10 shrink-0 items-center justify-center rounded-xl text-white/70 transition hover:bg-white/10 hover:text-white"
                    >
                        <ArrowLeft className="size-5" />
                    </Link>
                    <CommunityAvatar community={community} size="md" />
                    <div className="min-w-0 flex-1">
                        <h1 className="flex items-center gap-2 font-display text-xl font-bold text-white">
                            <CalendarDays className="size-5 text-sky-400" />
                            {tr('Календар')}
                        </h1>
                        <p className="truncate text-sm text-white/50">
                            {community.name}
                        </p>
                    </div>
                    {can.manage && (
                        <button
                            type="button"
                            onClick={() => setAdding(!adding)}
                            className="btn-glow inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
                        >
                            <Plus className="size-4" />
                            <span className="sr-only sm:not-sr-only">
                                {tr('Подія')}
                            </span>
                        </button>
                    )}
                </div>

                {adding && (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            form.transform((d) => ({
                                ...d,
                                // У формі — GC, на сервері — соті частки.
                                ticket_price:
                                    d.kind === 'meetup' && d.ticket_price
                                        ? Math.round(
                                              Number(d.ticket_price) * 100,
                                          )
                                        : null,
                                starts_at: d.starts_at
                                    ? new Date(d.starts_at).toISOString()
                                    : '',
                                ends_at: d.ends_at
                                    ? new Date(d.ends_at).toISOString()
                                    : null,
                            }));
                            form.post(`${base}/events`, {
                                preserveScroll: true,
                                onSuccess: () => {
                                    form.reset();
                                    setAdding(false);
                                },
                            });
                        }}
                        className="gc-solid grid gap-3 rounded-2xl p-4 sm:grid-cols-2"
                    >
                        <input
                            value={form.data.title}
                            onChange={(e) =>
                                form.setData('title', e.target.value)
                            }
                            placeholder={tr('Назва події')}
                            maxLength={120}
                            className={cn(field, 'sm:col-span-2')}
                        />
                        <label className="text-xs text-white/50">
                            {tr('Початок')}
                            <input
                                type="datetime-local"
                                value={form.data.starts_at}
                                onChange={(e) =>
                                    form.setData('starts_at', e.target.value)
                                }
                                className={cn(field, 'mt-1')}
                            />
                        </label>
                        <label className="text-xs text-white/50">
                            {tr('Кінець (необов’язково)')}
                            <input
                                type="datetime-local"
                                value={form.data.ends_at}
                                onChange={(e) =>
                                    form.setData('ends_at', e.target.value)
                                }
                                className={cn(field, 'mt-1')}
                            />
                        </label>
                        {meetupsOn && (
                            <div
                                role="radiogroup"
                                aria-label={tr('Формат')}
                                className="flex gap-2 sm:col-span-2"
                            >
                                {(
                                    [
                                        ['online', tr('Онлайн')],
                                        ['meetup', tr('Офлайн-зустріч / LAN')],
                                    ] as const
                                ).map(([kind, label]) => (
                                    <button
                                        key={kind}
                                        type="button"
                                        role="radio"
                                        aria-checked={form.data.kind === kind}
                                        onClick={() =>
                                            form.setData('kind', kind)
                                        }
                                        className={cn(
                                            'h-9 rounded-xl px-3.5 text-sm font-medium transition',
                                            form.data.kind === kind
                                                ? 'bg-gc-indigo text-white'
                                                : 'bg-white/[0.07] text-white hover:bg-white/[0.11]',
                                        )}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        )}
                        {form.data.kind === 'meetup' && (
                            <>
                                <input
                                    value={form.data.address}
                                    onChange={(e) =>
                                        form.setData('address', e.target.value)
                                    }
                                    placeholder={tr(
                                        'Адреса: місто, вулиця, будинок',
                                    )}
                                    maxLength={255}
                                    required
                                    className={field}
                                />
                                <input
                                    type="number"
                                    min={2}
                                    max={5000}
                                    value={form.data.capacity}
                                    onChange={(e) =>
                                        form.setData('capacity', e.target.value)
                                    }
                                    placeholder={tr(
                                        'Місць (порожньо — без обмежень)',
                                    )}
                                    className={field}
                                />
                                {can.sell_tickets && (
                                    <label className="text-xs text-white/50 sm:col-span-2">
                                        <input
                                            type="number"
                                            min={10}
                                            max={5000}
                                            step={1}
                                            value={form.data.ticket_price}
                                            onChange={(e) =>
                                                form.setData(
                                                    'ticket_price',
                                                    e.target.value,
                                                )
                                            }
                                            aria-label={tr('Ціна квитка в GC')}
                                            placeholder={tr(
                                                'Ціна квитка в GC (порожньо — вхід вільний)',
                                            )}
                                            className={cn(field, 'mb-1')}
                                        />
                                        {tr(
                                            'GC за квитки надійдуть через добу після зустрічі. Скасуєте подію — усі отримають повернення.',
                                        )}
                                    </label>
                                )}
                            </>
                        )}
                        <input
                            value={form.data.place}
                            onChange={(e) =>
                                form.setData('place', e.target.value)
                            }
                            placeholder={tr(
                                'Де: голосовий канал, сервер, адреса',
                            )}
                            maxLength={120}
                            className={cn(field, 'sm:col-span-2')}
                        />
                        <textarea
                            value={form.data.description}
                            onChange={(e) =>
                                form.setData('description', e.target.value)
                            }
                            placeholder={tr('Опис (необов’язково)')}
                            rows={3}
                            maxLength={2000}
                            className={cn(
                                field,
                                'h-auto resize-y py-2.5 sm:col-span-2',
                            )}
                        />
                        {Object.values(form.errors)[0] && (
                            <p className="text-xs text-red-400 sm:col-span-2">
                                {Object.values(form.errors)[0]}
                            </p>
                        )}
                        <div className="flex justify-end sm:col-span-2">
                            <button
                                type="submit"
                                disabled={
                                    form.processing ||
                                    !form.data.title ||
                                    !form.data.starts_at
                                }
                                className="btn-glow h-10 rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
                            >
                                {tr('Додати')}
                            </button>
                        </div>
                    </form>
                )}

                <section className="gc-solid rounded-2xl p-3 sm:p-4">
                    <div className="mb-3 flex items-center justify-between">
                        <Link
                            href={`${base}/calendar?month=${shift(month, -1)}`}
                            preserveScroll
                            aria-label={tr('Попередній місяць')}
                            className="flex size-9 items-center justify-center rounded-xl text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                        >
                            <ChevronLeft className="size-5" />
                        </Link>
                        <h2 className="font-display text-base font-semibold text-white first-letter:uppercase">
                            {first.toLocaleDateString(LOCALE, {
                                month: 'long',
                                year: 'numeric',
                            })}
                        </h2>
                        <Link
                            href={`${base}/calendar?month=${shift(month, 1)}`}
                            preserveScroll
                            aria-label={tr('Наступний місяць')}
                            className="flex size-9 items-center justify-center rounded-xl text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                        >
                            <ChevronRight className="size-5" />
                        </Link>
                    </div>
                    <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-white/40">
                        {[
                            tr('Пн'),
                            tr('Вт'),
                            tr('Ср'),
                            tr('Чт'),
                            tr('Пт'),
                            tr('Сб'),
                            tr('Нд'),
                        ].map((d) => (
                            <div key={d} className="py-1">
                                {d}
                            </div>
                        ))}
                        {cells.map((day, i) => {
                            const list =
                                day >= 1 && day <= days ? byDay(day) : [];
                            const isToday =
                                day === today.getDate() &&
                                m - 1 === today.getMonth() &&
                                y === today.getFullYear();
                            return (
                                <div
                                    key={i}
                                    className={cn(
                                        'min-h-14 rounded-lg p-1 text-left sm:min-h-20',
                                        day >= 1 && day <= days
                                            ? 'gc-solid-2'
                                            : 'opacity-0',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'text-xs',
                                            isToday
                                                ? 'font-bold text-sky-400'
                                                : 'text-white/50',
                                        )}
                                    >
                                        {day >= 1 && day <= days ? day : ''}
                                    </span>
                                    {list.slice(0, 2).map((e) => (
                                        <button
                                            key={e.id}
                                            type="button"
                                            onClick={() => setSelected(e.id)}
                                            className="mt-0.5 block w-full truncate rounded bg-gc-indigo/40 px-1 text-left text-[10px] text-white sm:text-[11px]"
                                        >
                                            {e.title}
                                        </button>
                                    ))}
                                    {list.length > 2 && (
                                        <span className="text-[10px] text-white/45">
                                            +{list.length - 2}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </section>

                {active && (
                    <section className="gc-solid rounded-2xl p-4">
                        <div className="flex items-start gap-3">
                            <div className="min-w-0 flex-1">
                                <h3 className="font-display text-lg font-semibold text-white">
                                    {active.title}
                                </h3>
                                <p className="mt-0.5 text-sm text-white/55">
                                    {eventWhen(active.starts_at)}
                                </p>
                                {active.place && (
                                    <p className="mt-1 flex items-center gap-1.5 text-sm text-white/65">
                                        <MapPin className="size-4" />
                                        {active.place}
                                    </p>
                                )}
                            </div>
                            {can.manage && (
                                <button
                                    type="button"
                                    aria-label={tr('Видалити подію')}
                                    onClick={() =>
                                        window.confirm(tr('Видалити подію?')) &&
                                        router.delete(
                                            `${base}/events/${active.id}`,
                                            {
                                                preserveScroll: true,
                                                onSuccess: () =>
                                                    setSelected(null),
                                            },
                                        )
                                    }
                                    className="flex size-9 items-center justify-center rounded-xl text-white/45 hover:bg-red-500/10 hover:text-red-400"
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            )}
                        </div>
                        {active.description && (
                            <p className="mt-3 text-sm whitespace-pre-line text-white/75">
                                {formatText(active.description)}
                            </p>
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm text-white/55">
                                <Users className="size-4" />
                                {tr('Буде: {count}', { count: active.going })}
                            </span>
                            {can.member &&
                                !(meetupsOn && active.kind === 'meetup') &&
                                (['going', 'maybe'] as const).map((status) => (
                                    <button
                                        key={status}
                                        type="button"
                                        onClick={() =>
                                            rsvp(
                                                active,
                                                active.my === status
                                                    ? 'none'
                                                    : status,
                                            )
                                        }
                                        className={cn(
                                            'h-9 rounded-xl px-3.5 text-sm font-medium transition',
                                            active.my === status
                                                ? 'bg-gc-indigo text-white'
                                                : 'bg-white/[0.07] text-white hover:bg-white/[0.11]',
                                        )}
                                    >
                                        {status === 'going'
                                            ? tr('Буду')
                                            : tr('Можливо')}
                                    </button>
                                ))}
                        </div>
                        {can.member && (
                            <a
                                href={`/events/community/${active.id}.ics`}
                                className="mt-3 inline-flex items-center gap-1.5 text-sm text-sky-300 hover:text-sky-200"
                            >
                                <CalendarDays className="size-4" />
                                {tr('Додати в мій календар')}
                            </a>
                        )}
                        {can.manage && (
                            <Attendees
                                key={`att-${active.id}-${active.going}`}
                                url={`${base}/events/${active.id}/attendees`}
                            />
                        )}
                        {meetupsOn && active.kind === 'meetup' && (
                            <MeetupPanel
                                key={`meetup-${active.id}`}
                                base={`${base}/events/${active.id}`}
                            />
                        )}
                        {storiesOn && (
                            <EventStories
                                key={active.id}
                                base={`${base}/events/${active.id}`}
                                canAdd={
                                    can.member &&
                                    new Date(active.starts_at).getTime() -
                                        Date.now() <
                                        2 * 3600_000
                                }
                            />
                        )}
                    </section>
                )}

                <section className="gc-solid rounded-2xl p-4">
                    <h2 className="mb-2 font-display text-base font-semibold text-white">
                        {tr('Найближчі')}
                    </h2>
                    {upcoming.length === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr('Попереду подій немає.')}
                        </p>
                    ) : (
                        <ul className="divide-y divide-white/[0.06]">
                            {upcoming.map((e) => (
                                <li key={e.id}>
                                    <button
                                        type="button"
                                        onClick={() => setSelected(e.id)}
                                        className="flex w-full items-center gap-3 py-2.5 text-left"
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm font-medium text-white">
                                                {e.title}
                                            </span>
                                            <span className="text-xs text-white/45">
                                                {eventWhen(e.starts_at)}
                                            </span>
                                        </span>
                                        {e.my && (
                                            <span className="text-xs text-sky-400">
                                                {e.my === 'going'
                                                    ? tr('Буду')
                                                    : tr('Можливо')}
                                            </span>
                                        )}
                                        <span className="text-xs text-white/40 tabular-nums">
                                            {e.going}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </>
    );
}
