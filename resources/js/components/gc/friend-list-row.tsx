import { Link, router, usePage } from '@inertiajs/react';
import {
    Check,
    Ellipsis,
    Gamepad2,
    MapPin,
    MessageCircle,
    Swords,
    Tag,
    UserMinus,
    UserRound,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { whyLine } from '@/components/party/teammates';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { friendListAllowed } from '@/lib/modes';
import { CONTENT_CACHE, contentPrefetch } from '@/lib/prefetch';
import { cn } from '@/lib/utils';
import type { FriendList, PersonCard as Person } from '@/types';
import { FriendButton } from './friend-button';
import { LookalikeNotice } from './lookalike-notice';
import { nameDisplayProps, PlusBadge } from './plus';
import { UserAvatar } from './user-avatar';
import { VerifiedBadge } from './verified-badge';

const listLabel: Record<FriendList, string> = {
    raid: tr('Рейд'),
    cinema: tr('Кіно'),
    work: tr('Робота'),
};

/** Компактна строка друга — список за замовчуванням на телефоні. */
export function FriendListRow({ person }: { person: Person }) {
    const { modules } = usePage().props;
    const [busy, setBusy] = useState(false);
    const canCall =
        person.relation === 'friends' &&
        modules.includes('party') &&
        (person.zone === 'playing' || person.zone === 'online');
    const opts = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
    };

    const playing = person.playing?.label ?? null;
    const subtitle =
        playing ?? (whyLine(person) || person.city || `@${person.username}`);

    const row = (
        <div className="gc-list-row">
            <Link
                href={`/${person.username}`}
                prefetch={contentPrefetch()}
                cacheFor={CONTENT_CACHE}
                className="shrink-0"
            >
                <UserAvatar
                    user={person}
                    size="md"
                    className="!size-12"
                    showOnline
                />
            </Link>

            <div className="min-w-0 flex-1">
                <Link
                    href={`/${person.username}`}
                    prefetch={contentPrefetch()}
                    cacheFor={CONTENT_CACHE}
                    className="flex min-w-0 items-center gap-1"
                >
                    <span
                        {...nameDisplayProps(person.plus)}
                        className={cn(
                            'truncate text-[15px] font-semibold text-white',
                            nameDisplayProps(person.plus).className,
                        )}
                    >
                        {person.alias || person.name}
                    </span>
                    {person.is_verified && (
                        <VerifiedBadge
                            kind={person.verified_kind}
                            className="size-3.5 shrink-0"
                        />
                    )}
                    {person.plus && <PlusBadge className="size-3.5 shrink-0" />}
                    {person.list && friendListAllowed(person.list, modules) && (
                        <span className="ml-0.5 shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-white/60">
                            {listLabel[person.list]}
                        </span>
                    )}
                </Link>
                <p
                    className={cn(
                        'mt-0.5 truncate text-[13px]',
                        playing
                            ? 'text-emerald-300'
                            : 'text-[var(--gc-text-2)]',
                    )}
                >
                    {playing && (
                        <Gamepad2
                            aria-label={tr('Грає')}
                            className="mr-1 inline size-3.5 align-[-2px]"
                        />
                    )}
                    {!playing && subtitle === person.city && (
                        <MapPin
                            aria-hidden
                            className="mr-0.5 inline size-3 align-[-1px]"
                        />
                    )}
                    {subtitle}
                </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
                {person.relation === 'incoming' ? (
                    <>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                                router.post(
                                    `/friends/${person.username}/accept`,
                                    {},
                                    opts,
                                )
                            }
                            className="flex h-8 items-center gap-1 rounded-xl border border-emerald-400/20 bg-emerald-500/15 px-2.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                        >
                            <Check className="size-3.5" />
                            {tr('Прийняти')}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            aria-label={tr('Відхилити')}
                            onClick={() =>
                                router.delete(
                                    `/friends/${person.username}`,
                                    opts,
                                )
                            }
                            className="flex size-8 items-center justify-center rounded-xl bg-[var(--gc-l2)] text-white/70 transition hover:bg-[var(--gc-l3)] disabled:opacity-50"
                        >
                            <X className="size-3.5" />
                        </button>
                    </>
                ) : (
                    <>
                        {canCall && <CallButton person={person} />}
                        <Link
                            href={`/messages/with/${person.username}`}
                            aria-label={tr('Написати')}
                            className="gc-soft-btn grid size-10 place-items-center !p-0"
                        >
                            <MessageCircle className="size-4" />
                        </Link>
                        {person.relation === 'friends' ? (
                            <FriendRowMenu person={person} />
                        ) : person.relation ? (
                            <FriendButton
                                quiet
                                username={person.username}
                                relation={person.relation}
                                size="sm"
                            />
                        ) : null}
                    </>
                )}
            </div>
        </div>
    );

    return person.lookalike ? (
        <div>
            {row}
            <LookalikeNotice
                lookalike={person.lookalike}
                person={person}
                className="mt-1"
            />
        </div>
    ) : (
        row
    );
}

/** Один дотик — і другові йде запрошення в паті; далі кнопка веде в це паті. */
function CallButton({ person }: { person: Person }) {
    const [state, setState] = useState('idle');

    if (state.startsWith('/')) {
        return (
            <Link
                href={state}
                className="gc-soft-btn inline-flex h-10 items-center gap-1.5 px-3 text-[13px] font-semibold"
            >
                <Check className="size-4" />
                <span className="max-sm:sr-only">{tr('До паті')}</span>
            </Link>
        );
    }

    const call = async () => {
        setState('busy');
        try {
            const r = await api<{ url: string; message: string }>(
                'POST',
                `/friends/${person.username}/call`,
            );
            toast.success(r.message);
            setState(r.url);
        } catch (e) {
            toast.error(
                e instanceof ApiError
                    ? e.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
            setState('idle');
        }
    };

    return (
        <button
            type="button"
            disabled={state === 'busy'}
            onClick={() => void call()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3 text-[13px] font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-60"
        >
            <Swords className="size-4" />
            <span className="max-sm:sr-only">{tr('Покликати')}</span>
        </button>
    );
}

function FriendRowMenu({ person }: { person: Person }) {
    const [markOpen, setMarkOpen] = useState(false);
    const [nickname, setNickname] = useState(person.alias ?? '');
    const [note, setNote] = useState(person.note ?? '');
    const [list, setList] = useState<FriendList | ''>(person.list ?? '');
    const { modules } = usePage().props;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                aria-label={tr('Дії з другом')}
                className="grid size-10 place-items-center rounded-xl text-[var(--gc-text-2)] transition outline-none hover:bg-[var(--gc-l3)]"
            >
                <Ellipsis className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                className="glass-strong w-56 rounded-xl p-1 text-white"
            >
                {person.markable && (
                    <DropdownMenuItem
                        className="rounded-lg"
                        onSelect={(e) => {
                            e.preventDefault();
                            setMarkOpen(true);
                        }}
                    >
                        <Tag className="size-4" />
                        {tr('Змінити позначку')}
                    </DropdownMenuItem>
                )}
                <DropdownMenuItem
                    className="rounded-lg"
                    onSelect={() => router.visit(`/${person.username}`)}
                >
                    <UserRound className="size-4" />
                    {tr('Перейти в профіль')}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-white/10" />
                <DropdownMenuItem
                    className="rounded-lg text-red-400 focus:bg-red-500/10 focus:text-red-400"
                    onSelect={() =>
                        router.delete(`/friends/${person.username}`, {
                            preserveScroll: true,
                        })
                    }
                >
                    <UserMinus className="size-4 text-red-400" />
                    {tr('Видалити з друзів')}
                </DropdownMenuItem>
            </DropdownMenuContent>
            {markOpen && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={tr('Нотатка й список')}
                    className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center"
                >
                    <form
                        className="gc-solid w-full max-w-sm space-y-2 rounded-2xl p-3.5"
                        onSubmit={(event) => {
                            event.preventDefault();
                            router.put(
                                `/friends/${person.username}/mark`,
                                {
                                    nickname,
                                    note,
                                    list: list || null,
                                },
                                {
                                    preserveScroll: true,
                                    onSuccess: () => setMarkOpen(false),
                                },
                            );
                        }}
                    >
                        <p className="text-sm font-semibold text-white">
                            {tr('Змінити позначку')}
                        </p>
                        <input
                            value={nickname}
                            onChange={(e) => setNickname(e.target.value)}
                            maxLength={40}
                            placeholder={tr('Своє ім’я')}
                            className="input-glass h-9 w-full rounded-xl px-3 text-xs text-white placeholder:text-white/30 focus:outline-none"
                        />
                        <input
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            maxLength={280}
                            placeholder={tr('Нотатка лише для вас')}
                            className="input-glass h-9 w-full rounded-xl px-3 text-xs text-white placeholder:text-white/30 focus:outline-none"
                        />
                        <select
                            aria-label={tr('Список друзів')}
                            value={list}
                            onChange={(e) =>
                                setList(e.target.value as FriendList | '')
                            }
                            className="input-glass h-9 w-full rounded-xl px-3 text-xs text-white focus:outline-none"
                        >
                            <option value="">{tr('Без списку')}</option>
                            {friendListAllowed('raid', modules) && (
                                <option value="raid">{tr('Рейд')}</option>
                            )}
                            {friendListAllowed('cinema', modules) && (
                                <option value="cinema">{tr('Кіно')}</option>
                            )}
                            <option value="work">{tr('Робота')}</option>
                        </select>
                        <div className="flex gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setMarkOpen(false)}
                                className="h-9 flex-1 rounded-xl bg-white/[0.06] text-xs font-medium text-white/70"
                            >
                                {tr('Скасувати')}
                            </button>
                            <button
                                type="submit"
                                className="h-9 flex-1 rounded-xl bg-white text-xs font-semibold text-black"
                            >
                                {tr('Зберегти')}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </DropdownMenu>
    );
}
