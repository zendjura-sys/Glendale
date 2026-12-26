import type { ReactNode } from 'react';

/** Спільне для входу й першого запуску: заголовок і лінії, що заходять у картку. */
export function Heading({ title, children }: { title: string; children: ReactNode }) {
    return (
        <header>
            <h1 className="text-[34px] leading-[1.12] font-bold tracking-[-0.02em] text-balance">{title}</h1>
            <p className="mt-2.5 max-w-[27rem] text-[15px] leading-relaxed text-white/70">{children}</p>
        </header>
    );
}

/** Шість ліній GameCon: згори заходять у картку з кодом, під нею разом повертають праворуч. */
export function MetroLines() {
    const lines = ['#7ea2ff', '#3cc6d6', '#4fce8c', '#f3c04b', '#ff8f66', '#f58ac4'];
    const gap = 17;
    return (
        <svg aria-hidden className="pc-auth__lines" width="1400" height="2400" viewBox="0 0 1400 2400" fill="none" strokeWidth="7">
            {lines.map((color, i) => {
                const x = 10 + i * gap;
                const r = 30 + (lines.length - 1 - i) * gap;
                return <path key={color} d={`M${x} 0 V1200 a${r} ${r} 0 0 0 ${r} ${r} H1400`} stroke={color} />;
            })}
        </svg>
    );
}
