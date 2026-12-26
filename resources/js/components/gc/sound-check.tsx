import { Loader2, Mic, MicOff, Play, Square, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { tr } from '@/lib/i18n';
import { SAMPLE_MS, useSoundCheck } from '@/lib/sound-check';
import type { SoundProblem } from '@/lib/sound-check';
import { applyAudioChoice } from '@/lib/voice';

const problems: Record<SoundProblem, () => string> = {
    denied: () =>
        tr(
            'Браузер не пускає до мікрофона. Дозвольте його біля адреси сайту й спробуйте ще раз.',
        ),
    missing: () =>
        tr('Мікрофона не знайдено. Під’єднайте його й спробуйте ще раз.'),
    busy: () =>
        tr(
            'Мікрофон не відповідає. Можливо, його зайняла інша програма — закрийте її й спробуйте ще раз.',
        ),
    unsupported: () => tr('Цей браузер не вміє працювати з мікрофоном.'),
};

/** «Перевірити звук»: чи чути вас і чи чуєте ви. Запис лишається в браузері. */
export default function SoundCheckDialog({ onClose }: { onClose: () => void }) {
    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogTitle>{tr('Перевірити звук')}</DialogTitle>
                <DialogDescription>
                    {tr(
                        'Скажіть щось: смужка має рухатись. Запис чуєте лише ви, він ніде не зберігається.',
                    )}
                </DialogDescription>
                <Check />
            </DialogContent>
        </Dialog>
    );
}

function Check() {
    const check = useSoundCheck((choice) => void applyAudioChoice(choice));
    const { phase, problem } = check;

    if (problem)
        return (
            <div className="grid justify-items-start gap-4">
                <p
                    role="alert"
                    className="flex gap-3 rounded-xl bg-(--gc-l2) p-4 text-sm text-(--gc-text)"
                >
                    <MicOff className="mt-0.5 size-5 shrink-0 text-(--gc-text-2)" />
                    {problems[problem]()}
                </p>
                {problem !== 'unsupported' && (
                    <Button onClick={check.retry}>
                        {tr('Спробувати ще раз')}
                    </Button>
                )}
            </div>
        );

    return (
        <div className="grid gap-5">
            <DevicePicker
                label={tr('Мікрофон')}
                devices={check.mics}
                value={check.choice.mic}
                onPick={(mic) => check.pick({ mic })}
            />
            <div className="flex items-center gap-3">
                <Mic className="size-5 shrink-0 text-(--gc-text-2)" />
                <div
                    role="meter"
                    aria-label={tr('Гучність мікрофона')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(check.level * 100)}
                    className="h-2.5 flex-1 overflow-hidden rounded-full bg-(--gc-l3)"
                >
                    <div
                        className="h-full origin-left rounded-full bg-[#3ecf8e]"
                        style={{ transform: `scaleX(${check.level})` }}
                    />
                </div>
            </div>
            {check.canPickOut && check.outs.length > 0 && (
                <DevicePicker
                    label={tr('Динамік чи навушники')}
                    devices={check.outs}
                    value={check.choice.out}
                    onPick={(out) => check.pick({ out })}
                />
            )}
            {phase === 'recording' || phase === 'playing' ? (
                <div className="flex items-center gap-3">
                    <Button variant="secondary" onClick={check.stop}>
                        <Square />
                        {tr('Зупинити')}
                    </Button>
                    <p
                        aria-live="polite"
                        className="flex items-center gap-2 text-sm text-(--gc-text-2)"
                    >
                        {phase === 'recording' ? (
                            tr('Говоріть, записуємо {n} с…', {
                                n: SAMPLE_MS / 1000,
                            })
                        ) : (
                            <>
                                <Volume2 className="size-4" />
                                {tr('Так вас чують інші')}
                            </>
                        )}
                    </p>
                </div>
            ) : (
                <Button
                    onClick={check.record}
                    disabled={phase === 'starting'}
                    className="justify-self-start"
                >
                    {phase === 'starting' ? (
                        <Loader2 className="animate-spin" />
                    ) : (
                        <Play />
                    )}
                    {tr('Записати й послухати себе')}
                </Button>
            )}
        </div>
    );
}

function DevicePicker({
    label,
    devices,
    value,
    onPick,
}: {
    label: string;
    devices: MediaDeviceInfo[];
    value: string | null;
    onPick: (id: string | null) => void;
}) {
    return (
        <label className="grid gap-1.5 text-sm font-medium text-(--gc-text)">
            {label}
            <select
                value={devices.some((d) => d.deviceId === value) ? value! : ''}
                onChange={(e) => onPick(e.target.value || null)}
                className="gc-field gc-field--select w-full min-w-0 truncate"
            >
                <option value="">{tr('Як у системі')}</option>
                {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                        {d.label || label}
                    </option>
                ))}
            </select>
        </label>
    );
}
