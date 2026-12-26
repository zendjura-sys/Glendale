/** Відповідь сервера на вхід паролем: сесія або другий крок (код двофакторного захисту). */
export type SignInReply = { token?: string | null; two_factor?: boolean; ticket?: string | null };

export type SignInStep = { kind: 'token'; token: string } | { kind: 'code'; ticket: string } | { kind: 'error'; message: string };

export function nextStep(reply: SignInReply | null): SignInStep {
    if (reply?.token) return { kind: 'token', token: reply.token };
    if (reply?.two_factor && reply.ticket) return { kind: 'code', ticket: reply.ticket };
    return { kind: 'error', message: 'Сервер не повернув сесію. Спробуйте ще раз.' };
}

/** Код із застосунку-автентифікатора (6 цифр, пробіли не заважають) або резервний код. */
export function codeBody(ticket: string, raw: string): { ticket: string; code: string } | { ticket: string; recovery_code: string } | null {
    const digits = raw.replace(/\s+/g, '');
    if (/^\d{6}$/.test(digits)) return { ticket, code: digits };
    const recovery = raw.trim();
    return recovery.length >= 8 ? { ticket, recovery_code: recovery } : null;
}

/** Скільки лишилося коду з екрана: «2:05». */
export function timeLeft(expiresAt: string, now: number): string | null {
    const seconds = Math.round((Date.parse(expiresAt) - now) / 1000);
    if (!Number.isFinite(seconds) || seconds < 0) return null;
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
