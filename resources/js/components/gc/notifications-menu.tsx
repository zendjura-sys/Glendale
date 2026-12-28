import { formatText } from '@/components/gc/inline-format';
import { ModuleIcon } from '@/components/gc/module-icon';
import { Link, usePage } from '@inertiajs/react';
import {
    Clapperboard,
    Archive,
    ShieldAlert,
    BadgePercent,
    Headphones,
    Radio,
    UserRoundSearch,
    AlarmClock,
    Bell,
    BellOff,
    CalendarDays,
    ClipboardCheck,
    Crown,
    Gavel,
    Heart,
    Package,
    Phone,
    Wallet,
    ImageIcon,
    MessageSquare,
    PenSquare,
    Shield,
    ShieldCheck,
    UserCheck,
    Sunrise,
    Trophy,
    UserPlus,
    Gift,
    Layers,
    RefreshCw,
    Rocket,
    CalendarRange,
    Megaphone,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/api';
import { pauseActive, pauseLabel } from '@/lib/pause';
import { playCategorySound } from '@/lib/sounds';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import { NotificationActions } from '@/components/gc/notification-actions';
import type { NotificationItem } from '@/types';
import { UserAvatar } from './user-avatar';
import { AlertNotification } from '@/components/alerts/alert-notification';
import { PausePicker } from './pause-picker';
import { SnoozePicker } from '@/components/gc/notification-snooze';
import { WebPushButton } from './web-push-toggle';
import { tr } from '@/lib/i18n';

const kindIcon: Record<string, { icon: typeof Bell; className: string }> = {
    post_like: { icon: Heart, className: 'bg-red-500' },
    post_comment: { icon: MessageSquare, className: 'bg-gc-blue' },
    comment_reply: { icon: MessageSquare, className: 'bg-gc-blue' },
    wall_post: { icon: PenSquare, className: 'bg-gc-purple' },
    friend_request: { icon: UserPlus, className: 'bg-emerald-500' },
    friend_accepted: { icon: UserCheck, className: 'bg-emerald-500' },
    community_request: { icon: Shield, className: 'bg-gc-indigo' },
    community_approved: { icon: ShieldCheck, className: 'bg-gc-indigo' },
    photo_like: { icon: Heart, className: 'bg-red-500' },
    photo_comment: { icon: ImageIcon, className: 'bg-[#38bdf8]' },
    family_application: { icon: UserPlus, className: 'bg-amber-500' },
    family_accepted: { icon: Crown, className: 'bg-amber-500' },
    family_report: { icon: ClipboardCheck, className: 'bg-amber-500' },
    family_review: { icon: ClipboardCheck, className: 'bg-emerald-500' },
    family_cashout: { icon: Wallet, className: 'bg-emerald-500' },
    family_bank: { icon: Wallet, className: 'bg-emerald-500' },
    family_sanction: { icon: Gavel, className: 'bg-red-500' },
    family_kicked: { icon: Gavel, className: 'bg-red-500' },
    family_warehouse: { icon: Package, className: 'bg-red-500' },
    family_rally: { icon: Megaphone, className: 'bg-primary' },
    family_event: { icon: CalendarDays, className: 'bg-gc-indigo' },
    event_reminder: { icon: AlarmClock, className: 'bg-amber-500' },
    message_reminder: { icon: AlarmClock, className: 'bg-amber-500' },
    call_plan: { icon: AlarmClock, className: 'bg-amber-500' },
    party_join: { icon: UserRoundSearch, className: 'bg-gc-indigo' },
    party_invite: { icon: UserRoundSearch, className: 'bg-primary' },
    stream_live: { icon: Radio, className: 'bg-red-500' },
    listen_room: { icon: Headphones, className: 'bg-gc-indigo' },
    tournament: { icon: Trophy, className: 'bg-amber-500' },
    clip_of_week: { icon: Trophy, className: 'bg-amber-500' },
    giveaway: { icon: Gift, className: 'bg-emerald-500' },
    price_drop: { icon: BadgePercent, className: 'bg-primary' },
    game_release: { icon: Rocket, className: 'bg-primary' },
    morning_digest: { icon: Sunrise, className: 'bg-primary' },
    weekly_digest: { icon: CalendarRange, className: 'bg-primary' },
    new_login: { icon: ShieldAlert, className: 'bg-amber-500' },
    data_export: { icon: Archive, className: 'bg-primary' },
    episode_new: { icon: Clapperboard, className: 'bg-rose-500' },
    referral_joined: { icon: UserPlus, className: 'bg-emerald-500' },
    plus_gifted: { icon: Gift, className: 'bg-indigo-500' },
    level_up: { icon: Trophy, className: 'bg-amber-500' },
    card_gift: { icon: Gift, className: 'bg-violet-500' },
    card_earned: { icon: Layers, className: 'bg-sky-500' },
    wallet_topup: { icon: Wallet, className: 'bg-emerald-500' },
    plus_renewed: { icon: RefreshCw, className: 'bg-indigo-500' },
    plus_renewal_failed: { icon: Wallet, className: 'bg-amber-500' },
    plus_charge: { icon: RefreshCw, className: 'bg-indigo-500' },
    plus_soon: { icon: AlarmClock, className: 'bg-amber-500' },
    plus_ended: { icon: AlarmClock, className: 'bg-amber-500' },
    plus_trial_ending: { icon: AlarmClock, className: 'bg-amber-500' },
    plus_gifted_group: { icon: Gift, className: 'bg-indigo-500' },
    payment_paid: { icon: Wallet, className: 'bg-emerald-500' },
    payment_refunded: { icon: Wallet, className: 'bg-emerald-500' },
    payment_failed: { icon: Wallet, className: 'bg-amber-500' },
    phone_offer: { icon: Gift, className: 'bg-sky-500' },
    phone_offer_result: { icon: Phone, className: 'bg-indigo-500' },
};

const familyIcon = { icon: Crown, className: 'bg-amber-500' };

export function NotificationsMenu() {
    const { counters } = usePage().props;
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState<NotificationItem[] | null>(null);
    const [unread, setUnread] = useState(counters?.notifications ?? 0);
    // Звук, коли непрочитаних сповіщень побільшало (нове прийшло з наступною сторінкою).
    // Звук — за категорією найсвіжішого (друг у грі, сім’я, дзвінок) або загальний.
    const user = usePage().props.auth.user;
    const until = user?.paused_until;
    const paused = pauseActive(until);
    const seen = useRef(counters?.notifications ?? 0);
    useEffect(() => {
        const count = counters?.notifications ?? 0;
        if (count > seen.current && !pauseActive(user?.paused_until))
            playCategorySound(counters?.notify_sound, user);
        seen.current = count;
    }, [counters?.notifications, counters?.notify_sound, user]);
    const boxRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    // Панель живе поза шапкою (портал): усередині скляної шапки її скло не розмивало б сторінку.
    const [anchor, setAnchor] = useState({ top: 64, right: 12 });

    useEffect(
        () => setUnread(counters?.notifications ?? 0),
        [counters?.notifications],
    );

    useEffect(() => {
        const onClick = (event: MouseEvent) => {
            const target = event.target as Node;
            if (
                !boxRef.current?.contains(target) &&
                !panelRef.current?.contains(target)
            ) {
                setOpen(false);
            }
        };
        const onKey = (event: KeyboardEvent) =>
            event.key === 'Escape' && setOpen(false);
        window.addEventListener('mousedown', onClick);
        window.addEventListener('keydown', onKey);

        return () => {
            window.removeEventListener('mousedown', onClick);
            window.removeEventListener('keydown', onKey);
        };
    }, []);

    const toggle = () => {
        const next = !open;
        const rect = boxRef.current?.getBoundingClientRect();
        if (next && rect) {
            setAnchor({
                top: Math.round(rect.bottom + 8),
                right: Math.max(12, Math.round(window.innerWidth - rect.right)),
            });
        }
        setOpen(next);

        if (next) {
            void api<{ notifications: NotificationItem[]; unread: number }>(
                'GET',
                '/notifications',
            ).then((response) => {
                setItems(response.notifications);

                if (response.unread > 0) {
                    void api('POST', '/notifications/read').then(() =>
                        setUnread(0),
                    );
                }
            });
        }
    };

    return (
        <div ref={boxRef} className="relative">
            <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-haspopup="dialog"
                className={cn(
                    'gc-icon-button relative flex size-10 items-center justify-center rounded-xl transition',
                    open && 'bg-white/[0.07] text-white',
                )}
                aria-label={[
                    unread > 0
                        ? tr('Сповіщення: {count} нових', { count: unread })
                        : tr('Сповіщення'),
                    paused && `${tr('на паузі')} ${pauseLabel(until!)}`,
                ]
                    .filter(Boolean)
                    .join(', ')}
                title={
                    paused
                        ? `${tr('Сповіщення на паузі')} ${pauseLabel(until!)}`
                        : undefined
                }
            >
                {paused ? (
                    <BellOff className="size-[19px] text-amber-400" />
                ) : (
                    <ModuleIcon name="bell" animated size={19} />
                )}
                {unread > 0 && (
                    <span
                        aria-hidden
                        className="absolute top-0.5 right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[11px] leading-none font-bold text-white"
                    >
                        {unread > 99 ? '99+' : unread}
                    </span>
                )}
            </button>

            {open &&
                createPortal(
                    <>
                        <button
                            type="button"
                            aria-label={tr('Закрити сповіщення')}
                            onClick={() => setOpen(false)}
                            className="fixed inset-0 z-40 bg-background/70 sm:hidden"
                        />
                        <div
                            ref={panelRef}
                            role="dialog"
                            aria-modal="true"
                            aria-label={tr('Сповіщення')}
                            style={
                                {
                                    '--nt': `${anchor.top}px`,
                                    '--nr': `${anchor.right}px`,
                                } as CSSProperties
                            }
                            className="gc-float-menu fixed inset-x-3 top-16 z-[60] flex max-h-[min(70dvh,calc(100dvh-env(safe-area-inset-bottom)-8.5rem))] animate-rise flex-col overflow-hidden rounded-2xl bg-deep sm:inset-x-auto sm:top-[var(--nt)] sm:right-[var(--nr)] sm:max-h-[60vh] sm:w-[min(380px,calc(100vw-2rem))]"
                        >
                            <div className="flex shrink-0 items-center justify-between px-4 py-3">
                                <span className="font-display text-sm font-semibold">
                                    {tr('Сповіщення')}
                                </span>
                                <WebPushButton />
                            </div>
                            <div className="shrink-0 px-4 pb-2 empty:hidden">
                                <PausePicker />
                            </div>
                            <div className="min-h-0 overflow-y-auto overscroll-contain p-1.5">
                                {items === null ? (
                                    Array.from({ length: 4 }).map((_, i) => (
                                        <div
                                            key={i}
                                            className="flex items-center gap-3 px-2.5 py-2.5"
                                        >
                                            <span className="skeleton size-10 rounded-full" />
                                            <span className="flex-1 space-y-2">
                                                <span className="skeleton block h-3 w-3/4 rounded" />
                                                <span className="skeleton block h-3 w-1/3 rounded" />
                                            </span>
                                        </div>
                                    ))
                                ) : items.length === 0 ? (
                                    <div className="px-4 py-10 text-center">
                                        <Bell className="mx-auto mb-3 size-8 text-white/20" />
                                        <p className="text-sm text-white/50">
                                            {tr(
                                                'Поки що тихо. Тут з’являться вподобання, коментарі та заявки.',
                                            )}
                                        </p>
                                    </div>
                                ) : (
                                    items.map((item) => {
                                        if (item.alert)
                                            return (
                                                <AlertNotification
                                                    key={item.id}
                                                    item={item}
                                                    onOpen={() =>
                                                        setOpen(false)
                                                    }
                                                />
                                            );
                                        return (
                                            <NotificationRow
                                                key={item.id}
                                                item={item}
                                                onOpen={() => setOpen(false)}
                                                onSnoozed={() =>
                                                    setItems(
                                                        (list) =>
                                                            list?.filter(
                                                                (n) =>
                                                                    n.id !==
                                                                    item.id,
                                                            ) ?? null,
                                                    )
                                                }
                                            />
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </>,
                    document.body,
                )}
        </div>
    );
}

/** Рядок сповіщення: аватар (або два для згрупованих), значок типу, текст і час. */
export function NotificationRow({
    item,
    onOpen,
    onSnoozed,
}: {
    item: NotificationItem;
    onOpen?: () => void;
    /** Відкладено — рядок зникає зі списку. */
    onSnoozed?: () => void;
}) {
    const [snoozing, setSnoozing] = useState(false);
    const meta =
        kindIcon[item.kind] ??
        (item.kind.startsWith('family_')
            ? familyIcon
            : {
                  icon: Bell,
                  className: 'bg-white/20',
              });
    const Icon = meta.icon;

    return (
        <div className="relative">
            <Link
                href={item.url ?? '#'}
                onClick={onOpen}
                className={cn(
                    'flex gap-3 rounded-xl px-2.5 py-2.5 transition hover:bg-white/5',
                    item.can_snooze && onSnoozed && 'pr-12',
                    !item.read && 'bg-gc-blue/[0.06]',
                )}
            >
                <span className="relative">
                    {(item.actors?.length ?? 0) > 1 && (item.count ?? 1) > 1 ? (
                        <span className="relative block size-11">
                            <UserAvatar
                                user={item.actors![1]}
                                size="sm"
                                showOnline={false}
                                className="absolute top-0 left-0"
                            />
                            <UserAvatar
                                user={item.actors![0]}
                                size="sm"
                                showOnline={false}
                                className="absolute right-0 bottom-0 ring-2 ring-(--gc-l1)"
                            />
                        </span>
                    ) : item.actor ? (
                        <UserAvatar
                            user={item.actor}
                            size="md"
                            showOnline={false}
                        />
                    ) : (
                        <span
                            className={cn(
                                'flex size-11 items-center justify-center rounded-full',
                                meta.className,
                            )}
                        >
                            <Icon className="size-5 text-white" />
                        </span>
                    )}
                    {item.actor && (
                        <span
                            className={cn(
                                'absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full ring-2 ring-(--gc-l1)',
                                meta.className,
                            )}
                        >
                            <Icon className="size-3 text-white" />
                        </span>
                    )}
                </span>
                <span className="min-w-0 flex-1 text-sm leading-snug break-words">
                    {groupedLine(item) ?? (
                        <>
                            <span className="font-semibold text-white">
                                {item.actor?.name}
                            </span>{' '}
                            <span className="text-white/70">{item.text}</span>
                        </>
                    )}
                    {item.excerpt && (
                        <span className="mt-0.5 block truncate text-xs text-white/45">
                            «{formatText(item.excerpt)}»
                        </span>
                    )}
                    <span className="mt-1 block text-xs text-white/40">
                        {timeAgo(item.created_at)}
                    </span>
                </span>
            </Link>
            {item.can_snooze && onSnoozed && (
                <button
                    type="button"
                    aria-label={tr('Нагадати пізніше')}
                    title={tr('Нагадати пізніше')}
                    aria-expanded={snoozing}
                    onClick={() => setSnoozing((v) => !v)}
                    className="gc-icon-button absolute top-2 right-1.5 grid size-9 place-items-center rounded-xl text-white/60 transition hover:text-white"
                >
                    <AlarmClock className="size-4" />
                </button>
            )}
            {snoozing && onSnoozed && (
                <SnoozePicker id={item.id} onDone={onSnoozed} />
            )}
            {item.actions && item.actions.length > 0 && (
                <NotificationActions actions={item.actions} />
            )}
        </div>
    );
}

/** «Олена, Петро та ще 3 оцінили ваш запис» — для згрупованих лайків, реакцій на фото й коментарів. */
function groupedLine(item: NotificationItem) {
    const count = item.count ?? 1;
    const actors = item.actors ?? [];
    if (count < 2 || actors.length === 0) return null;
    const shown = actors.slice(0, 2).map((a) => a.name);
    const rest = count - shown.length;
    const verb =
        {
            post_like: tr('оцінили ваш запис'),
            photo_like: tr('оцінили ваше фото'),
            post_comment: tr('прокоментували ваш запис'),
        }[item.kind] ?? item.text;

    return (
        <>
            <span className="font-semibold text-white">
                {shown.join(', ')}
                {rest > 0 && ` ${tr('та ще {n}', { n: rest })}`}
            </span>{' '}
            <span className="text-white/70">{verb}</span>
        </>
    );
}
