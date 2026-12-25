import { Head, Link, router, usePage } from '@inertiajs/react';
import { Bell, CalendarDays, CalendarPlus, Copy, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DayStrip, MonthGrid } from '@/components/events/day-picker';
import { EventList } from '@/components/events/event-card';
import type { CalendarEvent } from '@/components/events/event-card';
import { EmptyState } from '@/components/gc/widget';
import { cn } from '@/lib/utils';
import { dayKey } from '@/lib/event-time';
import { tr } from '@/lib/i18n';
import { listWords } from '@/lib/modes';

type Props = {
    events: CalendarEvent[];
    kind: string | null;
    kinds: Record<string, string>;
    reminder_lead: number;
    reminder_leads: number[];
    feed_url?: string | null;
    releasesOn?: boolean;
};

const leadLabel = (minutes: number) =>
    minutes >= 1440
        ? tr('за добу')
        : minutes >= 60
          ? tr('за годину')
          : tr('за {minutes} хв', { minutes });

/** Один календар: події сімей, кланів, спільнот, серверів, ігор, паті й кіновечорів; місяць збоку, на телефоні — стрічка днів. */
export default function EventsIndex({
    events,
    kind,
    kinds,
    reminder_lead,
    reminder_leads,
    feed_url = null,
    releasesOn = true,
}: Props) {
    const { modules } = usePage().props;
    const [day, setDay] = useState<string | null>(null);
    const counts = new Map<string, number>();
    for (const e of events) {
        const key = dayKey(e.starts_at);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const shown =
        day === null
            ? events
            : events.filter((e) => dayKey(e.starts_at) === day);
    const tabs: [string | null, string][] = [
        [null, tr('Усі')],
        ...Object.entries(kinds),
    ];

    return (
        <>
            <Head title={tr('Календар подій')} />
            <div className="mb-4">
                <h1 className="flex items-center gap-2 font-display text-xl font-semibold text-white sm:text-2xl">
                    <CalendarDays className="size-6 text-sky-400" />{' '}
                    {tr('Календар подій')}
                </h1>
                <p className="text-sm text-white/50">
                    {tr('Події ваших {what}.', {
                        what: listWords([
                            modules.includes('families') && tr('сімей'),
                            modules.includes('clans') && tr('кланів'),
                            modules.includes('communities') && tr('спільнот'),
                            modules.includes('servers') && tr('серверів'),
                            modules.includes('games') && tr('ігор'),
                            modules.includes('party') && tr('паті'),
                            modules.includes('cinema') && tr('кіновечорів'),
                        ]),
                    })}{' '}
                    {tr('Час показано у вашому часовому поясі.')}{' '}
                    {releasesOn && (
                        <Link
                            href="/events/releases"
                            className="text-sky-400 underline underline-offset-2 hover:text-white"
                        >
                            {tr('Релізи і сезони')}
                        </Link>
                    )}
                </p>
            </div>
            <div className="-mx-1 mb-3 flex [scrollbar-width:none] gap-1 overflow-x-auto px-1">
                {tabs.map(([key, label]) => (
                    <button
                        key={key ?? 'all'}
                        type="button"
                        onClick={() =>
                            router.get('/events', key ? { kind: key } : {}, {
                                preserveState: true,
                                preserveScroll: true,
                                replace: true,
                            })
                        }
                        className={cn(
                            'h-9 shrink-0 rounded-lg px-3.5 text-sm font-medium transition',
                            kind === key
                                ? 'bg-primary text-primary-foreground'
                                : 'gc-solid-2 text-white/60 hover:text-white',
                        )}
                    >
                        {label}
                    </button>
                ))}
            </div>
            <DayStrip counts={counts} day={day} onPick={setDay} />
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
                <div className="min-w-0">
                    {day !== null && (
                        <button
                            type="button"
                            onClick={() => setDay(null)}
                            className="mb-3 inline-flex h-9 items-center gap-1.5 text-sm text-sky-400 hover:text-white"
                        >
                            <X className="size-4" /> {tr('Показати всі дні')}
                        </button>
                    )}
                    {shown.length === 0 ? (
                        <EmptyState
                            icon={CalendarDays}
                            title={
                                day === null
                                    ? tr('Найближчих подій немає')
                                    : tr('Цього дня подій немає')
                            }
                            text={
                                kind === 'game'
                                    ? tr(
                                          'Шоукейси, трансляції й виходи ігор з’являються тут автоматично.',
                                      )
                                    : tr(
                                          'Події з’являються, коли їх створюють у розділах вашого режиму.',
                                      )
                            }
                        />
                    ) : (
                        <EventList events={shown} />
                    )}
                </div>
                <aside className="space-y-3.5">
                    <div className="hidden lg:block">
                        <MonthGrid counts={counts} day={day} onPick={setDay} />
                    </div>
                    <label className="gc-solid flex flex-wrap items-center gap-2 rounded-2xl p-3.5 text-sm text-white/70">
                        <Bell className="size-4 text-sky-400" />
                        {tr('Нагадати перед початком')}
                        <select
                            value={reminder_lead}
                            onChange={(e) =>
                                router.put(
                                    '/events/reminder',
                                    { lead: Number(e.target.value) },
                                    {
                                        preserveScroll: true,
                                        preserveState: true,
                                    },
                                )
                            }
                            className="input-glass h-9 rounded-lg px-2 text-sm text-white"
                        >
                            {reminder_leads.map((m) => (
                                <option key={m} value={m}>
                                    {leadLabel(m)}
                                </option>
                            ))}
                        </select>
                    </label>
                    {feed_url && (
                        <div className="gc-solid flex flex-wrap items-center gap-2 rounded-2xl p-3.5 text-sm text-white/70">
                            <CalendarPlus className="size-4 text-sky-400" />
                            {tr('Мій календар у Google, Apple чи Outlook:')}
                            <button
                                type="button"
                                onClick={() => {
                                    void navigator.clipboard.writeText(
                                        feed_url,
                                    );
                                    toast.success(
                                        tr(
                                            'Посилання скопійовано. Додайте його в календар як «Підписку за URL».',
                                        ),
                                    );
                                }}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 text-sm font-medium text-white transition hover:bg-white/[0.11]"
                            >
                                <Copy className="size-3.5" />
                                {tr('Копіювати посилання')}
                            </button>
                            <a
                                href={feed_url.replace(/^https?:/, 'webcal:')}
                                className="inline-flex h-8 items-center rounded-lg px-2 text-sm text-sky-400 hover:text-white"
                            >
                                {tr('Відкрити в календарі')}
                            </a>
                            <button
                                type="button"
                                onClick={() =>
                                    router.post(
                                        '/events/feed/reset',
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                                className="inline-flex h-8 items-center text-sm text-white/60 hover:text-white"
                            >
                                {tr('Нове посилання')}
                            </button>
                        </div>
                    )}
                </aside>
            </div>
        </>
    );
}
