import { describe, expect, it } from 'vitest';
import { encoderOf, parseEncoders, presetOf, probeArgs, recommendBitrate, uploadKbps, videoArgs } from '../src/main/encoders';

describe('кодувальники трансляції', () => {
    it('бачить апаратні кодувальники у виводі ffmpeg', () => {
        const out = ` V....D libx264              libx264 H.264 / AVC
 V....D h264_amf             AMD AMF H.264 Encoder (codec h264)
 V....D h264_nvenc           NVIDIA NVENC H.264 encoder (codec h264)
 A....D aac                  AAC (Advanced Audio Coding)`;
        expect(parseEncoders(out)).toEqual(['nvenc', 'amf', 'x264']);
        expect(parseEncoders('')).toEqual([]);
    });

    it('невідоме — процесор і баланс', () => {
        expect(encoderOf('cuda')).toBe('x264');
        expect(presetOf(undefined)).toBe('balanced');
        expect(encoderOf('qsv')).toBe('qsv');
    });

    it('аргументи під кодек і пресет', () => {
        const nv = videoArgs('nvenc', 'quality', 6000, 60);
        expect(nv.slice(0, 4)).toEqual(['-c:v', 'h264_nvenc', '-preset', 'p6']);
        expect(nv).toContain('6000k');
        expect(nv[nv.indexOf('-g') + 1]).toBe('120');
        expect(videoArgs('x264', 'speed', 3000, 30)).toContain('ultrafast');
        expect(videoArgs('amf', 'balanced', 3000, 30)).toContain('balanced');
        expect(videoArgs('qsv', 'balanced', 3000, 30)).toContain('nv12');
        expect(probeArgs('qsv')).toContain('h264_qsv');
    });

    it('порада бітрейту за інтернетом', () => {
        expect(uploadKbps(4_000_000, 4000)).toBe(8000);
        expect(recommendBitrate(50_000, 1080, 60)).toBe(6000);
        expect(recommendBitrate(50_000, 1440, 60)).toBe(8000);
        expect(recommendBitrate(5000, 1080, 60)).toBe(3500);
        expect(recommendBitrate(800, 720, 30)).toBe(1000);
    });
});
