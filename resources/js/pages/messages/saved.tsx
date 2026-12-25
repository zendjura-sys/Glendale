import { Head, Link } from '@inertiajs/react';
import { AlarmClock, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/gc/widget';
import { api } from '@/lib/api';
import { dayTime, formatDate } from '@/lib/format';
import { usePlugin } from '@/lib/plugins';
import { tr } from '@/lib/i18n';

type Item = {
    id: number;
    body: string | null;
    preview: string;
    author: string | null;
    created_at: string;
    href: string;
};

type Reminder = {
    id: number;
    remind_at: string;
    author: string | null;
    preview: string | null;
    url: string | null;
};

/** «Мої нагадування»: найближчі першими, з кнопкою скасування. */
function MyReminders() {
    const [list, setList] = useState<Reminder[]>([]);
    useEffect(() => {
        api<{ items: Reminder[] }>('GET', '/messages/reminders')
            .then((data) => setList(data.items))
            .catch(() => toast.error(tr('Не вдалося завантажити.')));
    }, []);
    if (list.length === 0) return null;
    const cancel = (id: number) =>
        api('DELETE', `/messages/reminders/${id}`)
            .then(() => setList((all) => all.filter((r) => r.id !== id)))
            .catch(() => toast.error(tr('Не вдалося зберегти.')));

    return (
        <section className="gc-solid rounded-2xl p-4">
            <h2 className="font-display text-base font-semibold text-white">
                {tr('Мої нагадування')}
            </h2>
            <ul className="mt-2 divide-y divide-white/[0.06]">
                {list.map((reminder) => (
                    <li
                        key={reminder.id}
                        className="flex items-center gap-3 py-2.5"
                    >
                        <AlarmClock className="size-[18px] shrink-0 text-white/60" />
                        <span className="min-w-0 flex-1">
                            <span className="block text-xs text-white/50">
                                {dayTime(reminder.remind_at)}
                                {reminder.author && ` · ${reminder.author}`}
                            </span>
                            {reminder.url ? (
                                <Link
                                    href={reminder.url}
                                    className="block truncate text-sm text-white hover:underline"
                                >
                                    {reminder.preview}
                                </Link>
                            ) : (
                                <span className="block text-sm text-white/50">
                                    {tr('Повідомлення вже немає')}
                                </span>
                            )}
                        </span>
                        <button
                            type="button"
                            onClick={() => void cancel(reminder.id)}
                            className="h-9 shrink-0 rounded-xl px-3 text-sm text-white/60 transition hover:bg-[var(--gc-l3)] hover:text-white"
                        >
                            {tr('Скасувати')}
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export default function SavedMessages({ items }: { items: Item[] }) {
    const remindersOn = usePlugin('message_reminders');

    return (
        <>
            <Head title={tr('Обрані')} />
            <div className="mx-auto w-full max-w-xl space-y-4">
                <h1 className="font-display text-xl font-bold text-white sm:text-2xl">
                    {tr('Обрані повідомлення')}
                </h1>
                {remindersOn && <MyReminders />}
                {items.length === 0 ? (
                    <EmptyState
                        icon={Star}
                        title={tr('Обраних ще немає')}
                        text={tr('Зірочка на повідомленні збереже його тут.')}
                        link={{ href: '/messages', label: tr('До чатів') }}
                    />
                ) : (
                    <div className="space-y-2">
                        {items.map((item) => (
                            <Link
                                key={item.id}
                                href={item.href}
                                className="gc-solid block rounded-2xl p-4 transition hover:border-white/15"
                            >
                                <span className="block text-xs text-white/40">
                                    {item.author ?? tr('Повідомлення')} ·{' '}
                                    {formatDate(item.created_at, false)}
                                </span>
                                <span className="mt-1 block text-sm text-white">
                                    {item.body || item.preview}
                                </span>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </>
    );
}
