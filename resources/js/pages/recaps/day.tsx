import { Head, Link } from '@inertiajs/react';
import { Image as ImageIcon, MoonStar } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState } from '@/components/gc/widget';
import {
    DayRowLink,
    deviceZone,
    loadDay,
    sectionTitle,
} from '@/components/recaps/day-recap';
import type { Day } from '@/components/recaps/day-recap';
import { btnGhost } from '@/components/families/ui';
import { LOCALE, tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';

/** «Підсумок дня»: друзі, сім’я й клан, повідомлення, досягнення з серією та плани на завтра. */
export default function DayRecapPage({ day: initial }: { day: Day }) {
    const [day, setDay] = useState(initial);
    const card = usePlugin('day_card');
    // Сервер ще не знає поясу цього пристрою: перепитуємо з ним.
    useEffect(() => {
        if (deviceZone() !== initial.tz) {
            void loadDay().then(setDay, () => undefined);
        }
    }, [initial.tz]);

    const date = new Date(`${day.date}T12:00:00`).toLocaleDateString(LOCALE, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });

    return (
        <>
            <Head title={tr('Підсумок дня')} />
            <div className="mx-auto max-w-3xl space-y-3">
                <header className="px-1">
                    <h1 className="font-display text-2xl font-bold text-white">
                        {tr('Підсумок дня')}
                    </h1>
                    <p className="mt-1 text-sm text-white/60">{date}</p>
                </header>
                {day.ready ? (
                    <div className="grid items-start gap-3 sm:grid-cols-2">
                        {day.sections.map((section) => (
                            <section
                                key={section.key}
                                className="gc-solid min-w-0 rounded-[20px] p-4"
                            >
                                <h2 className="mb-1 px-2 text-[15.5px] font-bold text-white">
                                    {sectionTitle(section.key)}
                                </h2>
                                {section.rows.map((row, i) => (
                                    <DayRowLink key={i} row={row} tz={day.tz} />
                                ))}
                            </section>
                        ))}
                    </div>
                ) : day.enabled ? (
                    <EmptyState
                        icon={MoonStar}
                        title={tr('Підсумку поки немає')}
                        text={tr(
                            'Він збирається після {h}:00, якщо за день сталося щось нове.',
                            { h: day.from_hour },
                        )}
                    />
                ) : (
                    <EmptyState
                        icon={MoonStar}
                        title={tr('Підсумок дня вимкнено')}
                        text={tr(
                            'Увімкнути його можна в налаштуваннях сповіщень.',
                        )}
                    />
                )}
                {card && (
                    <Link href="/day-card" className={cn(btnGhost, 'w-full')}>
                        <ImageIcon className="size-4" />
                        {tr('Картка дня для сторіс')}
                    </Link>
                )}
                <p className="px-1 text-sm">
                    <Link
                        href="/notifications"
                        className="text-sky-400 hover:underline"
                    >
                        {tr('Налаштування сповіщень')}
                    </Link>
                </p>
            </div>
        </>
    );
}
