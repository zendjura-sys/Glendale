import { ArrowRight, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BASIC_SETTINGS } from '../../../main/pure';
import type { Settings } from '../../../preload';
import { Button } from '@/components/kit';
import { api } from '@/lib/api';
import { canAutostart } from '@/lib/layout';
import { useMe } from '@/lib/me';
import { setTheme, type Theme, useTheme } from '@/lib/theme';

type Change = { label: string; from: string; to: string };
const URL = '/api/v1/site/settings/defaults/pc';
const THEMES: Record<Theme, string> = { dark: 'Темна', light: 'Світла', system: 'Як у системі' };
const OVERLAY: Record<Settings['overlay'], string> = { auto: 'Авто', always: 'Завжди поверх', off: 'Вимкнено' };

export const SAVER: Record<Settings['saver'], string> = { auto: 'Сама, коли без зарядки', always: 'Завжди', never: 'Ніколи' };

/** Те, що зберігає цей комп’ютер, а не акаунт. */
export function localChanges(theme: Theme, settings: Settings): Change[] {
    const same = [...settings.modules].sort().join() === [...BASIC_SETTINGS.modules].sort().join();
    return [
        theme !== 'dark' && { label: 'Тема', from: THEMES[theme], to: THEMES.dark },
        !same && { label: 'Модулі програми', from: 'Свої', to: 'Типові' },
        settings.overlay !== BASIC_SETTINGS.overlay && { label: 'Оверлей у грі', from: OVERLAY[settings.overlay], to: OVERLAY[BASIC_SETTINGS.overlay] },
        settings.saver !== BASIC_SETTINGS.saver && { label: 'Берегти батарею', from: SAVER[settings.saver], to: SAVER[BASIC_SETTINGS.saver] },
        settings.launchAtLogin && canAutostart && { label: 'Запускати разом із комп’ютером', from: 'Увімкнено', to: 'Вимкнено' },
    ].filter((c): c is Change => c !== false);
}

/** «Повернути типові» внизу налаштувань: список змін, підтвердження, а після — «Повернути», доки налаштування відкриті. */
export function ResetDefaults({ settings, update, onDone }: { settings: Settings; update: (patch: Partial<Settings>) => void; onDone: () => void }) {
    const { me, reload } = useMe();
    const theme = useTheme();
    const [server, setServer] = useState<Change[]>([]);
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState<string | null>(null);
    const [back, setBack] = useState<{ theme: Theme; settings: Partial<Settings> } | null>(null);
    useEffect(() => {
        let alive = true;
        api<{ changes: Change[] }>('GET', URL)
            .then((d) => alive && setServer(d.changes))
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [me]);
    const changes = [...localChanges(theme, settings), ...server];

    const run = async (work: () => Promise<void>): Promise<void> => {
        setBusy(true);
        setFailed(null);
        try {
            await work();
            await reload();
            onDone();
        } catch (e) {
            setFailed((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    const reset = () =>
        run(async () => {
            await api('POST', URL);
            const { overlay, launchAtLogin, modules, saver } = settings;
            setBack({ theme, settings: { overlay, launchAtLogin, modules, saver } });
            setTheme('dark');
            update(BASIC_SETTINGS);
            setAsking(false);
        });
    const undo = () =>
        run(async () => {
            if (!back) return;
            await api('POST', `${URL}/undo`);
            setTheme(back.theme);
            update(back.settings);
            setBack(null);
        });

    if (back && changes.length === 0)
        return (
            <div role="status" className="mt-6 flex items-center gap-3 rounded-2xl bg-ink/[0.025] p-3.5 text-sm ring-1 ring-ink/5">
                <span className="flex-1">{failed ?? 'Типові налаштування повернуто.'}</span>
                <Button disabled={busy} onClick={() => void undo()}>
                    Повернути
                </Button>
            </div>
        );
    if (changes.length === 0) return null;
    return (
        <div className="mt-6 rounded-2xl bg-ink/[0.025] p-3.5 ring-1 ring-ink/5">
            {!asking ? (
                <div className="flex items-center gap-3">
                    <p className="flex-1 text-xs text-ink/65">Щось пішло не так? Поверніть вигляд програми до початкового. Акаунт, приватність і сповіщення не зміняться.</p>
                    <Button onClick={() => setAsking(true)}>
                        <RotateCcw size={14} /> Повернути типові
                    </Button>
                </div>
            ) : (
                <>
                    <h3 className="text-sm font-semibold">Повернути типові?</h3>
                    <p className="mt-0.5 text-xs text-ink/65">Ось що зміниться. Одразу після цього все можна повернути.</p>
                    <ul className="my-3 divide-y divide-ink/10">
                        {changes.map((c) => (
                            <li key={c.label} className="flex flex-wrap items-center gap-x-2 py-2 text-sm">
                                <span className="flex-1 font-medium">{c.label}</span>
                                <span className="text-ink/65">{c.from}</span>
                                <ArrowRight size={13} aria-label="стане" className="text-ink/65" />
                                <span>{c.to}</span>
                            </li>
                        ))}
                    </ul>
                    {failed && <p className="mb-2 text-xs text-rose-300">{failed}</p>}
                    <div className="flex justify-end gap-2">
                        <Button onClick={() => setAsking(false)}>Скасувати</Button>
                        <Button tone="primary" disabled={busy} onClick={() => void reset()}>
                            Повернути типові
                        </Button>
                    </div>
                </>
            )}
        </div>
    );
}
