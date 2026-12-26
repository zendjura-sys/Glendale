import { Volume2, VolumeX, X, RotateCcw, SlidersHorizontal, Headphones } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { IconButton } from '@/components/ui';
import { type StudioConfig } from './engine';
import { type AudioFx, fxParams } from './pure';
import { useEscape } from '@/lib/escape';

export function Channel({ label, icon, level, channel, onChange, onRestart, mic = false }: { label: string; icon: ReactNode; level: number; channel: StudioConfig['mic']; onChange: () => void; onRestart?: () => void; mic?: boolean }) {
    const [fxOpen, setFxOpen] = useState(false);
    const fxOn = fxActive(channel.fx);
    return (
        <div className="mb-2 flex items-center gap-2">
            <span className="flex w-28 shrink-0 items-center gap-1.5 text-xs text-ink/70">
                {icon} {label}
            </span>
            <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-ink/10">
                <div className="absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-400 via-yellow-300 to-rose-500 transition-[width] duration-100" style={{ width: `${channel.muted ? 0 : level * 100}%` }} />
            </div>
            <input type="range" min={0} max={2} step={0.05} value={channel.gain} onChange={(e) => ((channel.gain = Number(e.target.value)), onChange())} className="w-24 accent-gc-accent" aria-label={`Гучність: ${label}`} />
            <IconButton label={`Фільтри звуку: ${label}`} active={fxOn} onClick={() => setFxOpen(true)}>
                <SlidersHorizontal size={14} />
            </IconButton>
            <IconButton label={channel.muted ? 'Увімкнути' : 'Вимкнути звук'} active={channel.muted} onClick={() => ((channel.muted = !channel.muted), onChange())}>
                {channel.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </IconButton>
            <IconButton label={channel.monitor ? `Не чути в навушниках: ${label}` : `Слухати в навушниках: ${label}`} active={!!channel.monitor} onClick={() => ((channel.monitor = !channel.monitor), onChange())}>
                <Headphones size={14} />
            </IconButton>
            {fxOpen && <AudioFxDialog label={label} channel={channel} mic={mic} onChange={onChange} onRestart={onRestart} onClose={() => setFxOpen(false)} />}
        </div>
    );
}

/** Чи змінює щось ланцюжок фільтрів (шумозаглушення мікрофона — типово увімкнене, не рахуємо). */
function fxActive(fx: AudioFx | undefined): boolean {
    const p = fxParams(fx);
    return p.gate.on || p.comp.ratio > 1 || p.limiter.ratio > 1 || p.delay > 0 || p.eq.some((g) => g !== 0);
}

/** Фільтри звуку каналу: шумозаглушення, noise gate, компресор, лімітер, еквалайзер, затримка. */
function AudioFxDialog({ label, channel, mic, onChange, onRestart, onClose }: { label: string; channel: StudioConfig['mic']; mic: boolean; onChange: () => void; onRestart?: () => void; onClose: () => void }) {
    const fx = (channel.fx ??= {});
    const gate = fx.gate ?? { on: false, threshold: -45 };
    const comp = fx.comp ?? { on: false, threshold: -24, ratio: 4 };
    const eq = fx.eq ?? { low: 0, mid: 0, high: 0 };
    const set = (patch: Partial<AudioFx>): void => {
        Object.assign(fx, patch);
        onChange();
    };
    const slider = (name: string, value: number, min: number, max: number, step: number, apply: (v: number) => void, unit: string, disabled = false): ReactNode => (
        <label className={`flex items-center gap-2 text-xs ${disabled ? 'text-ink/65' : 'text-ink/70'}`}>
            <span className="w-24 shrink-0">{name}</span>
            <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => apply(Number(e.target.value))} className="min-w-0 flex-1 accent-gc-accent" />
            <span className="w-14 text-right text-[11px] text-ink/65 tabular-nums">
                {value > 0 && unit === 'дБ' && name !== 'Поріг' ? '+' : ''}
                {value} {unit}
            </span>
        </label>
    );
    const block = 'space-y-1.5 rounded-xl bg-ink/[0.03] p-2.5 ring-1 ring-ink/[0.06]';
    const toggle = (title: string, on: boolean, flip: (v: boolean) => void, hint?: string): ReactNode => (
        <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={on} onChange={(e) => flip(e.target.checked)} className="accent-gc-accent" />
            {title}
            {hint && <span className="text-[11px] font-normal text-ink/65">{hint}</span>}
        </label>
    );
    useEscape(onClose);
    return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
            <div className="w-[520px] max-w-[94%] rounded-2xl bg-gc-pop p-4 ring-1 ring-ink/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-3 flex items-center">
                    <h2 className="flex-1 font-semibold">Фільтри звуку · {label}</h2>
                    <IconButton label="Закрити" onClick={onClose}>
                        <X size={16} />
                    </IconButton>
                </div>
                <div className="max-h-[70vh] space-y-2 overflow-y-auto">
                    {mic && (
                        <div className={block}>
                            {toggle('Шумозаглушення', fx.noise !== false, (v) => (set({ noise: v }), onRestart?.()), 'клавіатура, вентилятор, фон')}
                            {fx.noise !== false && (
                                <div className="flex gap-1 pl-6">
                                    {(
                                        [
                                            ['standard', 'Звичайне'],
                                            ['rnnoise', 'RNNoise — сильніше'],
                                        ] as const
                                    ).map(([id, label]) => (
                                        <button
                                            key={id}
                                            type="button"
                                            aria-pressed={(fx.noiseLevel ?? 'standard') === id}
                                            onClick={() => (set({ noiseLevel: id }), onRestart?.())}
                                            className={`rounded-md px-2 py-1 text-[11px] ring-1 ${(fx.noiseLevel ?? 'standard') === id ? 'bg-gc-accent/20 text-ink ring-gc-accent/50' : 'text-ink/70 ring-ink/10 hover:bg-ink/5'}`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    <div className={block}>
                        {toggle('Noise gate', gate.on, (v) => set({ gate: { ...gate, on: v } }), 'тиша, поки ви мовчите')}
                        {slider('Поріг', gate.threshold, -80, 0, 1, (v) => set({ gate: { ...gate, threshold: v } }), 'дБ', !gate.on)}
                    </div>
                    <div className={block}>
                        {toggle('Компресор', comp.on, (v) => set({ comp: { ...comp, on: v } }), 'рівняє тихе й гучне')}
                        {slider('Поріг', comp.threshold, -60, 0, 1, (v) => set({ comp: { ...comp, threshold: v } }), 'дБ', !comp.on)}
                        {slider('Співвідношення', comp.ratio, 1, 20, 0.5, (v) => set({ comp: { ...comp, ratio: v } }), ': 1', !comp.on)}
                    </div>
                    <div className={block}>{toggle('Лімітер', !!fx.limiter, (v) => set({ limiter: v }), 'не дає звуку перевантажитись (−1 дБ)')}</div>
                    <div className={block}>
                        <div className="text-sm font-medium">Еквалайзер</div>
                        {slider('Низькі', eq.low, -12, 12, 1, (v) => set({ eq: { ...eq, low: v } }), 'дБ')}
                        {slider('Середні', eq.mid, -12, 12, 1, (v) => set({ eq: { ...eq, mid: v } }), 'дБ')}
                        {slider('Високі', eq.high, -12, 12, 1, (v) => set({ eq: { ...eq, high: v } }), 'дБ')}
                    </div>
                    <div className={block}>
                        <div className="text-sm font-medium">Затримка синхронізації</div>
                        {slider('Затримка', fx.delay ?? 0, 0, 1000, 10, (v) => set({ delay: v }), 'мс')}
                        <p className="text-[11px] text-ink/65">Якщо голос випереджає картинку з камери — додайте затримку.</p>
                    </div>
                </div>
                {fxActive(channel.fx) && (
                    <button type="button" onClick={() => ((channel.fx = { noise: fx.noise, noiseLevel: fx.noiseLevel }), onChange())} className="mt-3 flex items-center gap-1 text-xs text-ink/65 hover:text-ink">
                        <RotateCcw size={11} /> Скинути фільтри
                    </button>
                )}
            </div>
        </div>
    );
}
