import { router } from '@inertiajs/react';
import { useState } from 'react';
import { GcIdConsent } from '@/components/auth/gc-id-consent';
import { SCOPE_LABELS } from '@/components/servers/server-apps';
import { ServerIcon } from '@/components/servers/server-icon';
import { tr } from '@/lib/i18n';

type Props = {
    app: { name: string; host: string | null };
    server: { name: string; slug: string; icon: string | null };
    scopes: string[];
    query: Record<string, string>;
};

export default function OAuthAuthorize({ app, server, scopes, query }: Props) {
    const [busy, setBusy] = useState(false);
    const decide = (decision: 'allow' | 'deny') =>
        router.post(
            '/oauth/authorize',
            { decision, query },
            { onStart: () => setBusy(true), onFinish: () => setBusy(false) },
        );

    const labels = SCOPE_LABELS();
    return (
        <GcIdConsent
            name={app.name}
            busy={busy}
            onDecision={(approve) => decide(approve ? 'allow' : 'deny')}
            icon={
                <ServerIcon
                    name={server.name}
                    icon={server.icon}
                    className="size-14"
                />
            }
            details={
                <p className="mt-1 text-sm text-(color:--gc-text-secondary)">
                    {tr('Сервер {server} · {host}', {
                        server: server.name,
                        host: app.host ?? '',
                    })}
                </p>
            }
            scopes={scopes.map((key) => ({ key, label: labels[key] ?? key }))}
            notice={tr(
                'Пароль і пошта серверу не передаються. Скасувати доступ можна в Налаштування → Акаунт.',
            )}
        />
    );
}
