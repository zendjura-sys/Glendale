import {
    CalendarHeart,
    History,
    Inbox,
    MailOpen,
    MoonStar,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { SettingsSwitch } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

type Smart = {
    notify_digest: boolean;
    missed_you: boolean;
    memories_notify: boolean;
    my_week: boolean;
    day_recap: boolean;
};

/** Розумні сповіщення: зведення раз на день, «Що пропустили», «Цього дня», «Мій тиждень», «Підсумок дня». */
export function SmartNotifySettings() {
    const dayOn = usePlugin('day_recap');
    const [data, setData] = useState<Smart | null>(null);
    useEffect(() => {
        void api<Smart>('GET', '/settings/notify-smart').then(setData, () =>
            setData(null),
        );
    }, []);
    if (!data) return null;

    const set = (key: keyof Smart, on: boolean): void => {
        setData({ ...data, [key]: on });
        void api<Smart>('PATCH', '/settings/notify-smart', {
            [key]: on,
        }).then(setData, () => setData({ ...data, [key]: !on }));
    };

    return (
        <div className="space-y-1 rounded-xl bg-white/[0.03] p-2">
            <SettingsSwitch
                icon={<Inbox />}
                label={tr('Зведення раз на день')}
                hint={tr(
                    'Реакції й коментарі — одним push о 19:00. Дзвінки, сім’я, запрошення в гру й близькі — одразу.',
                )}
                checked={data.notify_digest}
                onChange={(on) => set('notify_digest', on)}
            />
            <SettingsSwitch
                icon={<MailOpen />}
                label={tr('Що пропустили')}
                hint={tr(
                    'Після тижня без GameCon — push і лист з головним, не частіше разу на тиждень.',
                )}
                checked={data.missed_you}
                onChange={(on) => set('missed_you', on)}
            />
            <SettingsSwitch
                icon={<History />}
                label={tr('Цього дня')}
                hint={tr(
                    'Нагадування про ваші записи цього дня минулих років.',
                )}
                checked={data.memories_notify}
                onChange={(on) => set('memories_notify', on)}
            />
            <SettingsSwitch
                icon={<CalendarHeart />}
                label={tr('Мій тиждень')}
                hint={tr(
                    'Щонеділі ввечері — коротка історія тижня: ігри, друзі, моменти, XP.',
                )}
                checked={data.my_week}
                onChange={(on) => set('my_week', on)}
            />
            {dayOn && (
                <SettingsSwitch
                    icon={<MoonStar />}
                    label={tr('Підсумок дня')}
                    hint={tr(
                        'Після 19:00 у лобі коротка картка: друзі, сім’я, повідомлення, серія й плани на завтра.',
                    )}
                    checked={data.day_recap}
                    onChange={(on) => set('day_recap', on)}
                />
            )}
        </div>
    );
}
