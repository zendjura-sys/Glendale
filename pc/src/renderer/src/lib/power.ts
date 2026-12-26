import { useSyncExternalStore } from 'react';

/** Дзвінок, студія ефіру, показники й повтор не змінюються ніколи: там рух і частота — це робота, а не прикраса. */
const UNTOUCHED = ['/call', '/studio', '/replay', '/hud'];

let saving = false;
const listeners = new Set<() => void>();

export const savesHere = (on: boolean, route: string): boolean => on && !UNTOUCHED.includes(route);

function set(on: boolean): void {
    const next = savesHere(on, window.location.hash.replace(/^#/, '') || '/');
    if (next === saving) return;
    saving = next;
    // Розмиття й рух вимикає styles/app.css; місце елементів лишається тим самим.
    document.documentElement.toggleAttribute('data-saver', saving);
    listeners.forEach((l) => l());
}

export function startPower(): void {
    window.gamecon.power.onChange(set);
    void window.gamecon.power.saving().then(set);
}

export const isSaving = (): boolean => saving;

export function useSaving(): boolean {
    return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), isSaving);
}

/** Фонове оновлення без зарядки — утричі рідше. Події з інших вікон і далі приходять одразу. */
export const pace = (every: number, on: boolean): number => (on ? every * 3 : every);
