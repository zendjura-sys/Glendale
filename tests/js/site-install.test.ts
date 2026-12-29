import { expect, it } from 'vitest';
import {
    isEmbedded,
    isTime,
    offerFor,
} from '../../resources/js/lib/site-install';

const DAY = 86_400_000;
const pc = {
    device: 'windows' as const,
    appReady: true,
    canPrompt: true,
    installed: false,
    embedded: false,
};

it('що пропонуємо на кожному пристрої', () => {
    expect(offerFor(pc)).toBe('prompt');
    // Firefox і Safari на комп’ютері події не надсилають — кнопки немає.
    expect(offerFor({ ...pc, canPrompt: false })).toBeNull();
    expect(offerFor({ ...pc, installed: true })).toBeNull();
    expect(offerFor({ ...pc, device: 'android' })).toBe('app');
    expect(offerFor({ ...pc, device: 'android', appReady: false })).toBe(
        'prompt',
    );
    expect(offerFor({ ...pc, device: 'ios', canPrompt: false })).toBe('iphone');
    expect(offerFor({ ...pc, device: 'ios', embedded: true })).toBeNull();
});

it('з третього візиту, після закриття — 90 днів тиші', () => {
    expect(isTime(2, null, DAY)).toBe(false);
    expect(isTime(3, null, DAY)).toBe(true);
    expect(isTime(9, DAY, 90 * DAY)).toBe(false);
    expect(isTime(9, DAY, 92 * DAY)).toBe(true);
});

it('браузер усередині іншого застосунку', () => {
    const safari =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
    expect(isEmbedded(safari)).toBe(false);
    expect(isEmbedded(`${safari} Instagram 350.0`)).toBe(true);
});
