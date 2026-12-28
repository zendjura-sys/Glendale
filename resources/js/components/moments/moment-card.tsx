import { Link, router } from '@inertiajs/react';
import {
    Flag,
    Download,
    ExternalLink,
    Heart,
    ImagePlus,
    Play,
    Smartphone,
    Trash2,
    Vote,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { selectClass } from '@/components/gc/admin';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api, ApiError } from '@/lib/api';
import { shortNumber, timeAgo } from '@/lib/format';
import { ReportDialog, useCanReport } from '@/components/gc/report-dialog';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

export type MomentCardData = {
    id: number;
    title: string;
    provider: 'youtube' | 'twitch' | 'medal' | 'upload';
    provider_label: string;
    url: string;
    player: string | null;
    /** Власний кліп: пряме відео й стан обробки. */
    video?: string | null;
    status?: 'ready' | 'processing' | 'failed';
    duration?: number | null;
    thumbnail: string | null;
    likes: number;
    liked: boolean;
    can_delete: boolean;
    user: UserCard;
    game: { id?: number; slug: string; name: string } | null;
    server: { slug: string; name: string } | null;
    created_at: string;
    mine?: boolean;
    /** Хто бачить кліп: лише у власних. */
    visibility?: 'all' | 'friends' | 'me';
    /** Вертикальна версія 9:16 (TikTok, Shorts). */
    vertical?: string | null;
    vertical_status?: 'processing' | 'ready' | 'failed' | null;
    can_vertical?: boolean;
    can_vote?: boolean;
    /** У голосуванні «Кліп тижня в грі». */
    votes?: number;
};

const failToast = (e: unknown) =>
    toast.error(
        e instanceof ApiError
            ? e.message
            : tr('Щось пішло не так. Спробуйте ще раз.'),
    );

const PROVIDER_TONE: Record<string, string> = {
    youtube: 'bg-red-500/85',
    twitch: 'bg-sky-500/85',
    medal: 'bg-amber-500/85',
    upload: 'bg-indigo-500/85',
};

/** Кліп: обкладинка → плеєр по натисканню, автор, гра й «подобається». */
export function MomentCard({
    moment,
    voted,
    onVote,
}: {
    moment: MomentCardData;
    /** Голос глядача в цьому голосуванні — за цей кліп. */
    voted?: boolean;
    onVote?: () => void;
}) {
    const coversOn = usePlugin('stream_covers');
    const canReport = useCanReport(moment.user.id);
    const [reporting, setReporting] = useState(false);
    const [thumb, setThumb] = useState(moment.thumbnail);
    const [vertical, setVertical] = useState({
        url: moment.vertical ?? null,
        status: moment.vertical_status ?? null,
    });
    const [verticalMenu, setVerticalMenu] = useState(false);
    const [busy, setBusy] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [liked, setLiked] = useState(moment.liked);
    const [likes, setLikes] = useState(moment.likes);
    const [visibility, setVisibility] = useState(moment.visibility);

    const changeVisibility = (next: 'all' | 'friends' | 'me') => {
        const before = visibility;
        setVisibility(next);
        api('PATCH', `/moments/${moment.id}/visibility`, {
            visibility: next,
        }).catch((e: unknown) => {
            setVisibility(before);
            failToast(e);
        });
    };

    const like = () => {
        setLiked(!liked);
        setLikes((n) => n + (liked ? -1 : 1));
        api<{ liked: boolean; likes: number }>(
            'POST',
            `/moments/${moment.id}/like`,
        )
            .then((r) => {
                setLiked(r.liked);
                setLikes(r.likes);
            })
            .catch(() => {
                setLiked(moment.liked);
                setLikes(moment.likes);
            });
    };

    return (
        <article className="gc-solid flex min-w-0 flex-col overflow-hidden rounded-2xl">
            <div className="relative aspect-video w-full bg-black/40">
                {moment.status === 'processing' ||
                moment.status === 'failed' ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/50 text-center text-sm text-white/80">
                        {moment.status === 'processing' ? (
                            <>
                                <span className="size-6 animate-spin rounded-full border-2 border-white/30 border-t-white motion-reduce:animate-none" />
                                {tr('Обрізаємо й стискаємо…')}
                            </>
                        ) : (
                            tr('Не вдалося обробити відео')
                        )}
                    </div>
                ) : playing && moment.video ? (
                    <video
                        src={moment.video}
                        poster={thumb ?? undefined}
                        controls
                        autoPlay
                        playsInline
                        className="absolute inset-0 size-full bg-black object-contain"
                    />
                ) : playing && moment.player ? (
                    <iframe
                        src={moment.player}
                        title={moment.title}
                        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                        allowFullScreen
                        className="absolute inset-0 size-full"
                    />
                ) : (
                    <button
                        type="button"
                        onClick={() =>
                            moment.player || moment.video
                                ? setPlaying(true)
                                : window.open(moment.url, '_blank', 'noopener')
                        }
                        aria-label={tr('Дивитися «{title}»', {
                            title: moment.title,
                        })}
                        className="group absolute inset-0 block size-full"
                    >
                        {thumb ? (
                            <img
                                src={thumb}
                                alt=""
                                loading="lazy"
                                className="size-full object-cover transition group-hover:opacity-90"
                            />
                        ) : (
                            <span className="block size-full bg-gradient-to-br from-gc-indigo/40 via-black/40 to-black/70" />
                        )}
                        <span className="absolute inset-0 flex items-center justify-center">
                            <span className="flex size-14 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition group-hover:scale-105">
                                {moment.player || moment.video ? (
                                    <Play className="ml-0.5 size-6 fill-white" />
                                ) : (
                                    <ExternalLink className="size-6" />
                                )}
                            </span>
                        </span>
                        <span
                            className={cn(
                                'absolute top-2.5 left-2.5 rounded-chip px-2 py-0.5 text-[11px] font-semibold text-white',
                                PROVIDER_TONE[moment.provider],
                            )}
                        >
                            {moment.provider_label}
                        </span>
                        {moment.duration ? (
                            <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                                {Math.floor(moment.duration / 60)}:
                                {String(moment.duration % 60).padStart(2, '0')}
                            </span>
                        ) : null}
                    </button>
                )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
                <h3 className="line-clamp-2 font-semibold break-words text-white">
                    {moment.title}
                </h3>
                <div className="flex flex-wrap gap-1.5 text-xs">
                    {moment.game && (
                        <Link
                            href={`/moments?game=${moment.game.slug}`}
                            className="gc-solid-2 max-w-full truncate rounded-control px-2.5 py-0.5 text-white/70 hover:text-white"
                        >
                            🎮 {moment.game.name}
                        </Link>
                    )}
                    {moment.server && (
                        <Link
                            href={`/servers/${moment.server.slug}`}
                            className="gc-solid-2 max-w-full truncate rounded-control px-2.5 py-0.5 text-white/70 hover:text-white"
                        >
                            {moment.server.name}
                        </Link>
                    )}
                </div>
                {visibility && (
                    <label className="flex items-center gap-2 text-xs text-white/60">
                        {tr('Хто бачить')}
                        <select
                            value={visibility}
                            onChange={(e) =>
                                changeVisibility(
                                    e.target.value as 'all' | 'friends' | 'me',
                                )
                            }
                            className={cn(selectClass, 'h-9 w-auto flex-1')}
                        >
                            <option value="all">{tr('Усі')}</option>
                            <option value="friends">{tr('Лише друзі')}</option>
                            <option value="me">{tr('Лише я')}</option>
                        </select>
                    </label>
                )}
                {(moment.can_vertical ||
                    (moment.mine && coversOn) ||
                    vertical.url ||
                    onVote) && (
                    <div className="flex flex-wrap gap-1.5 text-xs">
                        {onVote && moment.can_vote !== false && (
                            <button
                                type="button"
                                onClick={onVote}
                                aria-pressed={voted}
                                className={cn(
                                    'inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 font-semibold',
                                    voted
                                        ? 'bg-primary text-primary-foreground'
                                        : 'gc-solid-2 text-white/80 hover:text-white',
                                )}
                            >
                                <Vote className="size-3.5" />
                                {voted ? tr('Ваш голос') : tr('Голосувати')}
                                {moment.votes !== undefined && (
                                    <span className="tabular-nums opacity-80">
                                        · {moment.votes}
                                    </span>
                                )}
                            </button>
                        )}
                        {vertical.url ? (
                            <a
                                href={vertical.url}
                                download
                                className="gc-solid-2 inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 font-semibold text-white/80 hover:text-white"
                            >
                                <Download className="size-3.5" />
                                {tr('Вертикально 9:16')}
                            </a>
                        ) : null}
                        {moment.can_vertical &&
                            (vertical.status === 'processing' ? (
                                <span className="inline-flex h-8 items-center px-1 text-white/50">
                                    {tr('Готуємо 9:16…')}
                                </span>
                            ) : (
                                <span className="relative">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setVerticalMenu((v) => !v)
                                        }
                                        aria-expanded={verticalMenu}
                                        className="gc-solid-2 inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 font-semibold text-white/80 hover:text-white"
                                    >
                                        <Smartphone className="size-3.5" />
                                        {vertical.url
                                            ? tr('Переробити 9:16')
                                            : tr('Для TikTok і Shorts')}
                                    </button>
                                    {verticalMenu && (
                                        <span className="glass-strong absolute top-9 left-0 z-20 flex w-56 flex-col gap-1 rounded-xl p-1.5">
                                            {(
                                                [
                                                    [
                                                        'crop',
                                                        tr(
                                                            'Обрізати по центру',
                                                        ),
                                                    ],
                                                    [
                                                        'fit',
                                                        tr(
                                                            'Увесь кадр на розмитому тлі',
                                                        ),
                                                    ],
                                                ] as const
                                            ).map(([mode, label]) => (
                                                <button
                                                    key={mode}
                                                    type="button"
                                                    onClick={() => {
                                                        setVerticalMenu(false);
                                                        api<{
                                                            vertical_status: 'processing';
                                                        }>(
                                                            'POST',
                                                            `/moments/${moment.id}/vertical`,
                                                            {
                                                                mode,
                                                                subtitles: true,
                                                            },
                                                        )
                                                            .then(() => {
                                                                setVertical({
                                                                    url: null,
                                                                    status: 'processing',
                                                                });
                                                                toast.success(
                                                                    tr(
                                                                        'Готуємо вертикальну версію з субтитрами — оновіть сторінку за хвилину.',
                                                                    ),
                                                                );
                                                            })
                                                            .catch(failToast);
                                                    }}
                                                    className="rounded-lg px-2.5 py-2 text-left text-sm text-white hover:bg-white/10"
                                                >
                                                    {label}
                                                </button>
                                            ))}
                                        </span>
                                    )}
                                </span>
                            ))}
                        {moment.mine && coversOn && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                    setBusy(true);
                                    api<{ url: string }>('POST', '/covers', {
                                        target: 'moment',
                                        id: moment.id,
                                    })
                                        .then((r) => setThumb(r.url))
                                        .catch(failToast)
                                        .finally(() => setBusy(false));
                                }}
                                className="gc-solid-2 inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 font-semibold text-white/80 hover:text-white disabled:opacity-50"
                            >
                                <ImagePlus className="size-3.5" />
                                {busy ? tr('Малюємо…') : tr('ШІ-обкладинка')}
                            </button>
                        )}
                    </div>
                )}
                <div className="mt-auto flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5">
                    <Link
                        href={`/${moment.user.username}`}
                        className="flex min-w-0 flex-1 basis-32 items-center gap-2"
                    >
                        <UserAvatar
                            user={moment.user}
                            size="sm"
                            showOnline={false}
                        />
                        <span className="min-w-0">
                            <span className="block truncate text-sm text-white">
                                {moment.user.name}
                            </span>
                            <span className="block text-xs text-white/40">
                                {timeAgo(moment.created_at)}
                            </span>
                        </span>
                    </Link>
                    {canReport && (
                        <button
                            type="button"
                            aria-label={tr('Поскаржитися')}
                            title={tr('Поскаржитися')}
                            onClick={() => setReporting(true)}
                            className="shrink-0 rounded-lg p-2 text-white/55 transition hover:bg-[var(--gc-l3)] hover:text-white"
                        >
                            <Flag className="size-4" />
                        </button>
                    )}
                    {canReport && (
                        <ReportDialog
                            target={{ type: 'moment', id: moment.id }}
                            open={reporting}
                            onOpenChange={setReporting}
                        />
                    )}
                    {moment.can_delete && (
                        <button
                            type="button"
                            aria-label={tr('Видалити момент')}
                            onClick={() => {
                                if (
                                    window.confirm(tr('Видалити цей момент?'))
                                ) {
                                    router.delete(`/moments/${moment.id}`, {
                                        preserveScroll: true,
                                    });
                                }
                            }}
                            className="shrink-0 rounded-lg p-2 text-white/40 transition hover:bg-[var(--gc-l3)] hover:text-red-400"
                        >
                            <Trash2 className="size-4" />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={like}
                        aria-pressed={liked}
                        aria-label={tr('Подобається')}
                        className={cn(
                            'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control px-3 text-sm transition',
                            liked
                                ? 'bg-red-500/15 text-red-400'
                                : 'gc-solid-2 text-white/70 hover:text-white',
                        )}
                    >
                        <Heart
                            className={cn(
                                'size-4',
                                liked && 'fill-red-400 text-red-400',
                            )}
                        />
                        <span className="tabular-nums">
                            {shortNumber(likes)}
                        </span>
                    </button>
                </div>
            </div>
        </article>
    );
}
