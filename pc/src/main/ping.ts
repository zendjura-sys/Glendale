import { Socket } from 'node:net';
import { pingResult, pingTarget } from './pure';

/**
 * Пінг до RP-сервера: час TCP-з’єднання (відмова з’єднання теж означає, що відповідь дійшла — це коректний RTT).
 * Чотири заміри з паузою, тайм-аут — втрата.
 */
function once(host: string, port: number, timeout = 2000): Promise<number | null> {
    return new Promise((resolve) => {
        const socket = new Socket();
        const started = process.hrtime.bigint();
        const done = (ok: boolean): void => {
            socket.destroy();
            resolve(ok ? Number(process.hrtime.bigint() - started) / 1e6 : null);
        };
        socket.setTimeout(timeout);
        socket.once('connect', () => done(true));
        socket.once('timeout', () => done(false));
        socket.once('error', (e: NodeJS.ErrnoException) => done(e.code === 'ECONNREFUSED' || e.code === 'ECONNRESET'));
        socket.connect(port, host);
    });
}

export async function pingServer(connect: unknown, multiplayer?: string): Promise<{ ping_ms: number; loss_pct: number } | null> {
    const target = pingTarget(connect, multiplayer);
    if (!target) return null;
    const samples: (number | null)[] = [];
    for (let i = 0; i < 4; i++) {
        samples.push(await once(target.host, target.port));
        await new Promise((r) => setTimeout(r, 150));
    }
    return pingResult(samples);
}
