import { btnPrimary } from '@/components/families/ui';
import { usePage } from '@inertiajs/react';
import { PartyPopper } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { TomorrowEvent } from '@/components/gc/feed-extras';
import type { RailData } from '@/components/gc/rail-widgets';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { motionOr, SNAP } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { usePlugin } from '@/lib/plugins';
import { left, stopReady } from '@/components/party/ready-to-play';
import type { ReadyState } from '@/components/party/ready-to-play';

function greeting(hour: number): string {
    if (hour < 5) return tr('Доброї ночі');
    if (hour < 12) return tr('Доброго ранку');
    if (hour < 18) return tr('Добрий день');
    return tr('Добрий вечір');
}

const EveningDialog = lazy(() => import('@/components/party/evening'));

/** «Пограти разом»: вікно й список друзів вантажаться лише після натискання. */
function EveningButton() {
    const on = usePlugin('evening');
    const nights = usePlugin('game_nights');
    const movies = usePlugin('movie_night');
    const { modules } = usePage().props;
    const [open, setOpen] = useState(false);
    if (
        !on ||
        !(
            (modules.includes('party') && nights) ||
            (modules.includes('cinema') && movies)
        )
    )
        return null;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className={btnPrimary}
            >
                <PartyPopper className="size-4" />
                {tr('Пограти разом')}
            </button>
            {open && (
                <Suspense fallback={null}>
                    <EveningDialog onClose={() => setOpen(false)} />
                </Suspense>
            )}
        </>
    );
}

/**
 * «Готовий грати» — компактний перемикач у привітанні (як у макеті): увімкнути на 2 год одним дотиком,
 * вимкнути так само. Друзі бачать статус у своєму доку й лобі.
 */
function ReadyToggle() {
    const on = usePlugin('ready_to_play');
    const [state, setState] = useState<ReadyState | null>(null);
    const [busy, setBusy] = useState(false);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!on) return;
        void api<ReadyState>('GET', '/ready')
            .then(setState)
            .catch(() => undefined);
        const tick = window.setInterval(() => setNow(Date.now()), 30_000);
        return () => window.clearInterval(tick);
    }, [on]);

    if (!on || !state) return null;
    const mine =
        state.mine && new Date(state.mine.until).getTime() > now
            ? state.mine
            : null;
    const friends = state.friends.filter(
        (f) => new Date(f.until).getTime() > now,
    ).length;

    const toggle = () => {
        setBusy(true);
        const req = mine
            ? stopReady()
            : api<ReadyState>('PUT', '/ready', { minutes: 120 }).then((r) => {
                  toast.success(tr('Друзі бачать, що ви готові грати.'));
                  return r;
              });
        req.then(setState)
            .catch((e: Error) => toast.error(e.message))
            .finally(() => setBusy(false));
    };

    return (
        <button
            type="button"
            role="switch"
            aria-checked={!!mine}
            disabled={busy}
            onClick={toggle}
            className="gc-ready-toggle"
        >
            <span className="min-w-0 text-left">
                <span className="block text-[15px] font-semibold">
                    {tr('Готовий грати')}
                </span>
                <span className="block truncate text-[13px] text-[var(--gc-text-2)]">
                    {mine
                        ? [
                              mine.game?.name,
                              tr('ще {left}', { left: left(mine.until, now) }),
                          ]
                              .filter(Boolean)
                              .join(' · ')
                        : friends > 0
                          ? tr('Готові друзі: {count}', { count: friends })
                          : tr('Друзі побачать, що ви вільні')}
                </span>
            </span>
            <span className={cn('gc-switch', mine && 'is-on')} aria-hidden />
        </button>
    );
}

/** Привітання лобі: хто ти, що відбувається, одним рядком — головне на зараз. */
export function LobbyHero({
    rail,
    events,
}: {
    rail: RailData | null;
    events: TomorrowEvent[];
}) {
    const { auth, counters } = usePage().props;
    const reduce = useReducedMotion();
    const online =
        (rail as (RailData & { online?: unknown[] }) | null)?.online?.length ??
        0;
    const inGame = rail?.in_game?.length ?? 0;
    const unread = counters?.messages ?? 0;
    const event = events[0];

    const second =
        inGame > 0
            ? tr('Друзі вже в грі.')
            : online > 0
              ? tr('Друзі поруч.')
              : null;
    const facts = [
        online > 0 &&
            `${online} ${plural(online, ['друг', 'друзі', 'друзів'])} ${tr('онлайн')}`,
        event &&
            tr('{title} о {time}', {
                title: event.title,
                time: new Date(event.starts_at).toLocaleTimeString('uk-UA', {
                    hour: '2-digit',
                    minute: '2-digit',
                }),
            }),
        unread > 0 &&
            `${unread} ${plural(unread, ['нове повідомлення', 'нові повідомлення', 'нових повідомлень'])}`,
    ].filter(Boolean) as string[];

    return (
        <m.header
            className="gc-lobby-hero"
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={motionOr(reduce, SNAP)}
        >
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
                <div className="min-w-0">
                    <h1 className="gc-lobby-hero__title">
                        {greeting(new Date().getHours())},{' '}
                        {auth.user.first_name}
                        {second && (
                            <>
                                .{' '}
                                <span className="gc-lobby-hero__muted">
                                    {second}
                                </span>
                            </>
                        )}
                    </h1>
                    {facts.length > 0 && (
                        <p className="gc-lobby-hero__facts">
                            {facts.join(' · ')}
                        </p>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <EveningButton />
                    <ReadyToggle />
                </div>
            </div>
        </m.header>
    );
}
