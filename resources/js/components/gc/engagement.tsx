import { usePage } from '@inertiajs/react';

import { useState } from 'react';
import { toast } from 'sonner';
import { SettingsSwitch } from '@/layouts/settings/layout';
import { api } from '@/lib/api';

import { tr } from '@/lib/i18n';

const SEASON_NAMES: Record<string, () => string> = {
    newyear: () => tr('Новий рік'),
    valentine: () => tr('День закоханих'),
    easter: () => tr('Великдень'),
    independence: () => tr('День Незалежності'),
    halloween: () => tr('Хелловін'),
};

/** Перемикач рамки свята в налаштуваннях вигляду (видно лише під час свята). */
export function EventFrameSwitch() {
    const frame = usePage().props.engagement?.frame;
    const [on, setOn] = useState(frame?.on ?? false);

    if (!frame) return null;
    const season = SEASON_NAMES[frame.season]?.() ?? frame.season;

    const toggle = (next: boolean) => {
        setOn(next);
        api('PUT', '/settings/event-frame', { on: next }).catch((e) => {
            setOn(!next);
            toast.error((e as Error).message);
        });
    };

    return (
        <SettingsSwitch
            label={tr('Рамка свята на аватарі')}
            hint={tr('{season}: святкова рамка, поки триває свято', {
                season,
            })}
            checked={on}
            onChange={toggle}
        />
    );
}
