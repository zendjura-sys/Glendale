import { router, usePage } from '@inertiajs/react';
import { MonitorPlay, Radio } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SettingsSwitch } from '@/layouts/settings/layout';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

/** Позначає <html> класом gc-streamer: особисте ([data-private]) розмивається. */
export function useStreamerMode() {
    const on = usePage().props.auth?.user?.streamer_mode === true;

    useEffect(() => {
        document.documentElement.classList.toggle('gc-streamer', on);
    }, [on]);
}

function save(data: Record<string, boolean>, done: () => void) {
    router.patch('/settings/streamer-mode', data, {
        preserveScroll: true,
        preserveState: true,
        onFinish: done,
    });
}

/** «Режим стримера»: пошта, номер, тексти листування й сповіщень на екрані розмиті. */
export function StreamerModeSwitch() {
    const plugin = usePlugin('streamer_mode');
    const user = usePage().props.auth.user;
    const saved = (user?.streamer_mode_manual ?? user?.streamer_mode) === true;
    const savedAuto = user?.streamer_mode_auto !== false;
    const [pending, setPending] = useState<boolean | null>(null);
    const [pendingAuto, setPendingAuto] = useState<boolean | null>(null);
    if (!plugin) return null;

    return (
        <>
            <SettingsSwitch
                icon={<MonitorPlay />}
                label={tr('Режим стримера')}
                hint={tr(
                    'Пошта, номер, тексти листування й сповіщень розмиті — можна показувати екран на стрімі',
                )}
                checked={pending ?? saved}
                onChange={(on) => {
                    setPending(on);
                    save({ streamer_mode: on }, () => setPending(null));
                }}
            />
            <SettingsSwitch
                icon={<Radio />}
                label={tr('Вмикати під час мого ефіру')}
                hint={tr(
                    'Поки йде ваш LiveCast чи GameCast, режим стримера вмикається сам на сайті, у застосунку й на ПК',
                )}
                checked={pendingAuto ?? savedAuto}
                onChange={(on) => {
                    setPendingAuto(on);
                    save({ streamer_mode_auto: on }, () =>
                        setPendingAuto(null),
                    );
                }}
            />
        </>
    );
}
