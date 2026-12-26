import { ArrowLeft, Mic } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Heading, MetroLines } from '@/components/AuthFrame';
import { hotkeyText } from '@/components/Hotkeys';
import { SoundCheck } from '@/components/SoundCheck';
import { Button } from '@/components/kit';
import { canAutostart, useSettings } from '@/lib/layout';
import { HOTKEYS, type HotkeyAction, type HotkeyState } from '../../../main/hotkeys';

type Step = 'sound' | 'keys' | 'start';
const TITLES: Record<Step, string> = { sound: 'Звук', keys: 'Гарячі клавіші', start: 'Запуск' };
const MAIN_KEYS: HotkeyAction[] = ['show', 'mute', 'talk', 'shot'];

/** Перші кроки після встановлення: звук, клавіші, автозапуск. Чого на комп’ютері немає — того кроку немає. */
export function IntroView({ onDone }: { onDone: () => void }) {
    const [steps, setSteps] = useState<Step[] | null>(null);
    const [keys, setKeys] = useState<{ id: string; label: string; keys: string }[]>([]);
    const [at, setAt] = useState(0);
    const card = useRef<HTMLHeadingElement>(null);

    useEffect(() => {
        void Promise.all([window.gamecon.hotkeys.get(), navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? []]).then(([state, devices]) => {
            const list = workingKeys(state);
            setKeys(list);
            const found: Step[] = [...(devices.some((d) => d.kind === 'audioinput') ? (['sound'] as const) : []), ...(list.length ? (['keys'] as const) : []), ...(canAutostart ? (['start'] as const) : [])];
            if (found.length) setSteps(found);
            else onDone();
        });
        // Список кроків складаємо один раз.
    }, []);
    useEffect(() => card.current?.focus(), [at, steps]);

    if (!steps) return null;
    const step = steps[at];
    const last = at === steps.length - 1;

    return (
        <div className="pc-auth">
            <div className="pc-auth__grid">
                <section className="pc-auth__side">
                    <Heading title="Налаштуймо програму">Це займе хвилину. Усе можна змінити згодом у налаштуваннях.</Heading>
                    <ol className="pc-auth__steps">
                        {steps.map((s, i) => (
                            <li key={s} aria-current={i === at ? 'step' : undefined} className={`${i < at ? 'is-done' : i > at ? 'is-next' : ''} ${i === steps.length - 1 ? 'is-last' : ''}`}>
                                {TITLES[s]}
                            </li>
                        ))}
                    </ol>
                    <button type="button" onClick={onDone} className="pc-auth__second">
                        Пропустити
                    </button>
                </section>
                <div className="relative">
                    <MetroLines />
                    <section aria-labelledby="intro-step" className="pc-auth__card">
                        <h2 id="intro-step" ref={card} tabIndex={-1} className="text-[20px] font-bold outline-none">
                            {step === 'sound' ? 'Чи добре вас чути?' : step === 'keys' ? 'Керуйте, не виходячи з гри' : 'Відкривати разом із комп’ютером?'}
                        </h2>
                        <div key={step} className="mt-2 flex-1 text-[14.5px] leading-relaxed text-white/75">
                            {step === 'sound' ? <SoundStep /> : step === 'keys' ? <KeysStep keys={keys} /> : <StartStep />}
                        </div>
                        <div className="mt-5 flex gap-2.5">
                            {at > 0 && (
                                <button type="button" onClick={() => setAt(at - 1)} className="pc-auth__second !mt-0 !h-12">
                                    <ArrowLeft size={17} /> Назад
                                </button>
                            )}
                            <button type="button" onClick={() => (last ? onDone() : setAt(at + 1))} className="h-12 flex-1 rounded-xl bg-gc-action text-[15px] font-semibold text-white transition hover:brightness-110">
                                {last ? 'Готово' : 'Далі'}
                            </button>
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}

/** Клавіші, що справді діють: не вимкнені й не зайняті іншою програмою. */
const workingKeys = (state: HotkeyState): { id: string; label: string; keys: string }[] =>
    MAIN_KEYS.flatMap((id) => {
        const accelerator = state.taken.includes(id) ? null : state.keys[id];
        return accelerator ? [{ id, label: HOTKEYS.find((h) => h.id === id)!.label, keys: hotkeyText(accelerator) }] : [];
    });

/** Мікрофон вмикаємо лише після кнопки. */
function SoundStep() {
    const [on, setOn] = useState(false);
    return (
        <>
            <p className="mb-4">Скажіть щось і послухайте себе. Запис чуєте лише ви, він ніде не зберігається.</p>
            {on ? (
                <SoundCheck />
            ) : (
                <Button onClick={() => setOn(true)}>
                    <Mic size={16} /> Перевірити мікрофон
                </Button>
            )}
        </>
    );
}

function KeysStep({ keys }: { keys: { id: string; label: string; keys: string }[] }) {
    return (
        <>
            <p>Ці клавіші діють і тоді, коли на екрані гра.</p>
            <dl className="mt-3 divide-y divide-white/[0.07]">
                {keys.map((k) => (
                    <div key={k.id} className="flex min-h-12 items-center justify-between gap-4">
                        <dt className="text-white/90">{k.label}</dt>
                        <dd>
                            <kbd className="rounded-lg bg-white/10 px-2.5 py-1.5 font-sans text-[13px] font-semibold whitespace-nowrap text-white">{k.keys}</kbd>
                        </dd>
                    </div>
                ))}
            </dl>
        </>
    );
}

function StartStep(): ReactNode {
    const [settings, save] = useSettings();
    const tray = navigator.platform.startsWith('Mac') ? 'у рядку меню' : 'біля годинника';
    return (
        <>
            <p>GameCon тихо чекатиме {tray}: ви не пропустите дзвінок чи повідомлення.</p>
            <label className="mt-4 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-white/[0.06] px-4 text-[15px] text-white hover:bg-white/10">
                <input type="checkbox" checked={settings?.launchAtLogin ?? false} onChange={(e) => void save({ launchAtLogin: e.target.checked })} className="size-[18px] accent-gc-accent" />
                Запускати разом із комп’ютером
            </label>
        </>
    );
}
