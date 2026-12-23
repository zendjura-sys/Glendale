import { Link } from '@inertiajs/react';
import {
    Award,
    Cake,
    CalendarDays,
    CalendarClock,
    ClipboardList,
    Flame,
    Gamepad2,
    Heart,
    ListChecks,
    Mail,
    MailOpen,
    Newspaper,
    UserPlus,
    UsersRound,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';

export type DayRow = {
    kind: string;
    href: string;
    n?: number;
    names?: string[];
    name?: string;
    at?: string;
    xp?: number;
    best?: number;
};

export type Day = {
    enabled: boolean;
    ready: boolean;
    hidden: boolean;
    from_hour: number;
    date: string;
    tz: string;
    sections: { key: string; rows: DayRow[] }[];
};

const ICONS: Record<string, LucideIcon> = {
    new_friends: UserPlus,
    friend_posts: Newspaper,
    responses: Heart,
    group_members: UsersRound,
    family_reports: ClipboardList,
    messages: MailOpen,
    unread: Mail,
    achievements: Award,
    quests: ListChecks,
    games: Gamepad2,
    streak: Flame,
    event: CalendarDays,
    shift: CalendarClock,
    birthdays: Cake,
};

/** Година початку підсумку: та сама, що й на сервері (DayRecap::FROM_HOUR). */
const FROM_HOUR = 19;

export const deviceZone = (): string =>
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Kyiv';

export const loadDay = (): Promise<Day> =>
    api<Day>('GET', `/day-recap?tz=${encodeURIComponent(deviceZone())}`);

export function sectionTitle(key: string): string {
    switch (key) {
        case 'friends':
            return tr('Друзі');
        case 'groups':
            return tr('Сім’я і клан');
        case 'messages':
            return tr('Повідомлення');
        case 'progress':
            return tr('Твій день');
        default:
            return tr('Завтра');
    }
}

/** Рядок підсумку: головне й уточнення (імена, година, XP). */
export function dayRowText(row: DayRow, tz: string): [string, string | null] {
    const n = row.n ?? 0;
    const names = row.names?.length ? row.names.join(', ') : null;
    const time = row.at
        ? new Date(row.at).toLocaleTimeString(LOCALE, {
              hour: '2-digit',
              minute: '2-digit',
              timeZone: tz,
          })
        : null;
    switch (row.kind) {
        case 'new_friends':
            return [
                `${n} ${plural(n, ['новий друг', 'нові друзі', 'нових друзів'])}`,
                names,
            ];
        case 'friend_posts':
            return [
                `${n} ${plural(n, ['запис друзів', 'записи друзів', 'записів друзів'])}`,
                null,
            ];
        case 'responses':
            return [
                `${n} ${plural(n, ['відгук на твоє', 'відгуки на твоє', 'відгуків на твоє'])}`,
                null,
            ];
        case 'group_members':
            return [
                `${n} ${plural(n, ['новий учасник', 'нові учасники', 'нових учасників'])}`,
                row.name ?? null,
            ];
        case 'family_reports':
            return [
                `${n} ${plural(n, ['звіт за день', 'звіти за день', 'звітів за день'])}`,
                row.name ?? null,
            ];
        case 'messages':
            return [
                `${n} ${plural(n, ['повідомлення за день', 'повідомлення за день', 'повідомлень за день'])}`,
                null,
            ];
        case 'unread':
            return [
                `${n} ${plural(n, ['непрочитана розмова', 'непрочитані розмови', 'непрочитаних розмов'])}`,
                null,
            ];
        case 'achievements':
            return [
                `${n} ${plural(n, ['нове досягнення', 'нові досягнення', 'нових досягнень'])}`,
                names,
            ];
        case 'quests':
            return [
                `${n} ${plural(n, ['завдання виконано', 'завдання виконано', 'завдань виконано'])}`,
                row.xp ? `+${row.xp} XP` : null,
            ];
        case 'games':
            return [
                `${n} ${plural(n, ['гра сьогодні', 'гри сьогодні', 'ігор сьогодні'])}`,
                names,
            ];
        case 'streak':
            return [
                `${tr('Серія')}: ${n} ${plural(n, ['день', 'дні', 'днів'])}`,
                row.best && row.best > n
                    ? tr('Найкраща: {n}', { n: row.best })
                    : null,
            ];
        case 'birthdays':
            return [
                `${n} ${plural(n, ['день народження завтра', 'дні народження завтра', 'днів народження завтра'])}`,
                names,
            ];
        default:
            return [
                row.name ?? '',
                time ? tr('Завтра о {time}', { time }) : null,
            ];
    }
}

export function DayRowLink({ row, tz }: { row: DayRow; tz: string }) {
    const Icon = ICONS[row.kind] ?? CalendarDays;
    const [title, note] = dayRowText(row, tz);

    return (
        <Link
            href={row.href}
            className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-white/[0.06]"
        >
            <Icon aria-hidden className="size-5 shrink-0 text-white/55" />
            <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-white">
                    {title}
                </span>
                {note && (
                    <span className="block truncate text-xs text-white/55">
                        {note}
                    </span>
                )}
            </span>
        </Link>
    );
}

/** Підсумок для лобі: запитуємо лише ввечері; якщо лобі відкрите раніше, чекаємо на вечір. */
export function useDayRecap(on: boolean): {
    day: Day | null;
    hide: () => void;
} {
    const [day, setDay] = useState<Day | null>(null);
    useEffect(() => {
        if (!on) return;
        let alive = true;
        const load = () =>
            void loadDay().then(
                (d) => alive && setDay(d),
                () => undefined,
            );
        const now = new Date();
        const evening = new Date(now);
        evening.setHours(FROM_HOUR, 0, 5, 0);
        const wait = evening.getTime() - now.getTime();
        const timer = wait > 0 ? window.setTimeout(load, wait) : null;
        if (timer === null) load();

        return () => {
            alive = false;
            if (timer !== null) window.clearTimeout(timer);
        };
    }, [on]);

    return {
        day: day?.ready && !day.hidden ? day : null,
        hide: () => {
            setDay(null);
            void api('POST', '/day-recap/hide').catch(() => undefined);
        },
    };
}

/** Коротка картка лобі: до чотирьох рядків, по одному з розділу, і повний підсумок за посиланням. */
export function DayRecapCard({
    day,
    onHide,
}: {
    day: Day;
    onHide: () => void;
}) {
    const rows = [
        ...day.sections.map((s) => s.rows[0]),
        ...day.sections.flatMap((s) => s.rows.slice(1)),
    ].slice(0, 4);

    return (
        <section aria-label={tr('Підсумок дня')} className="p-4">
            <div className="mb-1 flex items-center gap-2">
                <h3 className="flex-1 text-[15.5px] font-bold text-white">
                    {tr('Підсумок дня')}
                </h3>
                <button
                    type="button"
                    onClick={onHide}
                    aria-label={tr('Сховати на сьогодні')}
                    title={tr('Сховати на сьогодні')}
                    className="grid size-9 place-items-center rounded-xl text-white/50 hover:bg-white/[0.06] hover:text-white"
                >
                    <X className="size-4" />
                </button>
            </div>
            {rows.map((row, i) => (
                <DayRowLink key={i} row={row} tz={day.tz} />
            ))}
            <Link
                href="/day-recap"
                className="mt-2 flex h-11 items-center justify-center rounded-xl bg-white/[0.08] text-sm font-semibold text-white hover:bg-white/[0.12]"
            >
                {tr('Увесь підсумок')}
            </Link>
        </section>
    );
}
