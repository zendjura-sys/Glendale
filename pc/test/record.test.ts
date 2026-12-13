import { describe, expect, it } from 'vitest';
import { TRACKS, MAX_AUDIO_APPS, finalFormat, muxArgs, recordingOf, recordName, splitDue } from '../src/main/record-pure';

describe('запис студії', () => {
    it('налаштування за замовчуванням і захист від сміття', () => {
        expect(recordingOf(undefined)).toEqual({ format: 'mkv', tracks: false, splitMin: 0, folder: undefined });
        expect(recordingOf({ format: 'avi', tracks: 'yes', splitMin: 7, folder: '' })).toEqual({ format: 'mkv', tracks: false, splitMin: 0, folder: undefined });
        expect(recordingOf({ format: 'mp4', tracks: true, splitMin: 30, folder: 'D:\\Rec' })).toEqual({ format: 'mp4', tracks: true, splitMin: 30, folder: 'D:\\Rec' });
    });

    it('WebM з доріжками стає MKV', () => {
        expect(finalFormat('webm', 2)).toBe('mkv');
        expect(finalFormat('webm', 0)).toBe('webm');
        expect(finalFormat('mp4', 3)).toBe('mp4');
    });

    it('доріжки: мікс першою, далі окремі з назвами; відео без перекодування', () => {
        const a = muxArgs('v.webm', [{ path: 'm.webm', title: 'Мікрофон' }, { path: 'd.webm', title: 'Звук ПК' }], 'mkv', 'out.mkv');
        expect(a.filter((x) => x === '-i')).toHaveLength(3);
        expect(a.join(' ')).toContain('-map 0:v:0 -map 0:a:0? -map 1:a:0? -map 2:a:0?');
        expect(a.join(' ')).toContain('-c:v copy -c:a copy');
        expect(a).toContain('title=Звук ПК');
        expect(a.at(-1)).toBe('out.mkv');
        const mp4 = muxArgs('v.webm', [], 'mp4', 'o.mp4').join(' ');
        expect(mp4).toContain('-c:a aac');
        expect(mp4).toContain('+faststart');
    });

    it('назви всіх семи доріжок зберігаються у MKV та MP4', () => {
        const names = [...TRACKS.map((t) => t.label), 'Game.exe', 'Discord.exe', 'Spotify.exe'];
        expect(names).toHaveLength(TRACKS.length + MAX_AUDIO_APPS);
        for (const format of ['mp4', 'mkv'] as const) {
            const args = muxArgs('v', names.map((title, i) => ({ title, path: String(i) })), format, 'out');
            const key = format === 'mp4' ? 'handler_name' : 'title';
            ['Мікс', ...names].forEach((title, i) => {
                expect(args[args.indexOf(`-metadata:s:a:${i}`) + 1]).toBe(`${key}=${title}`);
            });
        }
    });

    it('імена частин і час нарізки', () => {
        const d = new Date(2026, 11, 12, 21, 5);
        expect(recordName(d, 1, 'mkv')).toBe('GameCon 2026-12-12 21-05.mkv');
        expect(recordName(d, 3, 'mp4')).toBe('GameCon 2026-12-12 21-05 (3).mp4');
        expect(splitDue(0, 29 * 60_000, 30)).toBe(false);
        expect(splitDue(0, 30 * 60_000, 30)).toBe(true);
        expect(splitDue(0, 10 ** 9, 0)).toBe(false);
    });
});
