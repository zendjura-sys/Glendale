import { router } from '@inertiajs/react';
import { useState } from 'react';
import { SectionsPicker } from '@/components/modes/sections-picker';
import type { OwnPlugin } from '@/components/modes/own-view';
import type {
    NetworkGoal,
    SectionsChoice,
} from '@/components/modes/sections-picker';
import { SimpleStart } from '@/components/onboarding/simple-start';
import type { SimpleStartData } from '@/components/onboarding/simple-start';
import { ModeContextSettings } from '@/components/settings/mode-context';
import { SettingsCard } from '@/layouts/settings/layout';
import { tr } from '@/lib/i18n';
import { ownKeys } from '@/lib/own-view';
import type { NetworkMode } from '@/lib/modes';

export type ModeProps = {
    modes: NetworkMode[];
    networkMode: string;
    moduleNames: Record<string, string>;
    goals?: NetworkGoal[];
    sectionsChoice?: SectionsChoice;
    simpleStart?: SimpleStartData | null;
    ownPlugins?: OwnPlugin[];
};

/** «Мій GameCon» і «Розумний режим»: які розділи взагалі є в людини. */
export function MyGameCon({
    modes,
    networkMode,
    moduleNames,
    goals = [],
    sectionsChoice,
    simpleStart,
    ownPlugins,
}: ModeProps) {
    return (
        <>
            <SettingsCard
                title={tr('Мій GameCon')}
                description={tr(
                    'Готовий режим або свій набір розділів, плюс додаткові функції поверх. Нічого не видаляється — змініть будь-коли.',
                )}
            >
                {simpleStart && (
                    <SimpleStart data={simpleStart} className="mb-5" />
                )}
                <SectionsSettings
                    modes={modes}
                    goals={goals}
                    moduleNames={moduleNames}
                    ownPlugins={ownPlugins}
                    initial={
                        sectionsChoice ?? {
                            mode: networkMode,
                            goals: [],
                            extra: [],
                        }
                    }
                />
            </SettingsCard>

            <SettingsCard
                title={tr('Розумний режим')}
                description={tr(
                    'Режим сам підлаштовується: у грі, в години, на годиннику чи ПК. Поділіться своїм набором посиланням.',
                )}
            >
                <ModeContextSettings />
            </SettingsCard>
        </>
    );
}

/** «Мій GameCon» у налаштуваннях: вибір і «Застосувати» (зберігається окремо від решти вигляду). */
function SectionsSettings({
    modes,
    goals,
    moduleNames,
    ownPlugins,
    initial,
}: {
    modes: NetworkMode[];
    goals: NetworkGoal[];
    moduleNames: Record<string, string>;
    ownPlugins?: OwnPlugin[];
    initial: SectionsChoice;
}) {
    const [value, setValue] = useState<SectionsChoice>(initial);
    const [saving, setSaving] = useState(false);
    const dirty = JSON.stringify(value) !== JSON.stringify(initial);
    const canSave = value.mode !== 'custom' || ownKeys(value, goals).length > 0;

    return (
        <div className="grid gap-4">
            <SectionsPicker
                modes={modes}
                goals={goals}
                value={value}
                onChange={setValue}
                moduleNames={moduleNames}
                ownPlugins={ownPlugins}
                compact
                layoutId="settings-mode"
            />
            <div className="flex justify-end">
                <button
                    type="button"
                    disabled={!dirty || !canSave || saving}
                    onClick={() => {
                        setSaving(true);
                        router.put('/settings/sections', value, {
                            preserveScroll: true,
                            onFinish: () => setSaving(false),
                        });
                    }}
                    className="gc-primary-btn disabled:opacity-50"
                >
                    {tr('Застосувати')}
                </button>
            </div>
        </div>
    );
}
