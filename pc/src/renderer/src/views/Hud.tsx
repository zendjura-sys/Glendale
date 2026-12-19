import { useEffect, useState } from 'react';
import type { GameProfile, Metrics } from '../../../preload';

const tone = (v: number | null, warn: number, bad: number, higherIsBetter = false): string => {
    if (v === null) return 'text-white/40';
    const x = higherIsBetter ? -v : v;
    return x >= (higherIsBetter ? -bad : bad) ? 'text-rose-400' : x >= (higherIsBetter ? -warn : warn) ? 'text-amber-300' : 'text-emerald-300';
};

/** Показники в куті гри: FPS (з 1% low), пінг, процесор, відеокарта, пам’ять — що вибрано в профілі гри. */
export function HudView() {
    const [m, setM] = useState<Metrics | null>(null);
    const [profile, setProfile] = useState<GameProfile | null>(null);
    useEffect(() => {
        const a = window.gamecon.hud.onMetrics(setM);
        const b = window.gamecon.hud.onProfile(setProfile);
        return () => {
            a();
            b();
        };
    }, []);
    const show = new Set(profile?.metrics ?? ['fps', 'ping', 'cpu', 'gpu']);
    const rows: [string, string, string][] = [];
    if (show.has('fps')) rows.push(['FPS', m?.fps != null ? `${m.fps}${m.low ? ` · ${m.low}` : ''}` : '—', tone(m?.fps ?? null, 60, 30, true)]);
    if (show.has('ping')) rows.push(['Пінг', m?.ping != null ? `${m.ping} мс` : '—', tone(m?.ping ?? null, 80, 150)]);
    if (show.has('cpu')) rows.push(['CPU', m ? `${m.cpu}%` : '—', tone(m?.cpu ?? null, 75, 92)]);
    if (show.has('gpu')) rows.push(['GPU', m?.gpu != null ? `${m.gpu}%${m.gpuTemp ? ` · ${m.gpuTemp}°` : ''}` : '—', tone(m?.gpu ?? null, 85, 97)]);
    if (show.has('ram')) rows.push(['RAM', m ? `${m.ram}%` : '—', tone(m?.ram ?? null, 80, 92)]);
    return (
        <div className="pointer-events-none h-full w-full p-1">
            <div className="inline-grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 rounded-xl bg-black/65 px-3 py-2 font-mono text-[13px] leading-tight shadow-lg ring-1 ring-white/10">
                {rows.map(([label, value, cls]) => (
                    <div key={label} className="contents">
                        <span className="text-white/55">{label}</span>
                        <span className={`text-right font-semibold tabular-nums ${cls}`}>{value}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
