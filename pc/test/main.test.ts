import { describe, expect, it } from 'vitest';
import { deepLink, dotPixels, isApiPath, isAppPath, newer, pingResult, pingTarget } from '../src/main/pure';

describe('newer — порівняння версій оновлення', () => {
    it('числа, а не рядки', () => {
        expect(newer('1.2611.10', '1.2611.9')).toBe(true);
        expect(newer('1.2611.9', '1.2611.10')).toBe(false);
        expect(newer('1.2612.0', '1.2611.99')).toBe(true);
    });
    it('та сама версія — не новіша; бракує частини — нуль', () => {
        expect(newer('1.2611.1', '1.2611.1')).toBe(false);
        expect(newer('1.2611.1.1', '1.2611.1')).toBe(true);
        expect(newer('1.2611', '1.2611.0')).toBe(false);
    });
});

describe('dotPixels — червона крапка на значку', () => {
    const size = 16;
    const px = dotPixels(size);
    const alpha = (x: number, y: number): number => px[(y * size + x) * 4 + 3];

    it('розмір size×size×4 (BGRA)', () => {
        expect(px.length).toBe(size * size * 4);
        expect([...px.subarray(0, 3)]).toEqual([0x45, 0x45, 0xed]);
    });
    it('центр непрозорий, кути прозорі, коло симетричне', () => {
        expect(alpha(8, 8)).toBe(255);
        expect(alpha(0, 0)).toBe(0);
        expect(alpha(15, 15)).toBe(0);
        expect(alpha(3, 7)).toBe(alpha(12, 8));
    });
    it('інший розмір теж працює', () => expect(dotPixels(32).length).toBe(32 * 32 * 4));
});

describe('isApiPath — що вікно може попросити в API з токеном', () => {
    it('лише /api/…', () => {
        expect(isApiPath('/api/v1/messages')).toBe(true);
        expect(isApiPath('/api/v1/site/feed?page=2')).toBe(true);
        expect(isApiPath('/admin')).toBe(false);
        expect(isApiPath('https://evil.example/api/')).toBe(false);
        expect(isApiPath(null)).toBe(false);
        expect(isApiPath(42)).toBe(false);
    });
    it('не виходить за межі /api через «..»', () => {
        expect(isApiPath('/api/../admin')).toBe(false);
        expect(isApiPath('/api/v1/../../logout')).toBe(false);
        expect(isApiPath('/api/v1/search?q=..')).toBe(true);
    });
});

describe('isAppPath / deepLink — сторінки програми', () => {
    it('відносні шляхи так, чужі адреси ні', () => {
        expect(isAppPath('/families/alpha')).toBe(true);
        expect(isAppPath('//evil.example')).toBe(false);
        expect(isAppPath('https://evil.example')).toBe(false);
        expect(isAppPath(undefined)).toBe(false);
    });
    it('--open=… з аргументів запуску', () => {
        expect(deepLink(['GameCon.exe', '--hidden', '--open=/messages/5'])).toBe('/messages/5');
        expect(deepLink(['GameCon.exe', '--open=https://evil.example'])).toBeNull();
        expect(deepLink(['GameCon.exe'])).toBeNull();
    });
});

describe('pingTarget / pingResult — пінг до RP-сервера', () => {
    it('адреси клієнтів і типові порти', () => {
        expect(pingTarget('play.nova-rp.com:22005')).toEqual({ host: 'play.nova-rp.com', port: 22005 });
        expect(pingTarget('fivem://connect/45.12.1.9:30120')).toEqual({ host: '45.12.1.9', port: 30120 });
        expect(pingTarget('rp.example.com', 'altv')).toEqual({ host: 'rp.example.com', port: 7788 });
        expect(pingTarget('rp.example.com')).toBeNull();
    });
    it('без локальної мережі й сміття', () => {
        expect(pingTarget('192.168.1.5:22005')).toBeNull();
        expect(pingTarget('127.0.0.1:30120')).toBeNull();
        expect(pingTarget('localhost:30120')).toBeNull();
        expect(pingTarget('evil host:1')).toBeNull();
        expect(pingTarget(42)).toBeNull();
    });
    it('медіана й втрати', () => {
        expect(pingResult([40, null, 60, 50])).toEqual({ ping_ms: 50, loss_pct: 25 });
        expect(pingResult([null, null])).toBeNull();
    });
});
