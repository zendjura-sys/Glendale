import { Form, Head } from '@inertiajs/react';
import TextLink from '@/components/text-link';
import { Button } from '@/components/ui/button';
import { tr } from '@/lib/i18n';

/** Власник акаунта зупиняє чужий запит на доступ (посилання з листа чи сповіщення). */
export default function RecoveryCancel({
    action,
    open,
}: {
    action: string;
    open: boolean;
}) {
    return (
        <>
            <Head title={tr('Запит на доступ')} />
            {open ? (
                <Form action={action} method="post" className="space-y-4">
                    {({ processing }) => (
                        <>
                            <p className="text-sm text-white/75">
                                {tr(
                                    'Хтось написав, що втратив доступ до вашого акаунта. Якщо це не ви, скасуйте запит — посилання на новий пароль ніхто не отримає.',
                                )}
                            </p>
                            <Button className="w-full" disabled={processing}>
                                {tr('Це не я, скасувати запит')}
                            </Button>
                        </>
                    )}
                </Form>
            ) : (
                <p className="text-sm text-white/75">
                    {tr('Цей запит уже закрито. Нічого робити не потрібно.')}
                </p>
            )}
            <p className="mt-6 text-center text-sm">
                <TextLink href="/">{tr('На головну')}</TextLink>
            </p>
        </>
    );
}

RecoveryCancel.layout = {
    title: tr('Запит на доступ'),
    description: '',
};
