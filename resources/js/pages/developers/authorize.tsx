import { Head, router } from '@inertiajs/react';
import { AppWindow, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { GcIdConsent } from '@/components/auth/gc-id-consent';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';

type Props = {
    error: string | null;
    app?: {
        name: string;
        description: string | null;
        website: string | null;
        author: string;
        created_at: string | null;
    };
    scopes?: { key: string; label: string }[];
    redirect_host?: string | null;
    /** Вхід за кодом пристрою (gamecon.online/link) — нікуди не повертаємо. */
    device?: boolean;
    query?: Record<string, string>;
};

/** Екран згоди OAuth для застосунків розробників: що саме застосунок отримає. */
export default function DeveloperAuthorize({
    error,
    app,
    scopes = [],
    redirect_host,
    device = false,
    query = {},
}: Props) {
    const [busy, setBusy] = useState(false);
    const decide = (approve: boolean) =>
        router.post(
            '/oauth/authorize',
            { ...query, approve },
            { onStart: () => setBusy(true), onFinish: () => setBusy(false) },
        );

    if (error || !app) {
        return (
            <>
                <Head title={tr('Помилка входу через GameCon')} />
                <div className="mx-auto max-w-md py-4">
                    <section className="gc-solid space-y-3 rounded-2xl p-6 text-center">
                        <ShieldAlert className="mx-auto size-10 text-rose-300" />
                        <h1 className="font-display text-xl font-bold text-(color:--gc-text-primary)">
                            {tr('Не вдалося продовжити')}
                        </h1>
                        <p className="text-sm text-(color:--gc-text-secondary)">
                            {error}
                        </p>
                        <p className="text-xs text-(color:--gc-text-secondary)">
                            {tr(
                                'Повідомте розробника застосунку. Нічого з вашого акаунта не передано.',
                            )}
                        </p>
                    </section>
                </div>
            </>
        );
    }

    return (
        <GcIdConsent
            name={app.name}
            busy={busy}
            onDecision={decide}
            icon={
                <span className="grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
                    <AppWindow className="size-7" />
                </span>
            }
            details={
                <>
                    <p className="mt-1 text-sm text-(color:--gc-text-secondary)">
                        {tr('Розробник: {author}', { author: app.author })}
                        {app.created_at &&
                            ` · ${tr('з {time}', { time: timeAgo(app.created_at) })}`}
                    </p>
                    {app.description && (
                        <p className="mt-2 text-sm text-(color:--gc-text-secondary)">
                            {app.description}
                        </p>
                    )}
                </>
            }
            scopes={scopes.map(({ key, label }) => ({ key, label: tr(label) }))}
            website={app.website}
            notice={
                device
                    ? tr(
                          'Пароль застосунок не отримає. Після згоди гра на іншому пристрої увійде сама. Відключити доступ можна будь-коли в Налаштування → Застосунки.',
                      )
                    : tr(
                          'Пароль застосунок не отримає. Після згоди вас поверне на {host}. Відключити доступ можна будь-коли в Налаштування → Застосунки.',
                          { host: redirect_host ?? '' },
                      )
            }
        />
    );
}
