import { router } from '@inertiajs/react';
import { useState } from 'react';
import { toast } from 'sonner';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SettingsCard } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

/** Видалення акаунта: 14 днів на роздуми, підтвердження паролем або кодом із листа. */
export default function DeleteUser() {
    const [byCode, setByCode] = useState(false);
    const [secret, setSecret] = useState('');
    const [messages, setMessages] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    const reset = () => {
        setSecret('');
        setErrors({});
    };

    const sendCode = async () => {
        setBusy(true);
        try {
            await api('POST', '/settings/profile/delete-code');
            setByCode(true);
            reset();
            toast.success(tr('Код надіслано на вашу пошту.'));
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося надіслати код.'),
            );
        } finally {
            setBusy(false);
        }
    };

    const submit = () =>
        router.delete('/settings/profile', {
            data: { [byCode ? 'code' : 'password']: secret, messages },
            preserveScroll: true,
            onStart: () => setBusy(true),
            onFinish: () => setBusy(false),
            onError: setErrors,
        });

    return (
        <SettingsCard
            tone="danger"
            title={tr('Видалення акаунта')}
            description={tr(
                'Сторінка зникне одразу, а записи, фото й коментарі ми видалимо за 14 днів.',
            )}
        >
            <Dialog onOpenChange={(open) => !open && reset()}>
                <DialogTrigger asChild>
                    <Button
                        variant="destructive"
                        data-test="delete-user-button"
                    >
                        {tr('Видалити акаунт')}
                    </Button>
                </DialogTrigger>
                <DialogContent className="glass-strong rounded-dialog border-white/10 text-white">
                    <DialogTitle>{tr('Видалити акаунт?')}</DialogTitle>
                    <DialogDescription className="text-white/60">
                        {tr(
                            'Сторінка зникне одразу, а дані видалимо за 14 днів. Щоб передумати, просто увійдіть до цієї дати.',
                        )}
                    </DialogDescription>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            submit();
                        }}
                    >
                        <div className="grid gap-2">
                            <Label htmlFor="delete-secret">
                                {byCode ? tr('Код із листа') : tr('Пароль')}
                            </Label>
                            {byCode ? (
                                <Input
                                    id="delete-secret"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    maxLength={6}
                                    value={secret}
                                    onChange={(event) =>
                                        setSecret(event.target.value)
                                    }
                                />
                            ) : (
                                <PasswordInput
                                    id="delete-secret"
                                    autoComplete="current-password"
                                    value={secret}
                                    onChange={(event) =>
                                        setSecret(event.target.value)
                                    }
                                />
                            )}
                            <InputError
                                message={errors.password ?? errors.code}
                            />
                            <button
                                type="button"
                                className="w-fit py-1 text-sm text-[var(--gc-accent)] hover:underline disabled:opacity-50"
                                disabled={busy}
                                onClick={() => void sendCode()}
                            >
                                {byCode
                                    ? tr('Надіслати код ще раз')
                                    : tr('Немає пароля? Отримати код на пошту')}
                            </button>
                        </div>
                        <label className="flex items-start gap-3 text-sm text-white/80">
                            <Checkbox
                                checked={messages}
                                onCheckedChange={(value) =>
                                    setMessages(value === true)
                                }
                            />
                            <span>
                                {tr('Стерти й мої повідомлення в чатах')}
                                <span className="block text-white/55">
                                    {tr(
                                        'Інакше текст лишиться у співрозмовників без вашого імені.',
                                    )}
                                </span>
                            </span>
                        </label>
                        <DialogFooter className="gap-2">
                            <DialogClose asChild>
                                <Button type="button" variant="secondary">
                                    {tr('Скасувати')}
                                </Button>
                            </DialogClose>
                            <Button
                                type="submit"
                                variant="destructive"
                                disabled={busy || secret === ''}
                                data-test="confirm-delete-user-button"
                            >
                                {tr('Видалити акаунт')}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </SettingsCard>
    );
}
