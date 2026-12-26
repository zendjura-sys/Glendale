/**
 * Непомітна перевірка для форм гостя: сервер дає задачу, браузер підбирає число, щоб SHA-256
 * починався з потрібної кількості нулів. Звичайно це частки секунди. Своя SHA-256 — бо `crypto.subtle`
 * асинхронна (на тисячах дрібних викликів у рази повільніша) і недоступна без https.
 */
const K = new Uint32Array(64);
const START = new Uint32Array(8);

// Константи SHA-256 — дробові частини коренів перших простих чисел.
(() => {
    let found = 0;
    for (let n = 2; found < 64; n++) {
        let prime = true;
        for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
        if (!prime) continue;
        if (found < 8) START[found] = (Math.sqrt(n) % 1) * 2 ** 32;
        K[found++] = (Math.cbrt(n) % 1) * 2 ** 32;
    }
})();

const W = new Uint32Array(64);
const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));

/** Перші 32 біти SHA-256 рядка з ASCII. */
export function sha256Head(text: string): number {
    const length = text.length;
    const blocks = ((length + 8) >> 6) + 1;
    const h = Uint32Array.from(START);
    for (let b = 0; b < blocks; b++) {
        for (let i = 0; i < 16; i++) {
            let word = 0;
            for (let j = 0; j < 4; j++) {
                const at = b * 64 + i * 4 + j;
                const byte =
                    at < length
                        ? text.charCodeAt(at)
                        : at === length
                          ? 0x80
                          : 0;
                word = (word << 8) | byte;
            }
            W[i] = word;
        }
        if (b === blocks - 1) W[15] = length * 8;
        for (let i = 16; i < 64; i++) {
            const a = W[i - 15];
            const c = W[i - 2];
            W[i] =
                W[i - 16] +
                (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) +
                W[i - 7] +
                (rot(c, 17) ^ rot(c, 19) ^ (c >>> 10));
        }
        let [a0, b0, c0, d0, e0, f0, g0, h0] = h;
        for (let i = 0; i < 64; i++) {
            const t1 =
                (h0 +
                    (rot(e0, 6) ^ rot(e0, 11) ^ rot(e0, 25)) +
                    ((e0 & f0) ^ (~e0 & g0)) +
                    K[i] +
                    W[i]) |
                0;
            const t2 =
                ((rot(a0, 2) ^ rot(a0, 13) ^ rot(a0, 22)) +
                    ((a0 & b0) ^ (a0 & c0) ^ (b0 & c0))) |
                0;
            h0 = g0;
            g0 = f0;
            f0 = e0;
            e0 = (d0 + t1) | 0;
            d0 = c0;
            c0 = b0;
            b0 = a0;
            a0 = (t1 + t2) | 0;
        }
        h[0] += a0;
        h[1] += b0;
        h[2] += c0;
        h[3] += d0;
        h[4] += e0;
        h[5] += f0;
        h[6] += g0;
        h[7] += h0;
    }
    return h[0];
}

const pause = () => new Promise((done) => setTimeout(done));

/** Нова розв’язана задача. Рахуємо шматками, щоб сторінка не завмирала. */
export async function solveHumanCheck(): Promise<string> {
    const response = await fetch('/human-check', {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
    });
    if (!response.ok) throw new Error('human-check');
    const { task, bits } = (await response.json()) as {
        task: string;
        bits: number;
    };
    const shift = 32 - bits;
    let rest = performance.now() + 12;
    for (let n = 0; ; n++) {
        const answer = `${task}.${n}`;
        if (sha256Head(answer) >>> shift === 0) return answer;
        if ((n & 63) === 0 && performance.now() > rest) {
            await pause();
            rest = performance.now() + 12;
        }
    }
}
