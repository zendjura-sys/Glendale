import { router, usePage } from '@inertiajs/react';
import { Gauge, Signal } from 'lucide-react';
import { useState } from 'react';
import { SettingsSwitch } from '@/layouts/settings/layout';
import { syncDataSaverFlag } from '@/lib/data-saver';
import { tr } from '@/lib/i18n';

/** «Економія трафіку»: фото в стрічці по дотику, відео й живий фон не грають самі. */
export function DataSaverSwitch() {
    const user = usePage().props.auth.user;
    const saved = user?.data_saver === true;
    const savedAuto = user?.data_saver_auto !== false;
    const [pending, setPending] = useState<boolean | null>(null);
    const [pendingAuto, setPendingAuto] = useState<boolean | null>(null);
    const patch = (data: Record<string, boolean>, done: () => void) =>
        router.patch('/settings/data-saver', data, {
            preserveScroll: true,
            preserveState: true,
            onFinish: done,
        });

    return (
        <>
            <SettingsSwitch
                icon={<Gauge />}
                label={tr('Економія трафіку')}
                hint={tr(
                    'Фото в стрічці завантажуються по дотику, відео й живий фон не грають самі, голосові — у нижчій якості',
                )}
                checked={pending ?? saved}
                onChange={(on) => {
                    setPending(on);
                    syncDataSaverFlag(on);
                    patch({ data_saver: on }, () => setPending(null));
                }}
            />
            <SettingsSwitch
                icon={<Signal />}
                label={tr('Сама в мобільній мережі')}
                hint={tr(
                    'Економія вмикається, коли телефон на мобільному інтернеті чи повільному з’єднанні',
                )}
                checked={pendingAuto ?? savedAuto}
                onChange={(on) => {
                    setPendingAuto(on);
                    patch({ data_saver_auto: on }, () => setPendingAuto(null));
                }}
            />
        </>
    );
}
