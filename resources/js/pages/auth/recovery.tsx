import { Head, Link } from '@inertiajs/react';
import {
    ArrowLeft,
    ChevronRight,
    LifeBuoy,
    LoaderCircle,
    LogIn,
    Mail,
    ShieldBan,
    Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import InputError from '@/components/input-error';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import { solveHumanCheck } from '@/lib/human-check';
import { tr } from '@/lib/i18n';

const CODES = 5;
const NEEDED = 3;

const failure = (error: unknown) =>
    error instanceof Error && error.message !== 'human-check'
        ? error.message
        : tr('Не вдалося. Перевірте інтернет і спробуйте ще раз.');

/** Один екран для всіх, хто не може увійти: спершу найшвидший спосіб, підтримка — останньою. */
export default function Recovery({ status }: { status?: string }) {
    const [way, setWay] = useState<'friends' | 'support' | null>(null);

    return (
        <>
            <Head title={tr('Не можу увійти')} />
            {status && (
                <p
                    role="status"
                    className="mb-4 text-center text-sm text-amber-200"
                >
                    {status}
                </p>
            )}
            {way === null ? (
                <ul className="grid gap-2">
                    <Way
                        icon={Mail}
                        title={tr('Забули пароль')}
                        text={tr('Надішлемо лист із посиланням')}
                        href="/forgot-password"
                    />
                    <Way
                        icon={LogIn}
                        title={tr('Увійти без пароля')}
                        text={tr('Google, застосунок або ключ входу')}
                        href="/login"
                    />
                    <Way
                        icon={Users}
                        title={tr('Попросити друзів')}
                        text={tr('Три коди від довірених друзів')}
                        onClick={() => setWay('friends')}
                    />
                    <Way
                        icon={LifeBuoy}
                        title={tr('Немає доступу до пошти')}
                        text={tr('Підтримка перевірить, що акаунт ваш')}
                        onClick={() => setWay('support')}
                    />
                    <Way
                        icon={ShieldBan}
                        title={tr('Акаунт заблоковано')}
                        text={tr('Попросити переглянути рішення')}
                        href="/appeal"
                    />
                </ul>
            ) : (
                <>
                    <button
                        type="button"
                        onClick={() => setWay(null)}
                        className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm text-white/70 hover:text-white"
                    >
                        <ArrowLeft className="size-4" />
                        {tr('Інші способи')}
                    </button>
                    {way === 'friends' ? <Friends /> : <Support />}
                </>
            )}
            <p className="mt-6 text-center text-sm text-white/55">
                <TextLink href="/login">{tr('Повернутися до входу')}</TextLink>
            </p>
        </>
    );
}

function Way({
    icon: Icon,
    title,
    text,
    href,
    onClick,
}: {
    icon: LucideIcon;
    title: string;
    text: string;
    href?: string;
    onClick?: () => void;
}) {
    const className =
        'flex min-h-16 w-full items-center gap-3 rounded-2xl bg-white/[.06] px-4 py-3 text-left transition-colors hover:bg-white/[.1]';
    const body: ReactNode = (
        <>
            <Icon aria-hidden className="size-5 shrink-0 text-white/75" />
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-white">
                    {title}
                </span>
                <span className="block text-xs text-white/60">{text}</span>
            </span>
            <ChevronRight
                aria-hidden
                className="size-4 shrink-0 text-white/45"
            />
        </>
    );

    return (
        <li>
            {href ? (
                <Link href={href} className={className}>
                    {body}
                </Link>
            ) : (
                <button type="button" onClick={onClick} className={className}>
                    {body}
                </button>
            )}
        </li>
    );
}

function Friends() {
    const [login, setLogin] = useState('');
    const [token, setToken] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [codes, setCodes] = useState<string[]>(() => Array(CODES).fill(''));
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const run = (event: FormEvent, job: () => Promise<void>) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        void job()
            .catch((e: unknown) => setError(failure(e)))
            .finally(() => setBusy(false));
    };

    const start = async () => {
        const human = await solveHumanCheck();
        const reply = await api<{ token: string; message: string }>(
            'POST',
            '/account-recovery',
            { login, human },
        );
        setMessage(reply.message);
        setToken(reply.token);
    };

    const verify = async () => {
        const reply = await api<{ reset_url: string }>(
            'POST',
            `/account-recovery/${token}`,
            { codes: codes.filter((code) => code !== '') },
        );
        window.location.href = reply.reset_url;
    };

    if (token === null) {
        return (
            <form onSubmit={(e) => run(e, start)} className="space-y-4">
                <div className="grid gap-2">
                    <Label htmlFor="login">{tr('Нік або пошта')}</Label>
                    <Input
                        id="login"
                        value={login}
                        onChange={(e) => setLogin(e.target.value)}
                        required
                        autoFocus
                        autoComplete="username"
                    />
                </div>
                <InputError message={error ?? undefined} />
                <Submit busy={busy}>{tr('Надіслати запит друзям')}</Submit>
            </form>
        );
    }

    return (
        <form onSubmit={(e) => run(e, verify)} className="space-y-4">
            <p role="status" className="text-sm text-white/70">
                {message}
            </p>
            <div className="grid grid-cols-5 gap-2">
                {codes.map((code, i) => (
                    <Input
                        key={i}
                        value={code}
                        inputMode="numeric"
                        maxLength={6}
                        autoFocus={i === 0}
                        aria-label={tr('Код {n}', { n: i + 1 })}
                        placeholder="000000"
                        onChange={(e) =>
                            setCodes((all) =>
                                all.map((old, j) =>
                                    j === i
                                        ? e.target.value.replace(/\D/g, '')
                                        : old,
                                ),
                            )
                        }
                        className="px-1 text-center tabular-nums"
                    />
                ))}
            </div>
            <InputError message={error ?? undefined} />
            <Submit
                busy={busy}
                disabled={
                    codes.filter((code) => code.length === 6).length < NEEDED
                }
            >
                {tr('Перевірити коди')}
            </Submit>
        </form>
    );
}

function Support() {
    const [data, setData] = useState({
        login: '',
        contact_email: '',
        story: '',
    });
    const [sent, setSent] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        void solveHumanCheck()
            .then((human) =>
                api<{ message: string }>('POST', '/account-recovery/support', {
                    ...data,
                    human,
                }),
            )
            .then((reply) => setSent(reply.message))
            .catch((e: unknown) => setError(failure(e)))
            .finally(() => setBusy(false));
    };

    if (sent) {
        return (
            <div role="status" className="space-y-2 text-sm text-white/75">
                <p className="font-medium text-white">{sent}</p>
                <p>
                    {tr(
                        'Після схвалення минає ще 72 години: так власник акаунта встигне заперечити, якщо запит надіслав хтось чужий.',
                    )}
                </p>
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-2">
                <Label htmlFor="support-login">
                    {tr('Нік або стара пошта')}
                </Label>
                <Input
                    id="support-login"
                    value={data.login}
                    onChange={(e) =>
                        setData({ ...data, login: e.target.value })
                    }
                    required
                    autoFocus
                    autoComplete="username"
                />
            </div>
            <div className="grid gap-2">
                <Label htmlFor="support-email">
                    {tr('Пошта, до якої є доступ зараз')}
                </Label>
                <Input
                    id="support-email"
                    type="email"
                    value={data.contact_email}
                    onChange={(e) =>
                        setData({ ...data, contact_email: e.target.value })
                    }
                    required
                    autoComplete="email"
                />
            </div>
            <div className="grid gap-2">
                <Label htmlFor="support-story">
                    {tr('Як зрозуміти, що акаунт ваш')}
                </Label>
                <textarea
                    id="support-story"
                    value={data.story}
                    onChange={(e) =>
                        setData({ ...data, story: e.target.value })
                    }
                    required
                    minLength={20}
                    maxLength={2000}
                    rows={5}
                    placeholder={tr(
                        'Коли створили, з ким дружите, у яких ви спільнотах, що купували',
                    )}
                    className="input-glass w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-white/45 focus:outline-none"
                />
                <p className="text-xs text-white/55">
                    {tr('Пароль не пишіть: підтримка ніколи його не питає.')}
                </p>
            </div>
            <InputError message={error ?? undefined} />
            <Submit busy={busy}>{tr('Надіслати запит')}</Submit>
        </form>
    );
}

function Submit({
    busy,
    disabled = false,
    children,
}: {
    busy: boolean;
    disabled?: boolean;
    children: ReactNode;
}) {
    return (
        <Button className="w-full" disabled={busy || disabled}>
            {busy && <LoaderCircle className="size-4 animate-spin" />}
            {children}
        </Button>
    );
}

Recovery.layout = {
    title: tr('Не можу увійти'),
    description: tr('Оберіть, що сталося'),
};
