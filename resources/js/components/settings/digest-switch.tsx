import { router, usePage } from '@inertiajs/react';
import { CalendarRange, Newspaper, Sunrise } from 'lucide-react';
import { useState } from 'react';
import { SettingsSwitch } from '@/layouts/settings/layout';
import { tr } from '@/lib/i18n';

/**
 * «Ранковий дайджест»: одне налаштування сайту й застосунку, зберігається одразу.
 * Якщо сервер відмовив — перемикач повертається назад.
 */
export function DigestSwitch() {
    const saved = usePage().props.auth.user?.morning_digest !== false;
    const [pending, setPending] = useState<boolean | null>(null);

    return (
        <SettingsSwitch
            icon={<Sunrise />}
            label={tr('Ранковий дайджест')}
            hint={tr(
                'О 9:00 — що чекає сьогодні: події, турніри, дні народження друзів і непрочитане',
            )}
            checked={pending ?? saved}
            onChange={(on) => {
                setPending(on);
                router.patch(
                    '/settings/digest',
                    { morning_digest: on },
                    {
                        preserveScroll: true,
                        preserveState: true,
                        onFinish: () => setPending(null),
                    },
                );
            }}
        />
    );
}

/** «Щотижневий дайджест»: неділя ввечері — найкраще в друзів, нові серії, роздачі. */
export function WeeklyDigestSwitch() {
    const saved = usePage().props.auth.user?.weekly_digest !== false;
    const [pending, setPending] = useState<boolean | null>(null);

    return (
        <SettingsSwitch
            icon={<CalendarRange />}
            label={tr('Щотижневий дайджест')}
            hint={tr(
                'У неділю ввечері — найкраще в друзів за тиждень, нові серії й роздачі ігор',
            )}
            checked={pending ?? saved}
            onChange={(on) => {
                setPending(on);
                router.patch(
                    '/settings/digest',
                    { weekly_digest: on },
                    {
                        preserveScroll: true,
                        preserveState: true,
                        onFinish: () => setPending(null),
                    },
                );
            }}
        />
    );
}

/** Новини GameCon на пошту — лише за згодою. */
export function NewsSwitch({ initial }: { initial: boolean }) {
    const [on, setOn] = useState(initial);

    return (
        <SettingsSwitch
            icon={<Newspaper />}
            label={tr('Новини GameCon на пошту')}
            hint={tr(
                'Великі оновлення й події — кілька листів на місяць. Відписатися можна в кожному листі.',
            )}
            checked={on}
            onChange={(next) => {
                setOn(next);
                router.patch(
                    '/settings/digest',
                    { news_email: next },
                    {
                        preserveScroll: true,
                        preserveState: true,
                        onError: () => setOn(!next),
                    },
                );
            }}
        />
    );
}
