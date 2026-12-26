import { Link } from '@inertiajs/react';
import { Check, Images, MapPin, ScanLine, Ticket, Users } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

type Meetup = {
    event: {
        id: number;
        address: string | null;
        capacity: number | null;
        going: number;
        checked_in: number;
        full: boolean;
        past: boolean;
        ticket_price: number;
        sold: number | null;
        settled: boolean;
        refundable: boolean;
        sale_open: boolean;
    };
    ticket: {
        code: string;
        qr: string;
        checked_in: boolean;
        paid?: number;
    } | null;
    balance: number;
    guests: { user: UserCard; checked_in: boolean }[];
    album: { id: number; title: string; photos: number } | null;
    can_manage: boolean;
};

function errorText(e: unknown): string {
    return e instanceof Error
        ? e.message
        : tr('Щось пішло не так. Спробуйте ще раз.');
}

/** QR квитка: темні модулі одним шляхом на білому полі — читає будь-яка камера. */
function TicketQr({ value }: { value: string }) {
    const { size, path } = useMemo(() => {
        const qr = qrcode(0, 'M');
        qr.addData(value);
        qr.make();
        const count = qr.getModuleCount();
        let d = '';
        for (let row = 0; row < count; row++) {
            for (let col = 0; col < count; col++) {
                if (qr.isDark(row, col)) d += `M${col + 2} ${row + 2}h1v1h-1z`;
            }
        }
        return { size: count + 4, path: d };
    }, [value]);
    return (
        <svg
            viewBox={`0 0 ${size} ${size}`}
            className="size-40 rounded-[10px] bg-white"
            shapeRendering="crispEdges"
            role="img"
            aria-label={tr('QR-квиток на зустріч')}
        >
            <path d={path} fill="#0b0f22" />
        </svg>
    );
}

/**
 * Офлайн-зустріч (група 15): адреса, безкоштовна реєстрація з QR-квитком, для організатора —
 * відмітка на вході за кодом, список гостей і альбом після.
 */
export function MeetupPanel({ base }: { base: string }) {
    const url = `${base}/meetup`;
    const [data, setData] = useState<Meetup | null>(null);
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const load = useCallback(
        () =>
            void api<Meetup>('GET', url)
                .then(setData)
                .catch(() => setData(null)),
        [url],
    );
    useEffect(() => {
        load();
    }, [load]);

    const run = (
        method: 'POST' | 'DELETE',
        path: string,
        body?: Record<string, unknown>,
    ) => {
        setBusy(true);
        return api<{ message?: string }>(method, path, body)
            .then((r) => {
                if (r.message) toast.success(r.message);
                load();
                return true;
            })
            .catch((e) => {
                toast.error(errorText(e));
                return false;
            })
            .finally(() => setBusy(false));
    };

    if (!data) return null;
    const { event, ticket } = data;
    const paid = event.ticket_price > 0;
    const gc = (n: number) => `${n / 100} GC`;
    const buy = () => {
        if (
            window.confirm(
                tr(
                    'Купити квиток за {price}? Повернути його можна не пізніше ніж за добу до початку.',
                    { price: gc(event.ticket_price) },
                ),
            )
        ) {
            void run('POST', `${url}/register`, { price: event.ticket_price });
        }
    };

    return (
        <div className="mt-3 space-y-3 rounded-xl border border-white/10 p-3">
            {event.address && (
                <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.address)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 text-sm text-white/75 hover:text-white"
                >
                    <MapPin className="size-4 text-sky-400" />
                    {event.address}
                </a>
            )}
            <p className="flex items-center gap-1.5 text-sm text-white/55">
                <Users className="size-4" />
                {event.capacity
                    ? tr('Зареєстровано {n} з {cap}', {
                          n: event.going,
                          cap: event.capacity,
                      })
                    : tr('Зареєстровано: {n}', { n: event.going })}
                {data.can_manage &&
                    event.checked_in > 0 &&
                    ` · ${tr('прийшли: {n}', { n: event.checked_in })}`}
            </p>

            {ticket ? (
                <div className="flex flex-wrap items-center gap-4">
                    <TicketQr value={ticket.qr} />
                    <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-white">
                            <Ticket className="size-4 text-sky-400" />
                            {ticket.checked_in
                                ? tr('Ви вже на місці ✓')
                                : tr('Ваш квиток')}
                        </p>
                        <p className="font-mono text-lg tracking-[0.2em] text-white">
                            {ticket.code}
                        </p>
                        <p className="text-xs text-white/50">
                            {tr('Покажіть QR або код організатору на вході.')}
                        </p>
                        {!ticket.checked_in &&
                            !event.past &&
                            (!ticket.paid || event.refundable) && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                        window.confirm(
                                            ticket.paid
                                                ? tr(
                                                      'Повернути квиток? {price} повернуться на баланс.',
                                                      {
                                                          price: gc(
                                                              ticket.paid,
                                                          ),
                                                      },
                                                  )
                                                : tr('Скасувати реєстрацію?'),
                                        ) &&
                                        void run('DELETE', `${url}/register`)
                                    }
                                    className="text-xs text-white/50 hover:text-red-400"
                                >
                                    {ticket.paid
                                        ? tr('Повернути квиток')
                                        : tr('Скасувати реєстрацію')}
                                </button>
                            )}
                    </div>
                </div>
            ) : paid ? (
                event.sale_open && (
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            disabled={
                                busy ||
                                event.full ||
                                data.balance < event.ticket_price
                            }
                            onClick={buy}
                            className="btn-glow inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50"
                        >
                            <Ticket className="size-4" />
                            {event.full
                                ? tr('Місць немає')
                                : tr('Купити квиток — {price}', {
                                      price: gc(event.ticket_price),
                                  })}
                        </button>
                        <span className="text-xs text-white/50">
                            {tr('На балансі: {sum}', {
                                sum: gc(data.balance),
                            })}
                            {data.balance < event.ticket_price && (
                                <Link
                                    href="/plus/billing"
                                    className="ml-2 text-sky-400 hover:text-white"
                                >
                                    {tr('Поповнити')}
                                </Link>
                            )}
                        </span>
                    </div>
                )
            ) : (
                !event.past && (
                    <button
                        type="button"
                        disabled={busy || event.full}
                        onClick={() => void run('POST', `${url}/register`)}
                        className="btn-glow inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50"
                    >
                        <Ticket className="size-4" />
                        {event.full
                            ? tr('Місць немає')
                            : tr('Зареєструватися безкоштовно')}
                    </button>
                )
            )}

            {event.sold !== null && (
                <p className="text-sm text-white/60">
                    {event.settled
                        ? tr('Квитки розраховано: зібрано {sum}.', {
                              sum: gc(event.sold),
                          })
                        : tr(
                              'Зібрано за квитки: {sum}. GC надійдуть через добу після зустрічі.',
                              { sum: gc(event.sold) },
                          )}
                </p>
            )}

            {data.can_manage && (
                <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!code.trim()) return;
                        void run('POST', `${url}/check-in`, { code }).then(
                            (ok) => ok && setCode(''),
                        );
                    }}
                >
                    <label className="sr-only" htmlFor="meetup-code">
                        {tr('Код квитка')}
                    </label>
                    <input
                        id="meetup-code"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder={tr('Код квитка для відмітки на вході')}
                        className="input-glass h-10 min-w-0 flex-1 rounded-xl px-3 font-mono text-sm text-white uppercase placeholder:font-sans placeholder:text-white/30 placeholder:normal-case"
                    />
                    <button
                        type="submit"
                        disabled={busy || !code.trim()}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-white/[0.07] px-3.5 text-sm font-medium text-white hover:bg-white/[0.11]"
                    >
                        <ScanLine className="size-4" />
                        {tr('Відмітити')}
                    </button>
                </form>
            )}

            {data.guests.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label={tr('Гості')}>
                    {data.guests.map((g) => (
                        <li
                            key={g.user.id}
                            className={cn(
                                'relative',
                                data.can_manage &&
                                    !g.checked_in &&
                                    'opacity-60',
                            )}
                            title={g.user.name}
                        >
                            <UserAvatar user={g.user} size="sm" />
                            {g.checked_in && (
                                <Check
                                    aria-label={tr('на місці')}
                                    className="absolute -right-1 -bottom-1 size-4 rounded-full bg-emerald-500 p-0.5 text-white"
                                />
                            )}
                        </li>
                    ))}
                </ul>
            )}

            {data.album ? (
                <Link
                    href={`/albums/${data.album.id}`}
                    className="inline-flex items-center gap-1.5 text-sm text-sky-400 hover:text-white"
                >
                    <Images className="size-4" />
                    {tr('Фотоальбом зустрічі ({n})', { n: data.album.photos })}
                </Link>
            ) : (
                data.can_manage && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run('POST', `${url}/album`)}
                        className="inline-flex items-center gap-1.5 text-sm text-sky-400 hover:text-white"
                    >
                        <Images className="size-4" />
                        {tr('Створити фотоальбом зустрічі')}
                    </button>
                )
            )}
        </div>
    );
}
