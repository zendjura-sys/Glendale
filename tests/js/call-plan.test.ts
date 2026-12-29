import { describe, expect, it } from 'vitest';
import {
    localInput,
    planNextChange,
    planPhase,
    suggestedTime,
} from '@/lib/call-plan';
import type { CallPlan } from '@/lib/call-plan';

const at = (time: string) => Date.parse(`2026-12-26T${time}:00Z`);
const plan: CallPlan = {
    starts_at: '2026-12-26T17:00:00Z',
    opens_at: '2026-12-26T16:50:00Z',
    ends_at: '2026-12-26T20:00:00Z',
    cancelled: false,
    from_event: false,
    going_ids: [],
    declined_ids: [],
    going: [],
};

describe('запланований дзвінок', () => {
    it('вхід відкривається за 10 хвилин і закривається після кінця', () => {
        expect(planPhase(plan, at('16:49'))).toBe('soon');
        expect(planPhase(plan, at('16:50'))).toBe('open');
        expect(planPhase(plan, at('20:00'))).toBe('past');
        expect(planPhase({ ...plan, cancelled: true }, at('16:55'))).toBe(
            'cancelled',
        );
        expect(planNextChange(plan, at('16:40'))).toBe(600_000);
        expect(planNextChange(plan, at('21:00'))).toBeNull();
    });

    it('пропонує рівну годину не раніше ніж за пів години', () => {
        const noon = new Date(2026, 11, 26, 12, 10).getTime();
        expect(localInput(suggestedTime(noon))).toBe('2026-12-26T13:00');
        expect(localInput(suggestedTime(noon + 30 * 60_000))).toBe(
            '2026-12-26T14:00',
        );
    });
});
