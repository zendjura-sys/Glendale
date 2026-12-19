import { AudioLines, BrainCircuit, Mic, MicOff } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import type { NoiseLevel } from '@/lib/noise';

export type NoiseChoice = 'off' | NoiseLevel;

const LEVELS: {
    id: NoiseChoice;
    icon: typeof Mic;
    label: () => string;
    hint: () => string;
}[] = [
    {
        id: 'off',
        icon: MicOff,
        label: () => 'Вимк.',
        hint: () => 'Без обробки — для музики й інструментів',
    },
    {
        id: 'standard',
        icon: Mic,
        label: () => 'Стандарт',
        hint: () => 'Вбудований у браузер, найлегший',
    },
    {
        id: 'rnnoise',
        icon: AudioLines,
        label: () => 'Сильний',
        hint: () => 'RNNoise: гул, вентилятор, клавіатура',
    },
    {
        id: 'deep',
        icon: BrainCircuit,
        label: () => 'Максимум',
        hint: () => 'DeepFilterNet: гасить навіть різкі звуки',
    },
];

/** Горизонтальний перемикач рівня шумодава: бігунець плавно їде між значками. Стрілки ←/→ теж працюють. */
export function NoiseSlider({
    value,
    deepReady,
    onChange,
}: {
    value: NoiseChoice;
    deepReady: boolean;
    onChange: (v: NoiseChoice) => void;
}) {
    const index = Math.max(
        0,
        LEVELS.findIndex((l) => l.id === value),
    );
    const allowed = LEVELS.filter((l) => l.id !== 'deep' || deepReady);
    const key = (e: KeyboardEvent) => {
        const at = allowed.findIndex((l) => l.id === value);
        const next =
            e.key === 'ArrowRight'
                ? allowed[at + 1]
                : e.key === 'ArrowLeft'
                  ? allowed[at - 1]
                  : undefined;
        if (next) {
            e.preventDefault();
            onChange(next.id);
        }
    };
    const current = LEVELS[index];

    return (
        <div className="grid gap-1.5">
            <div
                role="radiogroup"
                aria-label={'Шумодав'}
                onKeyDown={key}
                className="relative grid grid-cols-4 rounded-xl bg-white/[0.06] p-1"
            >
                <span
                    aria-hidden
                    className="absolute top-1 bottom-1 left-1 rounded-lg bg-[var(--gc-accent,#6b8afd)]/25 ring-1 ring-[var(--gc-accent,#6b8afd)]/60 transition-transform duration-300 ease-out motion-reduce:transition-none"
                    style={{
                        width: 'calc((100% - 0.5rem) / 4)',
                        transform: `translateX(${index * 100}%)`,
                    }}
                />
                {LEVELS.map((l, i) => {
                    const Icon = l.icon;
                    const disabled = l.id === 'deep' && !deepReady;

                    return (
                        <button
                            key={l.id}
                            type="button"
                            role="radio"
                            aria-checked={i === index}
                            tabIndex={i === index ? 0 : -1}
                            disabled={disabled}
                            title={
                                disabled
                                    ? 'Модель ще не завантажена на сервер'
                                    : l.hint()
                            }
                            onClick={() => onChange(l.id)}
                            className={[
                                'relative z-10 flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] transition-colors disabled:opacity-35',
                                i === index
                                    ? 'text-white'
                                    : 'text-white/55 hover:text-white/80',
                            ].join(' ')}
                        >
                            <Icon size={16} />
                            {l.label()}
                        </button>
                    );
                })}
            </div>
            <p className="text-[11px] text-white/45">{current.hint()}</p>
        </div>
    );
}
