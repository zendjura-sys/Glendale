import { describe, expect, it } from 'vitest';
import { codeBody, nextStep, timeLeft } from '../src/renderer/src/lib/sign-in';

describe('вхід паролем', () => {
    it('веде до сесії, другого кроку або зрозумілої помилки', () => {
        expect(nextStep({ token: 'a' })).toEqual({ kind: 'token', token: 'a' });
        expect(nextStep({ two_factor: true, ticket: 't' })).toEqual({ kind: 'code', ticket: 't' });
        expect(nextStep(null).kind).toBe('error');
    });

    it('розрізняє код автентифікатора й резервний код', () => {
        expect(codeBody('t', '123 456')).toEqual({ ticket: 't', code: '123456' });
        expect(codeBody('t', ' abcde-fghij ')).toEqual({ ticket: 't', recovery_code: 'abcde-fghij' });
        expect(codeBody('t', '123')).toBeNull();
    });

    it('показує, скільки діє код', () => {
        const now = Date.parse('2026-12-26T10:00:00Z');
        expect(timeLeft('2026-12-26T10:02:05Z', now)).toBe('2:05');
        expect(timeLeft('2026-12-26T09:59:00Z', now)).toBeNull();
    });
});
