import { Head, Link } from '@inertiajs/react';
import {
    AlarmClock,
    Bell,
    CalendarHeart,
    CheckCheck,
    Hourglass,
    Settings2,
    Star,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AlertNotification } from '@/components/alerts/alert-notification';
import { SnoozedRow } from '@/components/gc/notification-snooze';
import type { SnoozedItem } from '@/components/gc/notification-snooze';
import { NotificationRow } from '@/components/gc/notifications-menu';
import { SmartNotifySettings } from '@/components/settings/smart-notify-settings';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { NotificationItem } from '@/types';

type Filter = { key: string; label: string };
type ListResponse = {
    notifications: NotificationItem[];
    unread: number;
    filters?: Filter[];
    snoozed?: number;
};

/** Вкладка «Відкладені» — поруч із розділами. */
const SNOOZED = 'snoozed';

/**
 * Центр сповіщень: фільтри за розділами режиму, «Прочитати розділ», непрочитане від близьких — нагорі
 * (зірочка), розумні сповіщення (зведення, «Що пропустили», «Цього дня», «Мій тиждень»).
 */
export default function NotificationsPage() {
    const [items, setItems] = useState<NotificationItem[] | null>(null);
    const [unread, setUnread] = useState(0);
    const [filters, setFilters] = useState<Filter[]>([]);
    const [section, setSection] = useState('');
    const [settings, setSettings] = useState(false);
    const [snoozed, setSnoozed] = useState<SnoozedItem[] | null>(null);
    const [snoozedCount, setSnoozedCount] = useState(0);

    const load = useCallback((next: string) => {
        setItems(null);
        if (next === SNOOZED) {
            setSnoozed(null);
            void api<{ items: SnoozedItem[] }>(
                'GET',
                '/notifications/snoozed',
            ).then(
                (d) => {
                    setSnoozed(d.items);
                    setSnoozedCount(d.items.length);
                },
                () => setSnoozed([]),
            );

            return;
        }
        void api<ListResponse>(
            'GET',
            next === ''
                ? '/notifications'
                : `/notifications?section=${encodeURIComponent(next)}`,
        ).then(
            (d) => {
                setItems(d.notifications);
                setUnread(d.unread);
                setFilters(d.filters ?? []);
                setSnoozedCount(d.snoozed ?? 0);
            },
            () => setItems([]),
        );
    }, []);
    useEffect(() => load(''), [load]);

    const pick = (next: string): void => {
        setSection(next);
        load(next);
    };
    const markRead = (): void => {
        const request =
            section === ''
                ? api<{ unread: number }>('POST', '/notifications/read')
                : api<{ unread: number }>(
                      'POST',
                      '/notifications/read-section',
                      { section },
                  );
        void request.then((d) => {
            setUnread(d.unread);
            setItems(
                (list) => list?.map((n) => ({ ...n, read: true })) ?? null,
            );
        });
    };
    const sectionUnread = items?.some((n) => !n.read) ?? false;

    return (
        <>
            <Head title={tr('Сповіщення')} />
            <div className="mx-auto max-w-3xl space-y-3.5">
                <section className="gc-solid space-y-3 rounded-2xl p-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="flex flex-1 items-center gap-2 font-display text-2xl font-bold text-white">
                            <Bell className="size-6 text-sky-400" />{' '}
                            {tr('Сповіщення')}
                        </h1>
                        {(section === '' ? unread > 0 : sectionUnread) && (
                            <button
                                type="button"
                                onClick={markRead}
                                className="gc-ghost-btn"
                            >
                                <CheckCheck className="size-4" />{' '}
                                {section === ''
                                    ? tr('Прочитати всі')
                                    : tr('Прочитати розділ')}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setSettings((v) => !v)}
                            aria-expanded={settings}
                            aria-label={tr('Розумні сповіщення')}
                            className="gc-ghost-btn"
                        >
                            <Settings2 className="size-4" />
                        </button>
                    </div>
                    {(filters.length > 0 || snoozedCount > 0) && (
                        <div
                            role="tablist"
                            aria-label={tr('Розділи')}
                            className="-mx-1 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-1 py-0.5"
                        >
                            {[
                                { key: '', label: 'Усі' },
                                ...filters,
                                ...(snoozedCount > 0 || section === SNOOZED
                                    ? [{ key: SNOOZED, label: 'Відкладені' }]
                                    : []),
                            ].map((f) => (
                                <button
                                    key={f.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={section === f.key}
                                    onClick={() => pick(f.key)}
                                    className={`gc-chip text-xs ring-1 ${section === f.key ? 'bg-[color-mix(in_oklab,var(--gc-accent)_30%,transparent)] text-white ring-[var(--gc-accent)]' : 'bg-white/[0.05] ring-white/10'}`}
                                >
                                    {f.key === 'close' && (
                                        <Star className="size-3.5 text-amber-300" />
                                    )}
                                    {f.key === SNOOZED && (
                                        <AlarmClock className="size-3.5" />
                                    )}
                                    {tr(f.label)}
                                </button>
                            ))}
                        </div>
                    )}
                    {settings && <SmartNotifySettings />}
                    <div className="flex flex-wrap gap-2 text-xs">
                        <Link href="/my-week" className="gc-chip">
                            <CalendarHeart className="size-3.5" />
                            {tr('Мій тиждень')}
                        </Link>
                        <Link href="/capsules" className="gc-chip">
                            <Hourglass className="size-3.5" />
                            {tr('Капсула часу')}
                        </Link>
                    </div>
                </section>
                <section className="gc-solid rounded-2xl p-2">
                    {section === SNOOZED ? (
                        snoozed === null ? (
                            <p className="py-10 text-center text-sm text-white/45">
                                {tr('Завантаження…')}
                            </p>
                        ) : snoozed.length === 0 ? (
                            <p className="py-12 text-center text-sm text-white/50">
                                {tr('Відкладених сповіщень немає.')}
                            </p>
                        ) : (
                            snoozed.map((item) => (
                                <SnoozedRow
                                    key={item.id}
                                    item={item}
                                    onCancelled={() => load(SNOOZED)}
                                />
                            ))
                        )
                    ) : items === null ? (
                        <p className="py-10 text-center text-sm text-white/45">
                            {tr('Завантаження…')}
                        </p>
                    ) : items.length === 0 ? (
                        <div className="py-12 text-center">
                            <Bell className="mx-auto mb-3 size-8 text-white/20" />
                            <p className="text-sm text-white/50">
                                {section === ''
                                    ? tr(
                                          'Поки що тихо. Тут з’являться вподобання, коментарі та заявки.',
                                      )
                                    : tr('У цьому розділі сповіщень немає.')}
                            </p>
                        </div>
                    ) : (
                        items.map((item) =>
                            item.alert ? (
                                <AlertNotification
                                    key={item.id}
                                    item={item}
                                    onOpen={() => undefined}
                                />
                            ) : (
                                <div key={item.id} className="relative">
                                    {item.priority && !item.read && (
                                        <Star
                                            aria-label={tr('Від близьких')}
                                            className="absolute top-1 right-1 z-10 size-3.5 fill-amber-300 text-amber-300"
                                        />
                                    )}
                                    <NotificationRow
                                        item={item}
                                        onSnoozed={() => load(section)}
                                    />
                                </div>
                            ),
                        )
                    )}
                </section>
            </div>
        </>
    );
}
