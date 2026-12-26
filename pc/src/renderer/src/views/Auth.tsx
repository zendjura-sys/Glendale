import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, RefreshCw } from 'lucide-react';
import QRCode from 'qrcode';
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { GcIdLogo } from '@/components/GcId';
import { Field, Input } from '@/components/kit';
import { codeBody, nextStep, type SignInReply, timeLeft } from '@/lib/sign-in';

type Start = { id: string; secret: string; code: string; qr: string; expires_at: string };
type PhoneStatus = 'loading' | 'pending' | 'denied' | 'expired' | 'error';

const SITE = 'https://gamecon.online';
const DEVICE = 'GameCon для ПК';

/**
 * Вхід. Головний спосіб — телефон (QR + число, 2FA вже пройдено там), другий — пошта й пароль.
 * QR лишається на місці в обох випадках: ліворуч змінюються лише кроки на форму.
 * Токен одразу йде в Main (зашифрованим).
 */
export function AuthView() {
    const phone = usePhoneSignIn();
    const [password, setPassword] = useState(false);

    return (
        <div className="pc-auth">
            <div className="pc-auth__grid">
                <section key={password ? 'password' : 'phone'} className="pc-auth__side">
                    <GcIdLogo size={24} className="-ml-1 self-start" />
                    {password ? <PasswordForm onBack={() => setPassword(false)} /> : <PhoneSteps code={phone.status === 'pending' ? (phone.start?.code ?? null) : null} onPassword={() => setPassword(true)} />}
                </section>
                <div className="relative">
                    <MetroLines />
                    <QrPanel {...phone} />
                </div>
            </div>
            <p className="pc-auth__foot">
                Ще немає GC ID?{' '}
                <a href={`${SITE}/register`} target="_blank" rel="noreferrer">
                    Створити на сайті
                </a>
            </p>
        </div>
    );
}

function usePhoneSignIn() {
    const [start, setStart] = useState<Start | null>(null);
    const [qr, setQr] = useState<string | null>(null);
    const [status, setStatus] = useState<PhoneStatus>('loading');
    const [error, setError] = useState<string | null>(null);

    const begin = useCallback(async (): Promise<void> => {
        setStatus('loading');
        setError(null);
        const res = await window.gamecon.request<Start>('POST', '/api/v1/auth/phone');
        if (!res.ok) {
            setStatus('error');
            setError(res.message);
            return;
        }
        setQr(await QRCode.toDataURL(res.data.qr, { margin: 0, width: 560, color: { dark: '#10131c', light: '#ffffff' } }));
        setStart(res.data);
        setStatus('pending');
    }, []);

    useEffect(() => {
        void begin();
    }, [begin]);

    useEffect(() => {
        if (!start || status !== 'pending') return;
        const timer = window.setInterval(async () => {
            const res = await window.gamecon.request<{ status?: string; token?: string }>('GET', `/api/v1/auth/phone/${start.id}?secret=${encodeURIComponent(start.secret)}&device=${encodeURIComponent(DEVICE)}`);
            if (!res.ok) return;
            if (res.data.token) {
                window.clearInterval(timer);
                await window.gamecon.session.save(res.data.token);
            } else if (res.data.status === 'denied' || res.data.status === 'expired') {
                setStatus(res.data.status);
            }
        }, 2000);
        return () => window.clearInterval(timer);
    }, [start, status]);

    // Людина повернулася до вікна, а код уже застарів — новий готуємо самі.
    useEffect(() => {
        if (status !== 'expired') return;
        const renew = (): void => void begin();
        window.addEventListener('focus', renew);
        return () => window.removeEventListener('focus', renew);
    }, [status, begin]);

    return { start, qr, status, error, begin };
}

function Heading({ title, children }: { title: string; children: ReactNode }) {
    return (
        <header>
            <h1 className="text-[34px] leading-[1.12] font-bold tracking-[-0.02em] text-balance">{title}</h1>
            <p className="mt-2.5 max-w-[27rem] text-[15px] leading-relaxed text-white/70">{children}</p>
        </header>
    );
}

/** Кроки — станції однієї лінії: порядок тут справжній. */
function PhoneSteps({ code, onPassword }: { code: string | null; onPassword: () => void }) {
    return (
        <>
            <Heading title="Увійдіть телефоном">Наведіть камеру на код праворуч. Пароль не потрібен.</Heading>
            <ol className="pc-auth__steps">
                <li>Відкрийте застосунок GameCon</li>
                <li>
                    Меню <span className="text-white/65">→</span> «Сканувати QR для входу»
                </li>
                <li className="is-last">
                    Оберіть на телефоні число
                    <b aria-live="polite">{code ?? '··'}</b>
                </li>
            </ol>
            <button type="button" onClick={onPassword} className="pc-auth__second no-drag">
                <KeyRound size={17} strokeWidth={1.9} /> Увійти з паролем
            </button>
        </>
    );
}

function PasswordForm({ onBack }: { onBack: () => void }) {
    const [email, setEmail] = useState('');
    const [secret, setSecret] = useState('');
    const [code, setCode] = useState('');
    const [ticket, setTicket] = useState<string | null>(null);
    const [shown, setShown] = useState(false);
    const [caps, setCaps] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const alive = useRef(true);
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);

    const submit = async (e: FormEvent): Promise<void> => {
        e.preventDefault();
        if (busy) return;
        const confirm = ticket ? codeBody(ticket, code) : null;
        if (ticket && !confirm) return setError('Введіть 6 цифр із застосунку-автентифікатора або резервний код.');
        if (!ticket && (!email.trim() || !secret)) return setError('Введіть пошту й пароль.');
        setBusy(true);
        setError(null);
        const res = confirm
            ? await window.gamecon.request<SignInReply>('POST', '/api/v1/auth/two-factor', { ...confirm, device: DEVICE })
            : await window.gamecon.request<SignInReply>('POST', '/api/v1/auth/login', { email: email.trim(), password: secret, device: DEVICE });
        if (!alive.current) return;
        setBusy(false);
        if (!res.ok) return setError(res.message);
        const step = nextStep(res.data);
        if (step.kind === 'token') return void window.gamecon.session.save(step.token);
        if (step.kind === 'error') return setError(step.message);
        setSecret('');
        setTicket(step.ticket);
    };

    return (
        <>
            {ticket ? (
                <Heading title="Підтвердьте вхід">Введіть код із застосунку-автентифікатора або один із резервних кодів.</Heading>
            ) : (
                <Heading title="Увійдіть з паролем">Ті самі пошта й пароль, що на сайті GameCon.</Heading>
            )}
            <form onSubmit={(e) => void submit(e)} noValidate className="no-drag mt-6 flex w-full max-w-[24rem] flex-col gap-3.5">
                {ticket ? (
                    <Field key="code" label="Код підтвердження">
                        <Input value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="one-time-code" maxLength={40} className="!h-12 !text-[17px] tracking-[0.12em] tabular-nums" />
                    </Field>
                ) : (
                    <>
                        <Field label="Пошта">
                            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus autoComplete="username" spellCheck={false} className="!h-12 !text-[15px]" />
                        </Field>
                        <div className="relative">
                            <Field label="Пароль">
                                <Input
                                    type={shown ? 'text' : 'password'}
                                    value={secret}
                                    onChange={(e) => setSecret(e.target.value)}
                                    onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))}
                                    onBlur={() => setCaps(false)}
                                    autoComplete="current-password"
                                    className="!h-12 !pr-12 !text-[15px]"
                                />
                            </Field>
                            <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Сховати пароль' : 'Показати пароль'} aria-pressed={shown} className="absolute right-1 bottom-1 grid size-10 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white">
                                {shown ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                        </div>
                        <div className="-mt-1 flex min-h-5 items-center justify-between gap-3 text-[13px]">
                            <span className="text-amber-200">{caps ? 'Увімкнено Caps Lock' : ''}</span>
                            <a href={`${SITE}/forgot-password`} target="_blank" rel="noreferrer" className="text-gc-accent hover:underline">
                                Забули пароль?
                            </a>
                        </div>
                    </>
                )}
                {error && (
                    <p role="alert" className="rounded-xl bg-rose-500/15 px-3.5 py-2.5 text-[13.5px] leading-snug text-rose-100">
                        {error}
                    </p>
                )}
                <div className="mt-1 flex gap-2.5">
                    <button type="submit" disabled={busy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-gc-action text-[15px] font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
                        {busy && <Loader2 size={17} className="motion-safe:animate-spin" />}
                        {ticket ? 'Підтвердити' : 'Увійти'}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            if (!ticket) return onBack();
                            setTicket(null);
                            setCode('');
                            setError(null);
                        }}
                        className="pc-auth__second !mt-0 !h-12"
                    >
                        <ArrowLeft size={17} /> {ticket ? 'Назад' : 'Телефоном'}
                    </button>
                </div>
            </form>
        </>
    );
}

/** Код для телефона: завжди на місці; застарів чи відхилено — кнопка «Новий код» просто на ньому. */
function QrPanel({ start, qr, status, error, begin }: ReturnType<typeof usePhoneSignIn>) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);
    const over = status === 'denied' || status === 'expired' || status === 'error';
    const left = start ? timeLeft(start.expires_at, now) : null;
    const text = status === 'denied' ? 'Вхід відхилено на телефоні' : status === 'expired' ? 'Час коду минув' : status === 'error' ? (error ?? 'Не вдалося отримати код') : status === 'loading' ? 'Готуємо код…' : 'Чекаємо на телефон';

    return (
        <section aria-label="Код для входу телефоном" className="pc-auth__qr">
            <div className="pc-auth__tile">
                {qr && <img src={qr} alt="QR-код для входу" draggable={false} className={status === 'pending' ? '' : 'is-off'} />}
                {over && (
                    <button type="button" onClick={() => void begin()} className="no-drag absolute inset-0 m-auto flex h-12 w-44 items-center justify-center gap-2 rounded-xl bg-gc-action text-[15px] font-semibold text-white hover:brightness-110">
                        <RefreshCw size={17} /> Новий код
                    </button>
                )}
            </div>
            <p role="status" className="flex min-h-6 items-center justify-center gap-2.5 text-center text-[14px] text-white/85">
                {!over && <span className="pc-auth__pulse" />}
                {text}
                {status === 'pending' && left && <span aria-hidden className="text-white/65 tabular-nums">{left}</span>}
            </p>
        </section>
    );
}

/** Шість ліній GameCon: згори заходять у картку з кодом, під нею разом повертають праворуч. */
function MetroLines() {
    const lines = ['#7ea2ff', '#3cc6d6', '#4fce8c', '#f3c04b', '#ff8f66', '#f58ac4'];
    const gap = 17;
    return (
        <svg aria-hidden className="pc-auth__lines" width="1400" height="2400" viewBox="0 0 1400 2400" fill="none" strokeWidth="7">
            {lines.map((color, i) => {
                const x = 10 + i * gap;
                const r = 30 + (lines.length - 1 - i) * gap;
                return <path key={color} d={`M${x} 0 V1200 a${r} ${r} 0 0 0 ${r} ${r} H1400`} stroke={color} />;
            })}
        </svg>
    );
}
