// Мінімальний клієнт API ботів GameCon: підпис взаємодій, підпис вебхуків і REST-запити.
import { createHmac, createPublicKey, timingSafeEqual, verify } from 'node:crypto';

export const API = process.env.GAMECON_API ?? 'https://gamecon.online/api/bot/v10';

/** Ed25519: X-Signature-Ed25519 від (X-Signature-Timestamp + сире тіло), ключ — з порталу (hex). */
export function verifyInteraction(rawBody, signature, timestamp, publicKeyHex) {
    if (!signature || !timestamp || !publicKeyHex) return false;
    try {
        const key = createPublicKey({
            key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKeyHex, 'hex')]),
            format: 'der',
            type: 'spki',
        });
        return verify(null, Buffer.concat([Buffer.from(timestamp), rawBody]), key, Buffer.from(signature, 'hex'));
    } catch {
        return false;
    }
}

/** Вебхук подій: X-GameCon-Signature = "sha256=" + HMAC-SHA256(секрет, "timestamp.тіло"). */
export function verifyWebhook(rawBody, signature, timestamp, secret) {
    if (!signature || !timestamp || !secret) return false;
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false; // захист від повторів
    const expected = 'sha256=' + createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
}

/** REST-запит від імені бота. reason — причина для журналу групи (модерація). */
export async function api(method, path, body, reason) {
    const headers = { Authorization: `Bot ${process.env.GAMECON_TOKEN}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(reason);
    const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.status === 429) {
        const wait = Number(res.headers.get('Retry-After') ?? 1);
        await new Promise((r) => setTimeout(r, wait * 1000));
        return api(method, path, body, reason);
    }
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
}

/** Надіслати повідомлення в канал у будь-який час (не у відповідь на взаємодію). */
export const send = (channelId, message) =>
    api('POST', `/channels/${channelId}/messages`, typeof message === 'string' ? { content: message } : message);

/** Типи відповідей на взаємодію. */
export const Reply = { PONG: 1, MESSAGE: 4, DEFER: 5, ACK_BUTTON: 6, UPDATE: 7 };

/** Прапорець «бачить лише той, хто викликав». */
export const EPHEMERAL = 64;
