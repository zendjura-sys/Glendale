import { thumb } from '@/lib/thumb';
import { router } from '@inertiajs/react';
import { Bot, Power } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';

export type DirectBot = {
    app_id: number;
    name: string;
    avatar: string | null;
    enabled: boolean;
};

/**
 * Особиста бесіда з ботом: видно, що це бот, і його можна вимкнути —
 * тоді він більше не пише й не надсилає сповіщень. Увімкнути можна тут же.
 */
export function DirectBotBar({
    conversationId,
    bot,
}: {
    conversationId: number;
    bot: DirectBot;
}) {
    const [busy, setBusy] = useState(false);
    const toggle = () => {
        setBusy(true);
        api<{ message: string }>('PUT', `/messages/${conversationId}/bot`, {
            enabled: !bot.enabled,
        })
            .then((res) => {
                toast.success(res.message);
                router.reload({ only: ['active'] });
            })
            .catch((error: unknown) =>
                toast.error(
                    error instanceof ApiError
                        ? error.message
                        : tr('Не вдалося. Спробуйте ще раз.'),
                ),
            )
            .finally(() => setBusy(false));
    };

    return (
        <div className="mx-3 mb-2 flex items-center gap-2.5 rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-white/65">
            {bot.avatar ? (
                <img
                    src={thumb(bot.avatar, 160)}
                    alt=""
                    className="size-6 shrink-0 rounded-lg object-cover"
                />
            ) : (
                <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-white/[0.06]">
                    <Bot className="size-3.5" />
                </span>
            )}
            <span className="min-w-0 flex-1">
                {bot.enabled
                    ? tr(
                          'Це бот «{name}». Він може писати вам і надсилати сповіщення.',
                          { name: bot.name },
                      )
                    : tr(
                          'Ви вимкнули бота «{name}»: він не пише вам і не надсилає сповіщень.',
                          { name: bot.name },
                      )}
            </span>
            <button
                type="button"
                disabled={busy}
                onClick={toggle}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold text-white/80 ring-1 ring-white/10 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
            >
                <Power className="size-3.5" />
                {bot.enabled ? tr('Вимкнути бота') : tr('Увімкнути')}
            </button>
        </div>
    );
}
