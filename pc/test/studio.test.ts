import { describe, expect, it } from 'vitest';
import { browserSourceUrl, hotkeyLabel, parseStudioAction, STUDIO_HOTKEYS } from '../src/main/studio-hotkeys';
import { autoScene, bgraToRgba, counterText, healthWarnings, parseFfmpegProgress, nextIndex, replayKeep, resolveTransition, formatClock, resetTimer, timerSeconds, timerText, toggleTimer, transitionFrame } from '../src/renderer/src/studio/pure';

describe('студія: таймер і лічильник', () => {
    it('формат часу', () => {
        expect(formatClock(75)).toBe('1:15');
        expect(formatClock(3725)).toBe('1:02:05');
        expect(formatClock(5, true)).toBe('0:00:05');
        expect(formatClock(-3)).toBe('0:00');
    });

    it('зворотний відлік не йде нижче нуля, не запущений — показує початок', () => {
        expect(timerSeconds({ mode: 'down', duration: 300 }, 1_000_000)).toBe(300);
        expect(timerSeconds({ mode: 'down', duration: 300, startedAt: 1_000_000 }, 1_060_000)).toBe(240);
        expect(timerSeconds({ mode: 'down', duration: 10, startedAt: 0 }, 60_000)).toBe(0);
        expect(timerSeconds({ mode: 'up', startedAt: 0 }, 90_500)).toBe(90);
    });

    it('пауза зупиняє час, повторний пуск продовжує з того ж місця', () => {
        let t = toggleTimer({ mode: 'up' }, 0);
        t = toggleTimer(t, 10_000); // пауза на 10 с
        expect(timerSeconds(t, 50_000)).toBe(10);
        t = toggleTimer(t, 50_000); // продовжити
        expect(timerSeconds(t, 55_000)).toBe(15);
        expect(timerSeconds(resetTimer(t), 55_000)).toBe(0);
    });

    it('підписи з {t} і {n}', () => {
        expect(timerText({ mode: 'down', duration: 300, text: 'Початок через {t}' }, 0)).toBe('Початок через 5:00');
        expect(timerText({ mode: 'down', duration: 65 }, 0)).toBe('1:05');
        expect(counterText({ value: 7, text: 'Перемог: {n}' })).toBe('Перемог: 7');
        expect(counterText({ value: 3, text: 'Перемог' })).toBe('Перемог 3');
        expect(counterText({})).toBe('0');
    });
});

describe('студія: переходи', () => {
    it('затемнення: нова сцена проявляється', () => {
        expect(transitionFrame('fade', 0, 1920).to.alpha).toBe(0);
        expect(transitionFrame('fade', 1, 1920).to.alpha).toBe(1);
    });

    it('зсув і виїзд: нова сцена заходить справа', () => {
        expect(transitionFrame('slide', 0, 1920)).toEqual({ from: { x: -0, alpha: 1 }, to: { x: 1920, alpha: 1 } });
        expect(transitionFrame('slide', 1, 1920)).toEqual({ from: { x: -1920, alpha: 1 }, to: { x: 0, alpha: 1 } });
        expect(transitionFrame('swipe', 0.5, 1000)).toEqual({ from: { x: 0, alpha: 1 }, to: { x: 500, alpha: 1 } });
    });

    it('зріз — одразу нова сцена', () => {
        expect(transitionFrame('cut', 0, 1920)).toEqual({ from: { x: 0, alpha: 0 }, to: { x: 0, alpha: 1 } });
    });
});

describe('гарячі клавіші студії', () => {
    it('без повторів і не перетинаються з клавішами програми (Ctrl+Shift)', () => {
        const keys = STUDIO_HOTKEYS.map((h) => h.accelerator);
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys.every((k) => k.includes('+Alt+'))).toBe(true);
    });

    it('кожна дія розбирається', () => {
        for (const h of STUDIO_HOTKEYS) expect(parseStudioAction(h.action)).not.toBeNull();
        expect(parseStudioAction('scene:3')).toEqual({ kind: 'scene', index: 2 });
        expect(parseStudioAction('source:1')).toEqual({ kind: 'source', index: 0 });
        expect(parseStudioAction('mic')).toEqual({ kind: 'mic' });
        expect(parseStudioAction('scene:0')).toBeNull();
        expect(parseStudioAction('rm -rf')).toBeNull();
    });

    it('підпис для людини', () => {
        expect(hotkeyLabel('CommandOrControl+Alt+1')).toBe('Ctrl+Alt+1');
        expect(hotkeyLabel('CommandOrControl+Alt+T', true)).toBe('⌘+Alt+T');
    });
});

describe('автоперемикач сцен', () => {
    const ids = ['g', 'b', 'cs'];
    const auto = { enabled: true, game: 'g', idle: 'b', rules: [{ match: 'counter-strike', scene: 'cs' }, { match: 'dota', scene: 'gone' }] };

    it('вимкнений — нічого не робить', () => {
        expect(autoScene({ ...auto, enabled: false }, 'GTA V', ids)).toBeNull();
        expect(autoScene(undefined, null, ids)).toBeNull();
    });

    it('правило за назвою гри важливіше за «гру у фокусі»', () => {
        expect(autoScene(auto, 'Counter-Strike 2', ids)).toBe('cs');
        expect(autoScene(auto, 'GTA V', ids)).toBe('g');
    });

    it('правило з видаленою сценою пропускається', () => {
        expect(autoScene(auto, 'Dota 2', ids)).toBe('g');
    });

    it('без гри — «Перерва» або нічого', () => {
        expect(autoScene(auto, null, ids)).toBe('b');
        expect(autoScene({ ...auto, idle: '' }, null, ids)).toBeNull();
    });
});

describe('переходи: стінгер і свій для сцени', () => {
    it('стінгер змінює сцену в точці зрізу', () => {
        expect(transitionFrame('stinger', 0.2, 1920, 0.4)).toEqual({ from: { x: 0, alpha: 1 }, to: { x: 0, alpha: 0 } });
        expect(transitionFrame('stinger', 0.5, 1920, 0.4)).toEqual({ from: { x: 0, alpha: 0 }, to: { x: 0, alpha: 1 } });
    });

    it('свій перехід сцени важливіший за загальний', () => {
        const global = { kind: 'slide' as const, duration: 400 };
        expect(resolveTransition(global, undefined, false)).toEqual({ kind: 'slide', duration: 400 });
        expect(resolveTransition(global, { transitionKind: 'fade', transitionMs: 900 }, false)).toEqual({ kind: 'fade', duration: 900 });
        expect(resolveTransition(global, { transitionKind: 'cut' }, false)).toEqual({ kind: 'cut', duration: 400 });
        // Тривалість без свого виду — не враховується.
        expect(resolveTransition(global, { transitionMs: 900 }, false)).toEqual({ kind: 'slide', duration: 400 });
    });

    it('стінгер без відео — затемнення', () => {
        expect(resolveTransition({ kind: 'stinger', duration: 400 }, undefined, false).kind).toBe('fade');
        expect(resolveTransition({ kind: 'stinger', duration: 400 }, undefined, true).kind).toBe('stinger');
    });
});

describe('медіа: плейлист', () => {
    it('по черзі, а в кінці — повтор або стоп', () => {
        expect(nextIndex(0, 3, false)).toBe(1);
        expect(nextIndex(2, 3, false)).toBeNull();
        expect(nextIndex(2, 3, true)).toBe(0);
        expect(nextIndex(0, 1, true)).toBe(0);
        expect(nextIndex(0, 0, true)).toBeNull();
    });
});

describe('джерело «Браузер»', () => {
    it('лише http(s), без схеми — https', () => {
        expect(browserSourceUrl('streamelements.com/overlay/1')).toBe('https://streamelements.com/overlay/1');
        expect(browserSourceUrl('http://localhost:3000/a')).toBe('http://localhost:3000/a');
        expect(browserSourceUrl('file:///C:/secret.txt')).toBeNull();
        expect(browserSourceUrl('javascript:alert(1)')).toBeNull();
        expect(browserSourceUrl('   ')).toBeNull();
    });

    it('кадр BGRA → RGBA', () => {
        const dst = new Uint8ClampedArray(8);
        bgraToRgba(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), dst);
        expect([...dst]).toEqual([3, 2, 1, 4, 7, 6, 5, 8]);
    });
});

describe('панель статистики', () => {
    it('розбирає рядок ffmpeg', () => {
        expect(parseFfmpegProgress('frame= 1200 fps= 60 q=-1.0 size= 4096kB time=00:00:20.00 bitrate=2500.4kbits/s dup=0 drop=3 speed=0.97x')).toEqual({ drop: 3, dup: 0, speed: 0.97, kbps: 2500.4 });
        expect(parseFfmpegProgress('Input #0, matroska,webm')).toBeNull();
    });

    const ok = { fps: 60, targetFps: 60, lagFrames: 0, cpu: 30, diskFreeGb: 200, recording: false, streaming: true, sendKbps: 6000, targetKbps: 6000, ffmpeg: { drop: 0, dup: 0, speed: 1, kbps: 6000 } };

    it('усе добре — без попереджень', () => {
        expect(healthWarnings(ok)).toEqual([]);
    });

    it('попереджає про кодування, мережу, FPS, процесор і диск', () => {
        const w = healthWarnings({ ...ok, fps: 30, cpu: 95, recording: true, diskFreeGb: 2, sendKbps: 2000, ffmpeg: { drop: 12, dup: 0, speed: 0.8, kbps: 2000 } });
        expect(w).toHaveLength(6);
        expect(w[0]).toContain('не встигає');
    });

    it('без ефіру не лякає мережею', () => {
        expect(healthWarnings({ ...ok, streaming: false, sendKbps: 0, ffmpeg: null })).toEqual([]);
    });
});

describe('буфер повтору студії', () => {
    it('тримає достатньо шматків для обраної тривалості', () => {
        expect(replayKeep(30, 10_000)).toBe(4);
        expect(replayKeep(120, 10_000)).toBe(13);
        expect(replayKeep(45, 10_000)).toBe(6);
    });
    it('обмежує дивні значення', () => {
        expect(replayKeep(Number.NaN, 10_000)).toBe(4);
        expect(replayKeep(5, 10_000)).toBe(2);
        expect(replayKeep(10_000, 10_000)).toBe(31);
    });
    it('гаряча клавіша повтору розпізнається', () => {
        expect(parseStudioAction('replay')).toEqual({ kind: 'replay' });
    });
});
