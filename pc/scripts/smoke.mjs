// Чи відкривається зібрана програма: запускає її, чекає на текст у головному вікні й зберігає знімок.
// Запуск: node scripts/smoke.mjs <шлях до програми> [аргументи]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [bin, ...args] = process.argv.slice(2);
const PORT = 9337;
const profile = mkdtempSync(join(tmpdir(), 'gamecon-smoke-'));
const child = spawn(bin, [...args, `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`], { stdio: ['ignore', 'inherit', 'inherit'] });
let exited = null;
child.on('exit', (code) => (exited = code ?? 'signal'));
child.on('error', (e) => (exited = e.message));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Одна команда DevTools до сторінки. */
function send(url, method, params = {}) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(url);
        const timer = setTimeout(() => reject(new Error(`${method}: немає відповіді`)), 15_000);
        ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
        ws.onerror = () => reject(new Error(`${method}: з’єднання не вдалося`));
        ws.onmessage = (e) => {
            const data = JSON.parse(e.data);
            if (data.id !== 1) return;
            clearTimeout(timer);
            ws.close();
            resolve(data.result);
        };
    });
}

let text = '';
for (let i = 0; i < 60 && exited === null && text.length < 20; i++) {
    await wait(1000);
    try {
        const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
        const page = pages.find((p) => p.type === 'page' && p.url.includes('index.html'));
        if (!page) continue;
        const { result } = await send(page.webSocketDebuggerUrl, 'Runtime.evaluate', { expression: 'document.body.innerText' });
        text = String(result?.value ?? '').trim();
        if (text.length < 20) continue;
        await wait(2000);
        const shot = await send(page.webSocketDebuggerUrl, 'Page.captureScreenshot', { format: 'png' }).catch(() => null);
        if (shot?.data) writeFileSync('dist/smoke.png', Buffer.from(shot.data, 'base64'));
    } catch {
        // Програма ще запускається.
    }
}

const ok = exited === null && text.length >= 20;
console.log(ok ? `Програма відкрилася:\n${text}` : `Програма не відкрилася (код виходу: ${exited ?? 'немає'}, текст: «${text}»)`);
child.kill();
process.exit(ok ? 0 : 1);
