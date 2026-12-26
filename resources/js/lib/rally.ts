// Терміновий збір сім’ї: спільне для сайту й програми ПК (без імпортів із «@/»).

export type Rally = {
    id: number;
    place: string;
    note: string | null;
    family: { id: number; slug: string; name: string; tag: string };
    author: string;
    href: string;
    on_map: boolean;
    created_at: string;
    expires_at: string;
    /** Моя відповідь; null — ще не відповідали. */
    my: 'going' | 'cant' | null;
    own: boolean;
    can_close: boolean;
    going: { id: number; name: string; avatar_url: string | null }[];
    cant: number;
};

export type RallyState = {
    rally: Rally | null;
    can_call: boolean;
    wait_until: string | null;
    places: { id: number; title: string }[];
    /** Скільком прийшло сповіщення — лише у відповіді на виклик. */
    called?: number;
};

/** Скільки повних хвилин лишилося; 0 — збір уже закрито. Більше 15 не буває: годинник пристрою може відставати. */
export function rallyMinutes(until: string, now: number): number {
    return Math.min(
        15,
        Math.max(0, Math.ceil((Date.parse(until) - now) / 60_000)),
    );
}
