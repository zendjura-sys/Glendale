import { Head } from '@inertiajs/react';
import { LoaderCircle, Users } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import InputError from '@/components/input-error';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

/**
 * Відновлення через довірених друзів: нік чи пошта → друзі отримують запит і коди →
 * людина вводить щонайменше 3 коди → сторінка нового пароля.
 */
export default function FriendRecovery({
    token: initial,
}: {
    token: string | null;
}) {
    const [login, setLogin] = useState('');
    const [token, setToken] = useState<string | null>(initial);
    const [message, setMessage] = useState<string | null>(null);
    const [codes, setCodes] = useState<string[]>(['', '', '', '', '']);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const start = (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        api<{ token: string | null; message: string }>(
            'POST',
            '/account-recovery',
            { login },
        )
            .then((r) => {
                setMessage(r.message);
                setToken(r.token);
            })
            .catch((err: { message?: string }) =>
                setError(err.message ?? tr('Не вдалося.')),
            )
            .finally(() => setBusy(false));
    };

    const verify = (e: FormEvent) => {
        e.preventDefault();
        if (!token) return;
        setBusy(true);
        setError(null);
        api<{ reset_url: string }>('POST', `/account-recovery/${token}`, {
            codes: codes.filter((c) => c.trim() !== ''),
        })
            .then((r) => {
                window.location.href = r.reset_url;
            })
            .catch((err: { message?: string }) =>
                setError(err.message ?? tr('Не вдалося.')),
            )
            .finally(() => setBusy(false));
    };

    return (
        <>
            <Head title={tr('Відновлення через друзів')} />
            <div className="space-y-6">
                {message && (
                    <p className="text-center text-sm text-emerald-300">
                        {message}
                    </p>
                )}
                {!token ? (
                    <form onSubmit={start} className="space-y-4">
                        <div className="grid gap-2">
                            <Label htmlFor="login">{tr('Нік або пошта')}</Label>
                            <Input
                                id="login"
                                value={login}
                                onChange={(e) => setLogin(e.target.value)}
                                autoFocus
                                autoComplete="username"
                            />
                        </div>
                        <InputError message={error ?? undefined} />
                        <Button
                            className="w-full"
                            disabled={busy || login.trim() === ''}
                        >
                            {busy ? (
                                <LoaderCircle className="size-4 animate-spin" />
                            ) : (
                                <Users className="size-4" />
                            )}
                            {tr('Надіслати запит друзям')}
                        </Button>
                    </form>
                ) : (
                    <form onSubmit={verify} className="space-y-4">
                        <p className="text-sm text-white/60">
                            {tr(
                                'Зателефонуйте довіреним друзям: кожен побачить у сповіщеннях свій код. Введіть щонайменше три.',
                            )}
                        </p>
                        <div className="grid grid-cols-5 gap-2">
                            {codes.map((c, i) => (
                                <Input
                                    key={i}
                                    value={c}
                                    inputMode="numeric"
                                    maxLength={6}
                                    aria-label={tr('Код {n}', { n: i + 1 })}
                                    placeholder="000000"
                                    onChange={(e) =>
                                        setCodes((all) =>
                                            all.map((v, j) =>
                                                j === i
                                                    ? e.target.value.replace(
                                                          /\D/g,
                                                          '',
                                                      )
                                                    : v,
                                            ),
                                        )
                                    }
                                    className="px-1 text-center tabular-nums"
                                />
                            ))}
                        </div>
                        <InputError message={error ?? undefined} />
                        <Button
                            className="w-full"
                            disabled={
                                busy ||
                                codes.filter((c) => c.length === 6).length < 3
                            }
                        >
                            {busy && (
                                <LoaderCircle className="size-4 animate-spin" />
                            )}
                            {tr('Перевірити коди')}
                        </Button>
                    </form>
                )}
                <div className="space-x-1 text-center text-sm text-white/45">
                    <span>{tr('Або повернутися до')}</span>
                    <TextLink href="/login">{tr('входу')}</TextLink>
                </div>
            </div>
        </>
    );
}

FriendRecovery.layout = {
    title: tr('Відновлення через друзів'),
    description: tr('Довірені друзі підтвердять, що це ви'),
};
