import { BookOpenText } from 'lucide-react';
import { useState } from 'react';
import { SettingsCard, SettingsSwitch } from '@/layouts/settings/layout';
import { readEasyReading, saveEasyReading } from '@/lib/device-prefs';
import { tr } from '@/lib/i18n';

/** «Легке читання»: шрифт GC Read і просторіші рядки. Діє одразу, на цьому пристрої. */
export function EasyReadingCard() {
    const [on, setOn] = useState(readEasyReading);

    return (
        <SettingsCard title={tr('Читання')}>
            <SettingsSwitch
                icon={<BookOpenText />}
                label={tr('Легке читання')}
                hint={tr(
                    'Шрифт із виразними літерами й більші проміжки. Допомагає при дислексії. Діє на цьому пристрої.',
                )}
                checked={on}
                onChange={(next) => {
                    setOn(next);
                    saveEasyReading(next);
                }}
            />
            {/* Приклад завжди цим шрифтом: видно ще до ввімкнення. */}
            <p
                className="gc-solid-2 mt-3 rounded-xl p-4 text-base text-white"
                style={{
                    fontFamily: "'GC Read'",
                    letterSpacing: '0.02em',
                    lineHeight: 1.65,
                }}
            >
                {tr(
                    'Щойно зібрали групу на контракт. Їдемо о 21:30, є ще 2 місця.',
                )}
            </p>
        </SettingsCard>
    );
}
