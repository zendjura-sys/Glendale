import { describe, expect, it } from 'vitest';
import { lanAddresses, remoteAction, remotePage, tokenOk } from '../src/main/remote-pure';

describe('пульт студії з телефона', () => {
    it('пускає лише з правильним токеном', () => {
        expect(tokenOk('/state?t=abc123', 'abc123')).toBe(true);
        expect(tokenOk('/state?t=abc124', 'abc123')).toBe(false);
        expect(tokenOk('/state', 'abc123')).toBe(false);
        expect(tokenOk('/state?t=', '')).toBe(false);
    });

    it('дії — лише як у гарячих клавіш', () => {
        expect(remoteAction('scene:2')).toBe('scene:2');
        expect(remoteAction(' mic\n')).toBe('mic');
        expect(remoteAction('scene:0')).toBeNull();
        expect(remoteAction('rm -rf')).toBeNull();
    });

    it('адреса в домашній мережі — першою', () => {
        expect(
            lanAddresses({
                lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
                vEthernet: [{ family: 'IPv4', address: '172.20.1.5', internal: false }],
                'Wi-Fi': [
                    { family: 'IPv6', address: 'fe80::1', internal: false },
                    { family: 4, address: '192.168.1.42', internal: false },
                ],
                apipa: [{ family: 'IPv4', address: '169.254.3.3', internal: false }],
            }),
        ).toEqual(['192.168.1.42', '172.20.1.5']);
    });

    it('QR не пропонує публічні адреси або адреси поза приватними підмережами', () => {
        const addresses = ['203.0.113.5', '172.15.0.1', '172.16.0.2', '172.31.0.2', '172.32.0.2', '10.2.0.1', '10.0.0.300'];
        expect(lanAddresses({ ethernet: addresses.map((address) => ({ family: 4, address, internal: false })) }))
            .toEqual(['10.2.0.1', '172.16.0.2', '172.31.0.2']);
    });

    it('сторінка — з токеном і без зовнішніх файлів', () => {
        const html = remotePage('tok"en');
        expect(html).toContain('const T="tok\\"en"');
        expect(html).not.toMatch(/<script src|<link /);
    });
});
