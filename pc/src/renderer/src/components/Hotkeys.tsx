import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { defaultHotkeys, HOTKEYS, type HotkeyAction, hotkeyConflict, hotkeyFromPress, type HotkeyMap, type HotkeyState } from '../../../main/hotkeys';
import { hotkeyLabel } from '../../../main/studio-hotkeys';

const mac = navigator.platform.startsWith('Mac');
export const hotkeyText = (accelerator: string): string => hotkeyLabel(accelerator, mac).replace(/num(\d)$/, 'Num $1');

/** Підпис чинного поєднання для підказок; null — клавішу вимкнено. */
export function useHotkeyLabel(action: HotkeyAction): string | null {
    const [keys, setKeys] = useState<HotkeyMap>(defaultHotkeys);
    useEffect(() => {
        void window.gamecon.hotkeys?.get().then((s) => setKeys(s.keys));
        return window.gamecon.hotkeys?.onChange((s) => setKeys(s.keys));
    }, []);
    return keys[action] && hotkeyText(keys[action]);
}

/** «Клавіші»: змінити, вимкнути, повернути типові. Поки чекаємо натискання, глобальні клавіші вимкнено. */
export function HotkeyEditor() {
    const [state, setState] = useState<HotkeyState | null>(null);
    const [waiting, setWaiting] = useState<HotkeyAction | null>(null);
    const [note, setNote] = useState<string | null>(null);

    useEffect(() => void window.gamecon.hotkeys.get().then(setState), []);

    useEffect(() => {
        if (!waiting || !state) return;
        void window.gamecon.hotkeys.pause(true);
        const press = (e: KeyboardEvent): void => {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
            if (e.key === 'Escape') return setWaiting(null);
            const next = hotkeyFromPress(e);
            if (!next) return setNote('Додайте Ctrl або Alt. Окремо працюють лише клавіші F1–F24.');
            const busy = hotkeyConflict(state.keys, waiting, next);
            if (busy) return setNote(`${hotkeyText(next)} вже зайняте: «${busy}». Натисніть інше поєднання.`);
            void window.gamecon.hotkeys.set(waiting, next).then((s) => {
                setState(s);
                setNote(s.taken.includes(waiting) ? `${hotkeyText(next)} зайняла інша програма. Оберіть інше поєднання.` : null);
            });
            setWaiting(null);
        };
        window.addEventListener('keydown', press, true);
        return () => {
            window.removeEventListener('keydown', press, true);
            void window.gamecon.hotkeys.pause(false);
        };
    }, [waiting, state]);

    if (!state) return null;
    const changed = HOTKEYS.some((h) => state.keys[h.id] !== h.accelerator);

    return (
        <div>
            {HOTKEYS.map(({ id, label }) => {
                const key = state.keys[id];
                const taken = state.taken.includes(id);
                return (
                    <div key={id} className="flex min-h-11 items-center gap-2 px-3 text-sm">
                        <span className="min-w-0 flex-1">
                            {label}
                            {taken && <span className="block text-xs text-amber-300">Зайнято іншою програмою</span>}
                        </span>
                        <button
                            type="button"
                            aria-label={`${label}: ${key ? hotkeyText(key) : 'вимкнено'}. Змінити`}
                            onClick={() => {
                                setNote(null);
                                setWaiting(waiting === id ? null : id);
                            }}
                            className={`h-9 min-w-32 rounded-xl px-3 text-[13px] ${waiting === id ? 'bg-gc-accent font-medium text-gc-paper' : 'bg-ink/[0.07] hover:bg-ink/10'}`}
                        >
                            {waiting === id ? 'Натисніть клавіші' : key ? hotkeyText(key) : 'Вимкнено'}
                        </button>
                        <input
                            type="checkbox"
                            role="switch"
                            aria-label={`${label}: увімкнено`}
                            checked={key !== null}
                            onChange={() => {
                                setNote(null);
                                const usual = HOTKEYS.find((h) => h.id === id)!.accelerator;
                                const busy = key ? null : hotkeyConflict(state.keys, id, usual);
                                if (busy) return setNote(`${hotkeyText(usual)} вже зайняте: «${busy}». Натисніть «Вимкнено» й задайте інше.`);
                                void window.gamecon.hotkeys.set(id, key ? null : usual).then(setState);
                            }}
                            className="accent-gc-accent"
                        />
                    </div>
                );
            })}
            <p role="status" className="px-3 pt-1 text-xs text-amber-300 empty:hidden">
                {note}
            </p>
            <div className="flex items-center justify-between gap-3 px-3 pt-2">
                <p className="text-xs text-ink/65">Працюють і в грі. Лише у вікні GameCon: Ctrl+K — пошук і дії, Ctrl+Tab — останні чати (гортайте, не відпускаючи Ctrl).</p>
                {changed && (
                    <button type="button" onClick={() => (setNote(null), void window.gamecon.hotkeys.reset().then(setState))} className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] hover:bg-ink/5">
                        <RotateCcw size={14} /> Повернути типові
                    </button>
                )}
            </div>
        </div>
    );
}
