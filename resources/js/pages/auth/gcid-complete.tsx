import { Form, Head, Link } from '@inertiajs/react';
import { BadgeCheck, Mail } from 'lucide-react';
import { useState } from 'react';
import { AuthSubmit } from '@/components/auth/auth-field';
import { DiscordIcon, GoogleIcon } from '@/components/auth/brand-icons';
import {
    GcIdConsent,
    GcIdNames,
    GcIdUsername,
} from '@/components/auth/gcid-fields';
import InputError from '@/components/input-error';
import PasswordInput from '@/components/password-input';
import { Spinner } from '@/components/ui/spinner';
import { tr } from '@/lib/i18n';

type Profile = {
    provider: 'google' | 'discord';
    label: string;
    first_name: string;
    last_name: string;
    email: string | null;
    avatar: string | null;
    username: string;
    min_age: number;
};

/**
 * GC ID: «Завершіть реєстрацію» після входу через Google чи Discord. Раніше акаунт створювався
 * мовчки; тепер людина сама обирає нік, перевіряє ім’я, вказує дату народження й приймає правила.
 */
export default function GcIdComplete({ profile }: { profile: Profile }) {
    const [withPassword, setWithPassword] = useState(false);
    const Icon = profile.provider === 'google' ? GoogleIcon : DiscordIcon;

    return (
        <>
            <Head title={tr('Завершіть реєстрацію GC ID')} />
            <div className="mb-6 flex items-center gap-3 rounded-2xl bg-white/[0.05] p-3 ring-1 ring-white/10">
                {profile.avatar ? (
                    <img
                        src={profile.avatar}
                        alt=""
                        className="size-11 rounded-full object-cover"
                        referrerPolicy="no-referrer"
                    />
                ) : (
                    <span className="grid size-11 place-items-center rounded-full bg-white/10">
                        <Icon className="size-5" />
                    </span>
                )}
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[13px] text-white/55">
                        <Icon className="size-3.5" />
                        {tr('Через {provider}', { provider: profile.label })}
                    </p>
                    {profile.email && (
                        <p className="flex items-center gap-1.5 truncate text-sm font-medium text-white">
                            <Mail className="size-3.5 shrink-0 text-white/45" />
                            {profile.email}
                            <BadgeCheck
                                className="size-4 shrink-0 text-primary"
                                aria-label={tr('Пошту підтверджено')}
                            />
                        </p>
                    )}
                </div>
            </div>
            <Form
                action="/register/complete"
                method="post"
                disableWhileProcessing
                className="grid gap-4"
            >
                {({ processing, errors }) => (
                    <>
                        <GcIdUsername
                            errors={errors}
                            defaultValue={profile.username}
                            tabIndex={1}
                        />
                        <GcIdNames
                            errors={errors}
                            first={profile.first_name}
                            last={profile.last_name}
                            tabIndex={2}
                        />
                        <GcIdConsent
                            errors={errors}
                            minAge={profile.min_age}
                            tabIndex={4}
                        />
                        {withPassword ? (
                            <div className="grid gap-3">
                                <PasswordInput
                                    name="password"
                                    autoComplete="new-password"
                                    placeholder={tr(
                                        'Пароль (мінімум 8 символів)',
                                    )}
                                />
                                <PasswordInput
                                    name="password_confirmation"
                                    autoComplete="new-password"
                                    placeholder={tr('Повторіть пароль')}
                                />
                                <InputError message={errors.password} />
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setWithPassword(true)}
                                className="justify-self-start px-1 text-[13px] text-white/60 underline-offset-2 hover:text-white hover:underline"
                            >
                                {tr('Додати пароль — щоб входити й поштою')}
                            </button>
                        )}
                        <InputError message={errors.token} />
                        <AuthSubmit disabled={processing} className="mt-2">
                            {processing && <Spinner />}
                            {tr('Створити GC ID')}
                        </AuthSubmit>
                        <Link
                            href="/login"
                            className="text-center text-[13px] text-white/50 hover:text-white"
                        >
                            {tr('Скасувати')}
                        </Link>
                    </>
                )}
            </Form>
        </>
    );
}

GcIdComplete.layout = {
    title: tr('Завершіть реєстрацію'),
    description: tr(
        'Це ваш GC ID — один акаунт для сайту, застосунку, годинника й ПК-програми.',
    ),
};
