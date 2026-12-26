import { Head } from '@inertiajs/react';
import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { SettingsCard } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { UserCard } from '@/types';

type VouchState = {
    id: number;
    user: UserCard | null;
    revealed: boolean;
    code: string | null;
    active: boolean;
};

/** Друг просить допомогти відновити акаунт: код показуємо лише після явного підтвердження. */
export default function RecoveryVouch({
    request: initial,
}: {
    request: VouchState;
}) {
    const [state, setState] = useState(initial);
    const [busy, setBusy] = useState(false);
    const reveal = () => {
        setBusy(true);
        api<VouchState>('POST', `/recovery/vouch/${state.id}`)
            .then(setState)
            .catch((e: { message?: string }) =>
                toast.error(e.message ?? tr('Не вдалося. Спробуйте ще раз.')),
            )
            .finally(() => setBusy(false));
    };

    return (
        <>
            <Head title={tr('Допомогти відновити акаунт')} />
            <SettingsCard
                title={tr('Допомогти відновити акаунт')}
                description={tr('Ви серед довірених друзів цієї людини')}
            >
                {state.user && (
                    <div className="flex items-center gap-3">
                        <UserAvatar user={state.user} size="sm" />
                        <span className="text-sm font-semibold text-white">
                            {state.user.name}
                        </span>
                    </div>
                )}
                <p className="flex items-start gap-2 text-sm text-amber-200">
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                    {tr(
                        'Шахраї можуть видавати себе за друга. Спершу зателефонуйте або поговоріть наживо — і лише тоді продиктуйте код.',
                    )}
                </p>
                {!state.active ? (
                    <p className="text-sm text-white/50">
                        {tr('Запит уже неактивний.')}
                    </p>
                ) : state.code ? (
                    <p className="font-mono text-3xl font-semibold tracking-[0.3em] text-white tabular-nums">
                        {state.code}
                    </p>
                ) : (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={reveal}
                        className="gc-pill-primary"
                    >
                        {tr('Я переконався — показати код')}
                    </button>
                )}
            </SettingsCard>
        </>
    );
}
