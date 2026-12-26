import { Head, useForm, usePage } from '@inertiajs/react';
import { Bell, LayoutGrid, Mic, Moon } from 'lucide-react';
import { useState } from 'react';
import { WebPushSettings } from '@/components/gc/web-push-toggle';
import {
    DigestSwitch,
    NewsSwitch,
    WeeklyDigestSwitch,
} from '@/components/settings/digest-switch';
import { KeywordAlerts } from '@/components/settings/keyword-alerts';
import { NotifyCategorySounds } from '@/components/settings/notify-category-sounds';
import { NotifySoundPicker } from '@/components/settings/notify-sound-picker';
import { Button } from '@/components/ui/button';
import {
    SettingsCard,
    SettingsRow,
    SettingsSwitch,
} from '@/layouts/settings/layout';
import { tr } from '@/lib/i18n';
import { useFeature, usePlugin } from '@/lib/plugins';
import { openSoundCheck } from '@/lib/sound-check-open';
import { useAutoSave } from '@/lib/use-auto-save';

type NotifyPrefs = {
    likes: boolean;
    comments: boolean;
    mentions: boolean;
    events: boolean;
    playing: boolean;
    deals: boolean;
    site: boolean;
    email: boolean;
    push: boolean;
    /** Лише в адміністраторів: щоденне зведення. */
    admin_digest?: boolean;
};

const NOTIFY_TYPES: { key: keyof NotifyPrefs; label: string }[] = [
    { key: 'likes', label: tr('Вподобання') },
    { key: 'comments', label: 'Коментарі' },
    { key: 'mentions', label: 'Згадки' },
    { key: 'events', label: 'Події' },
    { key: 'playing', label: 'Друзі в грі' },
    { key: 'deals', label: 'Роздачі й знижки' },
    { key: 'admin_digest', label: 'Щоденне зведення для адміністраторів' },
];

const NOTIFY_CHANNELS: { key: keyof NotifyPrefs; label: string }[] = [
    { key: 'site', label: 'На сайті' },
    { key: 'email', label: 'Пошта' },
    { key: 'push', label: 'Push' },
];

type Form = {
    quiet_enabled: boolean;
    quiet_from: string;
    quiet_to: string;
    notify: NotifyPrefs;
    notify_sections: Record<string, boolean>;
};

/** Налаштування → Сповіщення: про що, куди, коли й з яким звуком — усе на одній сторінці. */
export default function Notifications({
    quiet,
    notify,
    notifySections,
    keywords,
    news,
}: {
    quiet: { enabled: boolean; from: string; to: string };
    notify: NotifyPrefs;
    notifySections: { key: string; label: string; on: boolean }[];
    keywords: { list: string[]; max: number } | null;
    news: boolean;
}) {
    const quietOn = usePlugin('quiet_hours');
    const notifyOn = usePlugin('notify_switches');
    const playingOn = useFeature('playing');
    const activeModules = usePage().props.modules ?? [];
    const form = useForm<Form>({
        quiet_enabled: quiet.enabled,
        quiet_from: quiet.from,
        quiet_to: quiet.to,
        notify,
        notify_sections: Object.fromEntries(
            notifySections.map((s) => [s.key, s.on]),
        ),
    });
    const [saved, setSaved] = useState(form.data);
    // Перемикачі лише для розділів, що є в режимі.
    const notifyTypes = NOTIFY_TYPES.filter(
        (item) =>
            (item.key !== 'events' || activeModules.includes('events')) &&
            (item.key !== 'playing' || playingOn) &&
            (item.key !== 'deals' || activeModules.includes('games')) &&
            (item.key !== 'admin_digest' || notify.admin_digest !== undefined),
    );
    useAutoSave(form.data, saved, form.processing, () => {
        const sent = form.data;
        form.put('/settings/appearance', {
            preserveScroll: true,
            async: true,
            onSuccess: () => setSaved(sent),
        });
    });

    return (
        <>
            <Head title={tr('Сповіщення')} />
            <>
                {notifyOn && (
                    <SettingsCard
                        list
                        title={tr('Сповіщення')}
                        description={tr(
                            'Про що повідомляти. Сайт, пошта і push вмикаються окремо.',
                        )}
                    >
                        {notifyTypes.map((item) => (
                            <SettingsSwitch
                                key={item.key}
                                label={tr(item.label)}
                                checked={form.data.notify[item.key] ?? true}
                                onChange={(on) =>
                                    form.setData('notify', {
                                        ...form.data.notify,
                                        [item.key]: on,
                                    })
                                }
                            />
                        ))}
                        {notifySections.length > 0 && (
                            <>
                                <p className="-mx-4 flex items-center gap-2 border-[var(--gc-hairline)] px-4 pt-4 pb-1 text-[13px] text-white/50 sm:-mx-5 sm:px-5">
                                    <LayoutGrid className="size-3.5" />
                                    {tr('Розділи')}
                                </p>
                                {notifySections.map((item) => (
                                    <SettingsSwitch
                                        key={item.key}
                                        label={tr(item.label)}
                                        checked={
                                            form.data.notify_sections[
                                                item.key
                                            ] ?? true
                                        }
                                        onChange={(on) =>
                                            form.setData('notify_sections', {
                                                ...form.data.notify_sections,
                                                [item.key]: on,
                                            })
                                        }
                                    />
                                ))}
                            </>
                        )}
                        <p className="-mx-4 flex items-center gap-2 border-[var(--gc-hairline)] px-4 pt-4 pb-1 text-[13px] text-white/50 sm:-mx-5 sm:px-5">
                            <Bell className="size-3.5" />
                            {tr('Куди надсилати')}
                        </p>
                        {NOTIFY_CHANNELS.map((item) => (
                            <SettingsSwitch
                                key={item.key}
                                label={tr(item.label)}
                                checked={form.data.notify[item.key] ?? true}
                                onChange={(on) =>
                                    form.setData('notify', {
                                        ...form.data.notify,
                                        [item.key]: on,
                                    })
                                }
                            />
                        ))}
                    </SettingsCard>
                )}

                {quietOn && (
                    <SettingsCard
                        list
                        title={tr('Тихі години')}
                        description={tr(
                            'Без push, звуку й листів: сповіщення чекають у дзвіночку. Тривога, нагадування про події й новий вхід приходять завжди.',
                        )}
                    >
                        <SettingsSwitch
                            icon={<Moon />}
                            label={tr('Не турбувати вночі')}
                            checked={form.data.quiet_enabled}
                            onChange={(on) => form.setData('quiet_enabled', on)}
                        />
                        <SettingsRow label={tr('Від')} htmlFor="quiet-from">
                            <input
                                id="quiet-from"
                                type="time"
                                value={form.data.quiet_from}
                                onChange={(e) =>
                                    form.setData('quiet_from', e.target.value)
                                }
                                className="input-glass block h-10 rounded-lg px-3 text-sm text-white"
                            />
                        </SettingsRow>
                        <SettingsRow label={tr('До')} htmlFor="quiet-to">
                            <input
                                id="quiet-to"
                                type="time"
                                value={form.data.quiet_to}
                                onChange={(e) =>
                                    form.setData('quiet_to', e.target.value)
                                }
                                className="input-glass block h-10 rounded-lg px-3 text-sm text-white"
                            />
                        </SettingsRow>
                    </SettingsCard>
                )}
            </>
            <SettingsCard
                title={tr('Сповіщення в браузері')}
                description={tr('Push-сповіщення сайту на цьому пристрої.')}
            >
                <WebPushSettings />
            </SettingsCard>
            <SettingsCard
                list
                title={tr('Звук сповіщень')}
                description={tr(
                    'Нові повідомлення й сповіщення, поки сайт відкритий.',
                )}
            >
                <NotifySoundPicker />
                <NotifyCategorySounds />
            </SettingsCard>

            <SettingsCard
                title={tr('Мікрофон і динамік')}
                description={tr(
                    'Чи чути вас у дзвінках і голосових кімнатах, через який мікрофон і навушники.',
                )}
            >
                <Button variant="secondary" onClick={openSoundCheck}>
                    <Mic />
                    {tr('Перевірити звук')}
                </Button>
            </SettingsCard>

            <SettingsCard list title={tr('Дайджести й листи')}>
                <DigestSwitch />
                <WeeklyDigestSwitch />
                <NewsSwitch initial={news} />
            </SettingsCard>
            {keywords && (
                <KeywordAlerts keywords={keywords.list} max={keywords.max} />
            )}
        </>
    );
}
