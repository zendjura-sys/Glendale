import { Link, router } from '@inertiajs/react';
import { ChevronRight, Crown, LayoutDashboard } from 'lucide-react';
import { useState } from 'react';
import { UserAvatar } from '@/components/gc/user-avatar';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

export type LeadershipState = {
    kind: 'family' | 'clan' | 'community';
    id: number;
    request: {
        id: number;
        type: 'offer' | 'claim';
        user: UserCard;
        due_at: string;
        mine: boolean;
    } | null;
    is_leader: boolean;
    can_claim: boolean;
    panel: boolean;
};

const primary =
    'btn-glow inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const quiet =
    'inline-flex h-10 items-center justify-center rounded-xl bg-white/[0.08] px-4 text-sm font-semibold text-white transition hover:bg-white/[0.12] disabled:opacity-50';

/**
 * Зміна лідера: пропозиція (відповідає людина), прохання замінити зниклого (бачать усі, скасовує лідер)
 * і посилання керівництва на спільну панель.
 */
export function LeadershipCard({
    state,
    className = 'mb-4',
    link = true,
}: {
    state?: LeadershipState | null;
    className?: string;
    link?: boolean;
}) {
    const [busy, setBusy] = useState(false);
    if (!state || (!state.request && !state.can_claim && !link)) return null;
    const { request } = state;
    const send = (url: string) =>
        router.post(
            url,
            {},
            {
                preserveScroll: true,
                onStart: () => setBusy(true),
                onFinish: () => setBusy(false),
            },
        );
    const decide = (action: 'accept' | 'decline' | 'cancel') =>
        request && send(`/leader/requests/${request.id}/${action}`);

    if (!request && !state.can_claim) {
        return (
            <Link
                href="/leader"
                className={cn(
                    'gc-solid flex min-h-11 items-center gap-2.5 rounded-2xl px-4 text-sm font-medium text-white/80 transition hover:text-white',
                    className,
                )}
            >
                <LayoutDashboard className="size-4" />
                <span className="flex-1">
                    {tr('Панель лідера: заявки, перевірка, події')}
                </span>
                <ChevronRight className="size-4 text-white/40" />
            </Link>
        );
    }

    const date = request ? formatDate(request.due_at) : '';
    const name = request?.user.name ?? '';
    const [title, text] = !request
        ? [
              tr('Лідера давно не було'),
              tr(
                  'Лідер не заходив понад 30 днів. Ви можете попросити лідерство: він отримає лист і матиме 7 днів, щоб повернутися.',
              ),
          ]
        : request.type === 'offer'
          ? request.mine
              ? [
                    tr('Вам пропонують стати лідером'),
                    tr(
                        'Якщо погодитеся, ви керуватимете всім: складом, правами й налаштуваннями. Відповісти можна до {date}.',
                        { date },
                    ),
                ]
              : [
                    tr('Лідерство запропоновано: {name}', { name }),
                    tr(
                        'Поки людина не погодиться, лідер — ви. Пропозиція діє до {date}.',
                        { date },
                    ),
                ]
          : state.is_leader
            ? [
                  tr('{name} просить замінити вас', { name }),
                  tr(
                      'Вас довго не було. Ви повернулися, тож лідерство лишається за вами — підтвердьте це кнопкою.',
                  ),
              ]
            : [
                  tr('{name} просить лідерство', { name }),
                  tr(
                      'Лідер давно не заходив. Якщо він не повернеться до {date}, лідер зміниться.',
                      { date },
                  ),
              ];

    return (
        <section
            className={cn(
                'gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-4',
                className,
            )}
        >
            {request ? (
                <UserAvatar user={request.user} size="sm" />
            ) : (
                <Crown className="size-6 text-amber-300" />
            )}
            <div className="min-w-56 flex-1">
                <h2 className="font-display text-base font-semibold text-white">
                    {title}
                </h2>
                <p className="mt-0.5 text-sm text-white/60">{text}</p>
            </div>
            <div className="flex flex-wrap gap-2">
                {!request && (
                    <button
                        type="button"
                        disabled={busy}
                        className={primary}
                        onClick={() =>
                            send(`/leader/${state.kind}/${state.id}/claim`)
                        }
                    >
                        {tr('Попросити лідерство')}
                    </button>
                )}
                {request?.type === 'offer' && request.mine && (
                    <>
                        <button
                            type="button"
                            disabled={busy}
                            className={primary}
                            onClick={() => decide('accept')}
                        >
                            {tr('Стати лідером')}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            className={quiet}
                            onClick={() => decide('decline')}
                        >
                            {tr('Відмовитися')}
                        </button>
                    </>
                )}
                {request &&
                    (state.is_leader ||
                        (request.type === 'claim' && request.mine)) && (
                        <button
                            type="button"
                            disabled={busy}
                            className={
                                request.type === 'claim' && state.is_leader
                                    ? primary
                                    : quiet
                            }
                            onClick={() => decide('cancel')}
                        >
                            {request.type === 'claim' && state.is_leader
                                ? tr('Залишаюся лідером')
                                : tr('Скасувати')}
                        </button>
                    )}
            </div>
        </section>
    );
}
