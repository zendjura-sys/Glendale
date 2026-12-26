import { expect, test } from 'vite-plus/test';
import { tintColors, tintStyle } from '../../resources/js/lib/tint';

test('відбиток — чотири кольори чвертей', () => {
    // f00 0f0 00f fff
    expect(tintColors('8A8A8A__')?.length).toBe(4);
    expect(tintColors('8ADwAP__')).toEqual(['f00', '0f0', '00f', 'fff']);
});

test('зіпсований відбиток нічого не малює', () => {
    expect(tintStyle('-')).toBeUndefined();
    expect(tintStyle(null)).toBeUndefined();
    expect(tintStyle('<script>')).toBeUndefined();
    expect(String(tintStyle('8ADwAP__')?.background)).toContain(
        'data:image/bmp',
    );
});
