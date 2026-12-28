"""Синтезує звук і музику проби, чужих записів немає: python3 sound.py <тека audio>. Потрібні numpy і ffmpeg."""
import pathlib
import subprocess
import sys

import numpy as np

SR = 44100
rng = np.random.default_rng(12)
out = pathlib.Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)


def save(name, data, peak):
    data = np.asarray(data, float)
    if data.ndim == 1:
        data = np.stack([data, data], 1)
    pcm = (data / np.abs(data).max() * peak * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-c:a", "libvorbis", "-q:a", "3", "-map_metadata", "-1", "-fflags", "+bitexact", str(out / f"{name}.ogg")], input=pcm, check=True)


def noise(seconds, low, high):
    """Шум у смузі частот; через FFT початок і кінець збігаються, тож він крутиться без стику."""
    n = int(seconds * SR)
    spectrum = np.fft.rfft(rng.normal(size=n))
    f = np.fft.rfftfreq(n, 1 / SR)
    spectrum *= 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4) / np.sqrt(np.maximum(f, 20))
    x = np.fft.irfft(spectrum, n)
    return x / np.abs(x).max()


def wave(seconds, cycles, phase=0.0):
    return 0.5 + 0.5 * np.sin(np.linspace(0, 2 * np.pi * cycles, int(seconds * SR), endpoint=False) + phase)


def tone(freq, seconds, decay, partials=((1, 1), (2, 0.35), (3, 0.12), (4.02, 0.05))):
    t = np.arange(int(seconds * SR)) / SR
    x = sum(a * np.sin(2 * np.pi * freq * k * t) * np.exp(-t * decay * (0.7 + 0.3 * k)) for k, a in partials)
    return x * np.minimum(1, t / 0.006)


note = lambda midi: 440 * 2 ** ((midi - 69) / 12)


def loop(chords, pattern, step, bass=True, pad=0.05, reverb=0.35):
    """Коротка тема по колу: перебір по акорду, бас і м'який фон. Хвости переходять на початок."""
    bar = len(pattern) * step
    n = int(bar * len(chords) * SR)
    mix = np.zeros((n, 2))

    def put(at, x, pan, gain):
        idx = (int(at * SR) + np.arange(len(x))) % n
        np.add.at(mix[:, 0], idx, x * gain * (1 - pan))
        np.add.at(mix[:, 1], idx, x * gain * pan)

    for i, chord in enumerate(chords):
        for j, p in enumerate(pattern):
            if p is not None:
                put(i * bar + j * step + rng.uniform(0, 0.012), tone(note(chord[p % len(chord)] + 12 * (p // len(chord))), 3.2, 1.5), 0.35 + 0.3 * rng.random(), 0.5 + 0.12 * rng.random())
        if bass:
            put(i * bar, tone(note(chord[0] - 12), 5, 0.8), 0.5, 0.55)
        t = np.arange(int(bar * 1.4 * SR)) / SR
        env = np.sin(np.pi * np.minimum(1, t / t[-1])) ** 1.2
        for k, m in enumerate(chord):
            put(i * bar - 0.2 * bar, env * (np.sin(2 * np.pi * note(m) * t) + np.sin(2 * np.pi * note(m) * 1.003 * t)), 0.3 + 0.2 * k, pad)
    room = np.exp(-np.arange(int(1.8 * SR)) / SR * 3.2)[:, None] * rng.normal(size=(int(1.8 * SR), 2))
    room = np.vstack([room, np.zeros((n - len(room), 2))])
    wet = np.fft.irfft(np.fft.rfft(mix, axis=0) * np.fft.rfft(room, axis=0), n, axis=0)
    return mix + reverb * wet / np.abs(wet).max() * np.abs(mix).max()


swell = wave(24, 3) ** 2
save("surf", np.stack([noise(24, 90, 900) * (0.25 + swell) + noise(24, 900, 5000) * 0.35 * np.roll(swell, SR) ** 2,
                       noise(24, 90, 900) * (0.25 + np.roll(swell, SR // 3)) + noise(24, 900, 5000) * 0.35 * np.roll(swell, SR) ** 2], 1), 0.5)
save("wind", np.stack([noise(20, 160, 520) * (0.35 + wave(20, 2) * wave(20, 3, 1)), noise(20, 160, 520) * (0.35 + wave(20, 2, 0.8) * wave(20, 3, 2))], 1), 0.32)

bell = ((1, 1), (2.0, 0.6), (2.76, 0.5), (5.4, 0.25), (8.9, 0.1))
save("chime", tone(880, 2.2, 2.2, bell), 0.4)
save("bell", tone(392, 3, 1.3, ((1, 1), (2.04, 0.5), (2.71, 0.6), (5.2, 0.3), (5.31, 0.3))), 0.45)
hit = tone(70, 0.6, 9) * 1.4 + np.pad(noise(0.25, 200, 2600) * np.exp(-np.arange(int(0.25 * SR)) / SR * 22), (0, int(0.6 * SR) - int(0.25 * SR)))
save("hit", hit, 0.6)
save("wood", tone(140, 0.7, 11, ((1, 1), (2.3, 0.7), (4.1, 0.3))) + 0.4 * np.roll(tone(110, 0.7, 14), int(0.13 * SR)), 0.5)
t = np.arange(int(1.6 * SR)) / SR
save("splash", noise(1.6, 300, 4500) * np.minimum(1, t / 0.05) * np.exp(-t * 3), 0.45)
chisel = np.zeros(int(1.4 * SR))
for at in (0.0, 0.42, 0.8):
    x = tone(2350, 0.5, 16, ((1, 1), (1.51, 0.7), (2.6, 0.4)))
    chisel[int(at * SR):int(at * SR) + len(x)] += x
save("chisel", chisel, 0.35)
glow = np.zeros(int(4 * SR))
for i, m in enumerate((62, 69, 74, 78, 81)):
    x = tone(note(m), 4 - 0.16 * i, 0.9)
    glow[int(0.16 * i * SR):][:len(x)] += x
save("name_glow", glow, 0.5)

save("shore_theme", loop([(50, 57, 62, 65), (46, 53, 58, 62), (53, 57, 60, 65), (48, 55, 60, 64)], [0, None, 2, None, 3, None, 5, None, 3, None, 2, None], 0.42), 0.42)
save("danger", loop([(38, 45, 50, 53), (38, 46, 50, 55), (37, 45, 49, 52), (38, 45, 50, 53)], [0, 1, 0, 2, 0, 1, 0, 3], 0.2, pad=0.12), 0.4)
save("road_theme", loop([(52, 59, 64, 67), (48, 55, 60, 64), (50, 57, 62, 66), (47, 54, 59, 62)], [0, None, 1, 2, None, 3, 2, None], 0.46), 0.4)
save("stone_theme", loop([(50, 57, 62, 66), (47, 54, 59, 62), (43, 50, 55, 59), (45, 52, 57, 61)], [0, None, None, 3, None, None, 4, None], 0.6, pad=0.12), 0.4)
save("evening_theme", loop([(55, 62, 67, 71), (52, 59, 64, 67), (48, 55, 60, 64), (50, 57, 62, 66)], [0, 2, 3, 5, 3, 2], 0.46), 0.4)
