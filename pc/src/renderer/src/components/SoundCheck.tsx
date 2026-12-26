import type { Room } from 'livekit-client';
import { Mic, MicOff, Play, Square } from 'lucide-react';
import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import { Button, Field, Modal, Select } from '@/components/kit';
import { type AudioChoice, SAMPLE_MS, type SoundProblem, liveAudioChoice, useSoundCheck, watchSilence } from '@/lib/sound-check';

const PROBLEMS: Record<SoundProblem, string> = {
    denied: 'Система не пускає програму до мікрофона. Дозвольте його в налаштуваннях приватності комп’ютера й спробуйте ще раз.',
    missing: 'Мікрофона не знайдено. Під’єднайте його й спробуйте ще раз.',
    busy: 'Мікрофон не відповідає. Можливо, його зайняла інша програма — закрийте її й спробуйте ще раз.',
    unsupported: 'Тут мікрофон недоступний.',
};

/** Перед підключенням: вибрані мікрофон і динамік, якщо вони досі під’єднані. */
export async function presetAudio(room: Room): Promise<void> {
    const saved = await liveAudioChoice();
    if (saved.mic || saved.out) await switchAudio(room, saved).catch(() => undefined);
}

/** Вибрали інший пристрій під час розмови — міняємо одразу. */
export async function switchAudio(room: Room | null, { mic, out }: AudioChoice): Promise<void> {
    if (!room) return;
    await room.switchActiveDevice('audioinput', mic ?? 'default', false);
    if (out || room.getActiveDevice('audiooutput')) await room.switchActiveDevice('audiooutput', out ?? 'default');
}

/** «Вас не чутно»: мікрофон у розмові ввімкнено, а звуку нема 10 секунд. */
export function useSilenceHint(room: RefObject<Room | null>, live: boolean, tell: (text: string) => void): void {
    const hint = useEffectEvent(() => tell('Вас не чутно: мікрофон увімкнено, а звуку немає. Перевірте звук.'));
    useEffect(() => {
        if (!live) return;
        return watchSilence(
            () => [...(room.current?.localParticipant.audioTrackPublications.values() ?? [])].find((p) => p.source === 'microphone')?.track,
            () => hint(),
        );
    }, [room, live]);
}

/** «Перевірити звук»: чи чути вас і чи чуєте ви. Запис лишається в пам’яті програми й зникає після закриття. */
export function SoundCheck({ onPick }: { onPick?: (choice: AudioChoice) => void }) {
    const check = useSoundCheck(onPick);
    const { phase, problem } = check;
    if (problem)
        return (
            <div className="space-y-3">
                <p role="alert" className="flex gap-3 rounded-xl bg-white/5 p-3.5 text-sm">
                    <MicOff size={18} className="mt-0.5 shrink-0 text-white/65" />
                    {PROBLEMS[problem]}
                </p>
                {problem !== 'unsupported' && <Button tone="primary" onClick={check.retry}>Спробувати ще раз</Button>}
            </div>
        );
    const busy = phase === 'recording' || phase === 'playing';
    return (
        <div className="space-y-4">
            <Devices label="Мікрофон" devices={check.mics} value={check.choice.mic} onPick={(mic) => check.pick({ mic })} />
            <div className="flex items-center gap-3">
                <Mic size={18} className="shrink-0 text-white/65" />
                <div role="meter" aria-label="Гучність мікрофона" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(check.level * 100)} className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full origin-left rounded-full bg-[#3ecf8e]" style={{ transform: `scaleX(${check.level})` }} />
                </div>
            </div>
            {check.outs.length > 0 && <Devices label="Динамік чи навушники" devices={check.outs} value={check.choice.out} onPick={(out) => check.pick({ out })} />}
            <div className="flex items-center gap-3">
                {busy ? (
                    <Button onClick={check.stop}>
                        <Square size={15} /> Зупинити
                    </Button>
                ) : (
                    <Button tone="primary" onClick={check.record} disabled={phase === 'starting'}>
                        <Play size={15} /> Записати й послухати себе
                    </Button>
                )}
                <p aria-live="polite" className="text-sm text-white/70">
                    {phase === 'recording' && `Говоріть, записуємо ${SAMPLE_MS / 1000} с…`}
                    {phase === 'playing' && 'Так вас чують інші'}
                </p>
            </div>
        </div>
    );
}

/** Кнопка, що відкриває перевірку: мікрофон не слухаємо, поки людина сама не попросить. */
export function SoundCheckButton() {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Button onClick={() => setOpen(true)}>
                <Mic size={15} /> Перевірити звук
            </Button>
            {open && <SoundCheckModal onClose={() => setOpen(false)} />}
        </>
    );
}

export function SoundCheckModal({ onClose, onPick }: { onClose: () => void; onPick?: (choice: AudioChoice) => void }) {
    return (
        <Modal title="Перевірити звук" onClose={onClose}>
            <p className="mb-4 text-sm text-white/70">Скажіть щось: смужка має рухатись. Запис чуєте лише ви, він ніде не зберігається.</p>
            <SoundCheck onPick={onPick} />
        </Modal>
    );
}

function Devices({ label, devices, value, onPick }: { label: string; devices: MediaDeviceInfo[]; value: string | null; onPick: (id: string | null) => void }) {
    return (
        <Field label={label}>
            <Select value={devices.some((d) => d.deviceId === value) ? value! : ''} onChange={(e) => onPick(e.target.value || null)}>
                <option value="">Як у системі</option>
                {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                        {d.label || label}
                    </option>
                ))}
            </Select>
        </Field>
    );
}
