import { Eye, EyeOff, Route } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    PathAbout,
    PathMark,
    pathTitle,
} from '@/components/profile/player-path';
import { SettingsCard, SettingsSwitch } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { PathRow } from '@/lib/player-path';
import { cn } from '@/lib/utils';

/** Налаштування «Моя сторінка»: увімкнути блок і сховати окремі періоди. */
export function PlayerPathSettings({
    initial,
}: {
    initial: { on: boolean; items: PathRow[] };
}) {
    const [on, setOn] = useState(initial.on);
    const [items, setItems] = useState(initial.items);
    const fail = () => toast.error(tr('Не вдалося зберегти'));
    const toggle = (value: boolean) => {
        setOn(value);
        api('PATCH', '/settings/social', { show_path: value }).catch(() => {
            setOn(!value);
            fail();
        });
    };
    const hide = (row: PathRow) => {
        const hidden = !row.hidden;
        const put = (value: boolean) =>
            setItems((list) =>
                list.map((x) =>
                    x.id === row.id ? { ...x, hidden: value } : x,
                ),
            );
        put(hidden);
        api('PATCH', `/settings/social/path/${row.id}`, { hidden }).catch(
            () => {
                put(!hidden);
                fail();
            },
        );
    };

    return (
        <SettingsCard
            title={tr('Шлях гравця')}
            description={tr(
                'Сім’ї й клани, де ви були: коли та з яким рангом. Причин виходу й покарань тут немає.',
            )}
            list
        >
            <SettingsSwitch
                icon={<Route />}
                label={tr('Показувати в профілі')}
                hint={tr('Закрита сім’я для сторонніх — без назви.')}
                checked={on}
                onChange={toggle}
            />
            {on && items.length === 0 && (
                <p className="p-4 text-sm text-white/60">
                    {tr(
                        'Щойно ви вступите в сім’ю чи клан, період з’явиться тут.',
                    )}
                </p>
            )}
            {on &&
                items.map((row) => (
                    <div
                        key={row.id}
                        className="flex items-center gap-3 px-4 py-2.5"
                    >
                        <PathMark row={row} />
                        <div
                            className={cn(
                                'min-w-0 flex-1',
                                row.hidden && 'opacity-55',
                            )}
                        >
                            <p className="truncate text-sm text-white">
                                {pathTitle(row)}
                            </p>
                            <PathAbout row={row} />
                        </div>
                        <button
                            type="button"
                            aria-pressed={row.hidden}
                            aria-label={
                                row.hidden
                                    ? tr('Показати: {name}', {
                                          name: pathTitle(row),
                                      })
                                    : tr('Сховати: {name}', {
                                          name: pathTitle(row),
                                      })
                            }
                            onClick={() => hide(row)}
                            className="grid size-11 shrink-0 place-items-center rounded-xl text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                        >
                            {row.hidden ? (
                                <EyeOff className="size-4.5" />
                            ) : (
                                <Eye className="size-4.5" />
                            )}
                        </button>
                    </div>
                ))}
        </SettingsCard>
    );
}
