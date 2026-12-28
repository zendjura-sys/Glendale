import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

// Виконуємо той самий worklet, який завантажує Chromium, без мікрофона й пристрою виводу.
function pcm() {
    let processor: { process: (inputs: never[], outputs: Float32Array[][]) => void; port: { onmessage: (msg: { data: ArrayBuffer }) => void } };
    runInNewContext(readFileSync('src/renderer/src/studio/pcm-worklet.js', 'utf8'), {
        AudioWorkletProcessor: class { port = {}; },
        registerProcessor: (_: string, P: new () => typeof processor) => { processor = new P(); },
    });
    return {
        push(samples: number[]) { processor.port.onmessage({ data: new Int16Array(samples).buffer }); },
        read() {
            const output = [new Float32Array(128), new Float32Array(128)];
            processor.process([], [output]);
            return output;
        },
    };
}

it('PCM16: незалежні стереоканали без змішування програм', () => {
    const one = pcm();
    const two = pcm();
    one.push(Array(1920).fill([-32768, 16384]).flat());
    two.push(Array(3840).fill(8192));
    const [l, r] = one.read();
    expect(l[0]).toBe(-1);
    expect(r[127]).toBe(0.5);
    expect(two.read()[0][0]).toBe(0.25);
});

it('черга обмежена, застарілі семпли відкидаються', () => {
    const channel = pcm();
    channel.push([...Array(4000).fill(1), ...Array(9600).fill(16384)]);
    expect(channel.read()[0][0]).toBe(0.5);
});

it('короткий сигнал програється один раз, далі тиша', () => {
    const channel = pcm();
    channel.push([16384, 0]);
    const frames = Array.from({ length: 24 }, () => channel.read()[0][0]);
    expect(frames.filter(Boolean)).toEqual([0.5]);
});
