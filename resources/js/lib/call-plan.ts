/** Запланований дзвінок у чаті. Без імпортів: той самий файл читає ПК. */
export type CallPlan = {
    starts_at: string;
    /** Із цієї хвилини можна зайти (за 10 хвилин до початку). */
    opens_at: string;
    ends_at: string;
    cancelled: boolean;
    /** Час і назва — від події сім’ї, клану чи спільноти. */
    from_event: boolean;
    going_ids: number[];
    declined_ids: number[];
    going: {
        id: number;
        name: string;
        username: string;
        avatar_url: string | null;
    }[];
};

export type CallPlanPhase = 'soon' | 'open' | 'past' | 'cancelled';

export function planPhase(plan: CallPlan, now: number): CallPlanPhase {
    if (plan.cancelled) return 'cancelled';
    if (now >= Date.parse(plan.ends_at)) return 'past';

    return now >= Date.parse(plan.opens_at) ? 'open' : 'soon';
}

/** За скільки мілісекунд картка зміниться сама; null — уже ніколи. */
export function planNextChange(plan: CallPlan, now: number): number | null {
    const phase = planPhase(plan, now);
    if (phase === 'soon') return Date.parse(plan.opens_at) - now;

    return phase === 'open' ? Date.parse(plan.ends_at) - now : null;
}

/** «2026-12-26T19:30» за годинником пристрою — для поля дати й часу. */
export function localInput(time: number): string {
    const d = new Date(time);
    const two = (v: number) => String(v).padStart(2, '0');

    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Найближча рівна година, до якої ще понад пів години. */
export function suggestedTime(now: number): number {
    const hour = new Date(now + 90 * 60_000);
    hour.setMinutes(0, 0, 0);

    return hour.getTime();
}
