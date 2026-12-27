import { Form, router } from '@inertiajs/react';
import { Eye, EyeOff, LockKeyhole, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import AlertError from '@/components/alert-error';
import { Toggle } from '@/components/gc/admin';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { regenerateRecoveryCodes } from '@/routes/two-factor';
import { tr } from '@/lib/i18n';

type Props = {
    enabled: boolean;
    recoveryCodesList: string[];
    fetchRecoveryCodes: () => Promise<void>;
    errors: string[];
};

export default function TwoFactorRecoveryCodes({
    enabled,
    recoveryCodesList,
    fetchRecoveryCodes,
    errors,
}: Props) {
    const [codesAreVisible, setCodesAreVisible] = useState<boolean>(false);
    const [busy, setBusy] = useState<boolean>(false);
    const codesSectionRef = useRef<HTMLDivElement | null>(null);
    const canRegenerateCodes = recoveryCodesList.length > 0 && codesAreVisible;

    const toggleCodesVisibility = useCallback(async () => {
        if (!codesAreVisible && !recoveryCodesList.length) {
            await fetchRecoveryCodes();
        }

        setCodesAreVisible(!codesAreVisible);

        if (!codesAreVisible) {
            setTimeout(() => {
                codesSectionRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                });
            });
        }
    }, [codesAreVisible, recoveryCodesList.length, fetchRecoveryCodes]);

    useEffect(() => {
        if (enabled && !recoveryCodesList.length) {
            void fetchRecoveryCodes();
        }
    }, [enabled, recoveryCodesList.length, fetchRecoveryCodes]);

    // Нові коди показуємо одразу: зберегти їх людина має зараз.
    function turnOn() {
        router.post(
            regenerateRecoveryCodes.url(),
            {},
            {
                preserveScroll: true,
                onStart: () => setBusy(true),
                onSuccess: async () => {
                    await fetchRecoveryCodes();
                    setCodesAreVisible(true);
                },
                onFinish: () => setBusy(false),
            },
        );
    }

    function turnOff() {
        if (
            !confirm(
                tr(
                    'Вимкнути коди відновлення? Збережені коди одразу перестануть діяти.',
                ),
            )
        ) {
            return;
        }

        router.delete('/settings/security/recovery-codes', {
            preserveScroll: true,
            onStart: () => setBusy(true),
            onSuccess: () => setCodesAreVisible(false),
            onFinish: () => setBusy(false),
        });
    }

    const RecoveryCodeIconComponent = codesAreVisible ? EyeOff : Eye;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-3">
                    <LockKeyhole className="size-4" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                        {tr('Коди відновлення 2FA')}
                    </span>
                    <Toggle
                        checked={enabled}
                        disabled={busy}
                        label={tr('Коди відновлення 2FA')}
                        onChange={(on) => (on ? turnOn() : turnOff())}
                    />
                </CardTitle>
                <CardDescription>
                    {enabled
                        ? tr(
                              'Допоможуть увійти, якщо ви втратите телефон. Зберігайте їх у менеджері паролів.',
                          )
                        : tr(
                              'Допоможуть увійти, якщо ви втратите телефон. Без них доступ доведеться відновлювати.',
                          )}
                </CardDescription>
            </CardHeader>
            {enabled && (
                <CardContent>
                    <div className="flex flex-col gap-3 select-none sm:flex-row sm:items-center sm:justify-between">
                        <Button
                            onClick={toggleCodesVisibility}
                            className="w-fit"
                            aria-expanded={codesAreVisible}
                            aria-controls="recovery-codes-section"
                        >
                            <RecoveryCodeIconComponent
                                className="size-4"
                                aria-hidden="true"
                            />
                            {codesAreVisible
                                ? tr('Сховати коди')
                                : tr('Показати коди')}
                        </Button>

                        {canRegenerateCodes && (
                            <Form
                                {...regenerateRecoveryCodes.form()}
                                options={{ preserveScroll: true }}
                                onSuccess={fetchRecoveryCodes}
                            >
                                {({ processing }) => (
                                    <Button
                                        variant="secondary"
                                        type="submit"
                                        disabled={processing}
                                        aria-describedby="regenerate-warning"
                                    >
                                        <RefreshCw /> {tr('Оновити коди')}
                                    </Button>
                                )}
                            </Form>
                        )}
                    </div>
                    <div
                        id="recovery-codes-section"
                        className={`relative overflow-hidden transition-all duration-300 ${codesAreVisible ? 'h-auto opacity-100' : 'h-0 opacity-0'}`}
                        aria-hidden={!codesAreVisible}
                    >
                        <div className="mt-3 space-y-3">
                            {errors?.length ? (
                                <AlertError errors={errors} />
                            ) : (
                                <>
                                    <div
                                        ref={codesSectionRef}
                                        className="grid gap-1 rounded-lg bg-white/[0.04] p-4 font-mono text-sm"
                                        role="list"
                                        aria-label={tr('Коди відновлення')}
                                    >
                                        {recoveryCodesList.length ? (
                                            recoveryCodesList.map(
                                                (code, index) => (
                                                    <div
                                                        key={index}
                                                        role="listitem"
                                                        className="select-text"
                                                    >
                                                        {code}
                                                    </div>
                                                ),
                                            )
                                        ) : (
                                            <div
                                                className="space-y-2"
                                                aria-label={tr(
                                                    'Завантаження кодів',
                                                )}
                                            >
                                                {Array.from(
                                                    { length: 8 },
                                                    (_, index) => (
                                                        <div
                                                            key={index}
                                                            className="skeleton h-4 rounded"
                                                            aria-hidden="true"
                                                        />
                                                    ),
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div className="text-xs text-white/45 select-none">
                                        <p id="regenerate-warning">
                                            {tr(
                                                'Кожен код можна використати лише один раз. Потрібно більше — натисніть «Оновити коди».',
                                            )}
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </CardContent>
            )}
        </Card>
    );
}
