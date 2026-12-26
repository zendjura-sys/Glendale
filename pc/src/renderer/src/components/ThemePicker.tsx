import { MonitorCog, Moon, Sun } from 'lucide-react';
import { setTheme, useTheme } from '@/lib/theme';

const THEMES = [
    { key: 'dark', label: 'Темна', icon: Moon },
    { key: 'light', label: 'Світла', icon: Sun },
    { key: 'system', label: 'Як у системі', icon: MonitorCog },
] as const;

/** «Тема» в налаштуваннях: діє одразу в усіх вікнах програми. */
export function ThemePicker() {
    const theme = useTheme();
    return (
        <div role="radiogroup" aria-label="Тема" className="grid grid-cols-3 gap-1.5">
            {THEMES.map((t) => (
                <button
                    key={t.key}
                    type="button"
                    role="radio"
                    aria-checked={theme === t.key}
                    onClick={() => setTheme(t.key)}
                    className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm ring-1 transition ${theme === t.key ? 'bg-gc-accent/20 text-ink ring-gc-accent/40' : 'text-ink/65 ring-ink/5 hover:bg-ink/5'}`}
                >
                    <t.icon size={16} strokeWidth={1.75} aria-hidden />
                    {t.label}
                </button>
            ))}
        </div>
    );
}
