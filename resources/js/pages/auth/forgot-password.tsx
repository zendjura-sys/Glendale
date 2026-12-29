// Components
import { Form, Head } from '@inertiajs/react';
import { LoaderCircle } from 'lucide-react';
import { HumanCheck } from '@/components/auth/human-check';
import InputError from '@/components/input-error';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { login } from '@/routes';
import { email } from '@/routes/password';
import { tr } from '@/lib/i18n';

export default function ForgotPassword({ status }: { status?: string }) {
    return (
        <>
            <Head title={tr('Відновлення пароля')} />

            {status && (
                <div className="mb-4 text-center text-sm font-medium text-emerald-300">
                    {status}
                </div>
            )}

            <div className="space-y-6">
                <Form {...email.form()}>
                    {({ processing, errors }) => (
                        <>
                            <HumanCheck />
                            <div className="grid gap-2">
                                <Label htmlFor="email">
                                    {tr('Електронна пошта')}
                                </Label>
                                <Input
                                    id="email"
                                    type="email"
                                    name="email"
                                    autoComplete="off"
                                    autoFocus
                                    placeholder="you@gamecon.online"
                                />

                                <InputError message={errors.email} />
                            </div>

                            <div className="my-6 flex items-center justify-start">
                                <Button
                                    className="w-full"
                                    disabled={processing}
                                    data-test="email-password-reset-link-button"
                                >
                                    {processing && (
                                        <LoaderCircle className="h-4 w-4 animate-spin" />
                                    )}
                                    {tr('Надіслати посилання')}
                                </Button>
                            </div>
                        </>
                    )}
                </Form>

                <div className="space-x-1 text-center text-sm text-white/45">
                    <span>{tr('Або повернутися до')}</span>
                    <TextLink href={login()}>{tr('входу')}</TextLink>
                </div>
            </div>
        </>
    );
}

ForgotPassword.layout = {
    title: tr('Забули пароль?'),
    description: tr('Вкажіть пошту — ми надішлемо посилання для відновлення'),
};
