import { Form, Head } from '@inertiajs/react';
import { useState } from 'react';
import { Mail } from 'lucide-react';
import {
    AuthField,
    AuthSubmit,
    AuthSwitch,
} from '@/components/auth/auth-field';
import {
    GcIdConsent,
    GcIdNames,
    GcIdUsername,
} from '@/components/auth/gcid-fields';
import { SocialLogin } from '@/components/auth/social-login';
import { HumanCheck } from '@/components/auth/human-check';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { store } from '@/routes/register';
import { tr } from '@/lib/i18n';

type Props = {
    passwordRules: string;
};

export default function Register({ passwordRules }: Props) {
    const [startedAt] = useState(() => Date.now());
    return (
        <>
            <Head title={tr('Реєстрація')} />
            <div className="mb-6 empty:hidden">
                <SocialLogin mode="register" />
            </div>
            <Form
                {...store.form()}
                resetOnSuccess={['password', 'password_confirmation']}
                disableWhileProcessing
                className="flex flex-col gap-6"
            >
                {({ processing, errors }) => (
                    <>
                        {/* Пастка для ботів: людям не видно, боти заповнюють — таку реєстрацію сервер відхиляє. */}
                        <input
                            type="text"
                            name="website"
                            tabIndex={-1}
                            autoComplete="off"
                            aria-hidden
                            className="pointer-events-none absolute -left-[9999px] size-px opacity-0"
                        />
                        {/* Коли відкрили форму: надто швидке надсилання — ознака бота (№229). */}
                        <input type="hidden" name="form_ts" value={startedAt} />
                        <HumanCheck />
                        <div className="grid gap-4">
                            <GcIdNames errors={errors} />
                            <GcIdUsername errors={errors} />

                            <div className="grid gap-1.5">
                                <AuthField
                                    icon={Mail}
                                    label={tr('Електронна пошта')}
                                    id="email"
                                    type="email"
                                    required
                                    autoComplete="email"
                                    name="email"
                                />
                                <InputError message={errors.email} />
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="password" className="sr-only">
                                    {tr('Пароль')}
                                </Label>
                                <PasswordInput
                                    id="password"
                                    required
                                    autoComplete="new-password"
                                    name="password"
                                    placeholder={tr(
                                        'Пароль (мінімум 8 символів)',
                                    )}
                                    passwordrules={passwordRules}
                                />
                                <InputError message={errors.password} />
                            </div>

                            <div className="grid gap-1.5">
                                <Label
                                    htmlFor="password_confirmation"
                                    className="sr-only"
                                >
                                    {tr('Повторіть пароль')}
                                </Label>
                                <PasswordInput
                                    id="password_confirmation"
                                    required
                                    autoComplete="new-password"
                                    name="password_confirmation"
                                    placeholder={tr('Повторіть пароль')}
                                    passwordrules={passwordRules}
                                />
                                <InputError
                                    message={errors.password_confirmation}
                                />
                            </div>

                            <GcIdConsent errors={errors} />

                            <div className="mt-3 flex flex-col items-center gap-4">
                                <AuthSubmit
                                    disabled={processing}
                                    data-test="register-user-button"
                                >
                                    {processing && <Spinner />}
                                    {tr('Створити GC ID')}
                                </AuthSubmit>
                                <AuthSwitch href="/login">
                                    {tr('Уже є акаунт? Увійти')}
                                </AuthSwitch>
                            </div>
                        </div>
                    </>
                )}
            </Form>
        </>
    );
}

Register.layout = {
    title: tr('Реєстрація'),
    description: tr(
        'Один акаунт для сайту, застосунку, годинника й ПК-програми. Хвилина — і ви з друзями.',
    ),
};
