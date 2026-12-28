import { useSyncExternalStore } from 'react';

/** Тема програми. Лежить на цьому комп’ютері: на іншому екрані людині може бути зручна інша. */
export type Theme = 'dark' | 'light' | 'system';
const KEY = 'gc-theme';
/** Поверх гри й відео світле засліпило б: накладка, показники, повтор, дзвінок і студія ефіру завжди темні. */
const ALWAYS_DARK = ['/hud', '/chat', '/reply', '/replay', '/call', '/studio', '/snip'];

export function readTheme(): Theme {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'system' ? saved : 'dark';
}

export function resolveTheme(theme: Theme, systemLight: boolean, route: string): 'dark' | 'light' {
    if (ALWAYS_DARK.includes(route)) return 'dark';
    return theme === 'light' || (theme === 'system' && systemLight) ? 'light' : 'dark';
}

const system = (): MediaQueryList => window.matchMedia('(prefers-color-scheme: light)');

function apply(): void {
    const route = window.location.hash.replace(/^#/, '') || '/';
    document.documentElement.dataset.theme = resolveTheme(readTheme(), system().matches, route);
}

const listeners = new Set<() => void>();

export function setTheme(theme: Theme): void {
    localStorage.setItem(KEY, theme);
    apply();
    listeners.forEach((l) => l());
}

/** До першого кадру; інші вікна програми дізнаються про вибір через `storage`. */
export function startTheme(): void {
    apply();
    system().addEventListener('change', apply);
    window.addEventListener('storage', (e) => {
        if (e.key !== KEY) return;
        apply();
        listeners.forEach((l) => l());
    });
}

export function useTheme(): Theme {
    return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), readTheme);
}
